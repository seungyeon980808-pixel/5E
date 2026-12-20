import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
/* ===== AUTOSAVE (자동 저장 · 크래시 복구) =====
 *
 * 작업 중인 도해를 디바운스(2.5초)로 IndexedDB에 자동 저장하고, 브라우저 강제
 * 종료·탭 닫힘 후 재실행 시 확인 모달로 되살린다. 최근 스냅샷을 롤링 보관한다.
 *
 * 저장 형식은 project-io.js의 serialize()를 그대로 재사용하므로(단일 출처),
 * 수동 저장(.json)과 자동 저장이 언제나 동일한 편집 소스 스키마를 쓴다. 복원은
 * migrate() + applyLoaded()로 파일 열기와 같은 경로를 탄다.
 *
 * localStorage가 아니라 IndexedDB를 쓰는 이유: 이미지 객체의 dataURL 때문에
 * 스냅샷이 수 MB에 달할 수 있어 localStorage(≈5MB, 문자열 전용) 용량이 부족하다.
 */

import { serialize, migrate, applyLoaded } from "./project-io.js?v=1.7.0-four-session-integration";
import { showAlert, showConfirm } from "./ui-dialogs.js?v=1.7.0-four-session-integration";

import { captureProjectStatus, markProjectStatus, snapshotFingerprint, sameFingerprint } from "./project-status.js?v=1.7.0-four-session-integration";
import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";
import { RECOVERY_KEEP_COUNT, RECOVERY_KEEP_DAYS } from "./recovery-labels.js?v=1.7.0-four-session-integration";
import { packAssets, packAssetsSync, unpackAssets, warmAssetStore, collectUnusedAssets } from "./autosave-assets.js?v=1.7.0-four-session-integration";

const DB_NAME = "5e-preview-autosave";
const DB_VERSION = 1;
const STORE = "snapshots";
const CHECKPOINT_STORE = "checkpoints";
const LEGACY_DB_NAME = "5e-autosave";

// 롤링 보관 개수: 최근 N개를 넘으면 가장 오래된 것부터 제거.
const MAX_SNAPSHOTS = 8;
// 마지막 변경 이후 이만큼 조용하면 한 번 저장(연속 편집을 한 번으로 합침).
const DEBOUNCE_MS = 2500;
const MAX_DIRTY_WAIT_MS = 10000;

/* ----- 작업(탭)별 자동 저장 -----
 * 12-02 F166: 같은 브라우저의 탭 두 개가 한 저장소를 나눠 써, 번갈아 그리면 한쪽 작업이 최근 8개에서 밀려 사라졌다.
 * 자동 저장 키를 [시각, 작업 id, 순번]으로 둬(DB 판은 그대로) 값을 읽지 않고 키만으로 작업을 가른다 — 앱 켤 때 큰 그림 값을 다 읽지 않게.
 * 정리(최근 N개)는 제 작업 것만 하고, 켤 때 닫힌 다른 작업의 마지막 자동 저장은 「이어서 하기」 기록으로 옮긴다.
 * 옛 숫자 키는 작업 id가 없는 한 묶음(null)으로 본다. 열려 있는 탭은 Web Locks로 알아본다(없으면 모두 닫힌 것으로 본다). */
const SESSION_ID = (() => {
  try { if (typeof crypto?.randomUUID === "function") return crypto.randomUUID(); } catch {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
})();
let snapshotSeq = 0;
const sessionOfKey = key => Array.isArray(key) ? key[1] : null;
const sessionLockName = sid => `5e-autosave-session:${sid}`;

function holdSessionLock(sid) {
  try { navigator.locks?.request?.(sessionLockName(sid), () => new Promise(() => {}))?.catch?.(() => {}); } catch {}
}

async function liveSessionLocks() {
  try {
    const snapshot = await navigator.locks?.query?.();
    return new Set((snapshot?.held || []).map(lock => lock.name));
  } catch { return new Set(); }
}

function getAllKeys(db, storeName) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(storeName, "readonly").objectStore(storeName).getAllKeys();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

// 한 작업의 자동 저장 줄을 모두 지우되, 마지막 줄은 먼저 「이어서 하기」 기록으로 옮긴다(한 트랜잭션 — 옮기지 못하면 지우지도 않는다).
function preserveSessionRows(db, keys, reason) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE, CHECKPOINT_STORE], "readwrite");
    const store = tx.objectStore(STORE);
    const read = store.get(keys[keys.length - 1]);
    read.onsuccess = () => {
      const row = read.result;
      if (row?.data && snapshotHasWork(row.data)) {
        tx.objectStore(CHECKPOINT_STORE).add({ ts: row.ts || Date.now(), reason, ...snapshotSummary(row.data), data: row.data, ...refsField(row.assetRefs) });
      }
      for (const key of keys) store.delete(key);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new DOMException("다른 탭 작업 보관이 중단되었습니다.", "AbortError"));
  });
}

// 켤 때: 가장 최근 줄의 작업은 그대로 두고(시작 창·복구 창이 다룬다), 닫힌 다른 작업은 마지막 줄을 복구 기록으로 옮긴다.
async function preserveOtherSessions(db, live) {
  const keys = await getAllKeys(db, STORE);
  if (!keys.length) return { latestKey: null };
  const latestKey = keys[keys.length - 1];
  const latestSid = sessionOfKey(latestKey);
  const groups = new Map();
  for (const key of keys) {
    const sid = sessionOfKey(key);
    if (sid === latestSid || (sid && live.has(sessionLockName(sid)))) continue;
    if (!groups.has(sid)) groups.set(sid, []);
    groups.get(sid).push(key);
  }
  for (const groupKeys of groups.values()) await preserveSessionRows(db, groupKeys, "other-tab");
  return { latestKey };
}

// F169: 이 작업(ownSessions)의 자동 저장 줄을 모두 지운다.
function clearSessionSnapshots(db, ownSessions) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const keysReq = store.getAllKeys();
    keysReq.onsuccess = () => { for (const key of keysReq.result || []) if (ownSessions.has(sessionOfKey(key))) store.delete(key); };
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  });
}

// 한 작업(가장 최근 줄의 작업)의 자동 저장 줄만 지운다 — 열려 있는 다른 탭의 줄은 건드리지 않는다.
function deleteSessionRows(store, latestKey) {
  const sid = sessionOfKey(latestKey);
  const keysReq = store.getAllKeys();
  keysReq.onsuccess = () => { for (const key of keysReq.result || []) if (sessionOfKey(key) === sid) store.delete(key); };
}

/* ----- IndexedDB open ----- */
function openDB() {
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        // autoIncrement 키는 항상 오름차순 → keys[0]이 가장 오래된 스냅샷.
        db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(CHECKPOINT_STORE)) {
        db.createObjectStore(CHECKPOINT_STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAll(db, storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function getById(db, storeName, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

// F027: 줄에 적는 그림 이름 목록(없으면 칸을 만들지 않아 옛 줄과 같은 모양).
const refsField = refs => Array.isArray(refs) && refs.length ? { assetRefs: refs } : {};

function saveCheckpoint(db, data, reason, refs) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CHECKPOINT_STORE, "readwrite");
    const ts = Date.now();
    const summary = snapshotSummary(data);
    const req = tx.objectStore(CHECKPOINT_STORE).add({ ts, reason, ...summary, data, ...refsField(refs) });
    let id = null;
    req.onsuccess = () => { id = req.result; };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => resolve({ id, ts, ...summary });
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new DOMException("복구 checkpoint 저장이 중단되었습니다.", "AbortError"));
  });
}

function snapshotSummary(data) {
  const pages = Array.isArray(data?.pages) ? data.pages : [];
  const active = pages.find(page => page?.id === data.activePageId) || pages[0];
  return { label: active?.name || "이전 작업", pageCount: pages.length };
}

async function openLegacyDB() {
  if (typeof indexedDB.databases === "function") {
    try {
      const databases = await indexedDB.databases();
      if (!databases.some(database => database.name === LEGACY_DB_NAME)) return null;
    } catch {}
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(LEGACY_DB_NAME, 1);
    let absent = false;
    req.onupgradeneeded = event => {
      if (event.oldVersion !== 0) return;
      absent = true;
      req.transaction.abort();
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => absent ? resolve(null) : reject(req.error);
  });
}

export async function inspectLegacyRecovery() {
  let legacy;
  try {
    legacy = await openLegacyDB();
  } catch (error) {
    return { status: "unavailable", checkpoints: [], error: error?.message || String(error) };
  }
  if (!legacy) return { status: "empty", checkpoints: [] };
  try {
    if (!legacy.objectStoreNames.contains(STORE)) {
      return { status: "empty", checkpoints: [] };
    }
    const rows = await getAll(legacy, STORE);
    return {
      status: "available",
      checkpoints: rows.filter(row => row?.data && snapshotHasWork(row.data)).map(row => ({
        id: row.id, source: "legacy", reason: "legacy-shared-autosave", ts: row.ts,
        ...snapshotSummary(row.data),
      })),
    };
  } catch (error) {
    return { status: "unavailable", checkpoints: [], error: error?.message || String(error) };
  } finally {
    legacy.close();
  }
}

/* ----- 최신 스냅샷 1개 읽기(커서 역방향) ----- */
function getLatest(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).openCursor(null, "prev");
    req.onsuccess = () => {
      const cursor = req.result;
      resolve(cursor ? cursor.value : null);
    };
    req.onerror = () => reject(req.error);
  });
}

/* ----- 스냅샷 저장 + 오래된 것 정리 ----- */
// 12-02 F165: urgent(떠나기 직전)는 넣기만 하고 바로 commit()해 문서가 내려가기 전에 끝나게 한다(정리는 다음 저장 때).
// F166: 키에 작업 id를 넣고, 초과분 정리는 제 작업(ownSessions) 줄만 센다 — 다른 탭의 줄을 밀어내지 않는다.
function saveSnapshot(db, data, { urgent = false, sid = SESSION_ID, ownSessions = new Set([sid]), refs = [] } = {}) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite", urgent ? { durability: "relaxed" } : undefined);
    const store = tx.objectStore(STORE);
    const ts = Date.now();
    store.add({ id: [ts, sid, ++snapshotSeq], ts, data, ...refsField(refs) });
    if (urgent) { try { tx.commit?.(); } catch {} }
    // 초과분 삭제: 가장 오래된 키부터.
    else {
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const keys = (keysReq.result || []).filter(key => ownSessions.has(sessionOfKey(key)));
        const excess = keys.length - MAX_SNAPSHOTS;
        for (let i = 0; i < excess; i++) store.delete(keys[i]);
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new DOMException("자동 저장 트랜잭션이 중단되었습니다.", "AbortError"));
  });
}

/* ----- 마지막 자동 저장을 복구 기록(checkpoints)으로 옮기기 -----
 * 12-02 F163: 복구 후보는 snapshots의 마지막 한 줄뿐이라, 「새 그림 만들기」·「나중에」를 고른 뒤 한 번만 그려도
 * 이전 작업이 다시는 안 나왔다. 되살리지 않은 마지막 자동 저장은 「이어서 하기」 목록(checkpoints)으로 옮기고
 * snapshots는 비운다(한 트랜잭션 — 옮기지 못하면 지우지도 않는다). */
function preserveLatestSnapshot(db, row, reason) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE, CHECKPOINT_STORE], "readwrite");
    tx.objectStore(CHECKPOINT_STORE).add({ ts: row.ts || Date.now(), reason, ...snapshotSummary(row.data), data: row.data, ...refsField(row.assetRefs) });
    deleteSessionRows(tx.objectStore(STORE), row.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new DOMException("이전 작업 보관이 중단되었습니다.", "AbortError"));
  });
}

// Preserve document setup even before the first object is drawn.
function snapshotHasWork(data) {
  if (!Array.isArray(data.pages)) return false;
  if (data.pages.length > 1) return true;
  return data.pages.some(p => p && (
    p.objects?.length || p.guides?.length ||
    (p.name && p.name !== '페이지 1') || p.meta?.number || p.meta?.points ||
    // 기본 도화지(1.8.0부터 160×80, 그 전 90×60)는 손댄 것으로 보지 않는다.
    (p.artboard && !((p.artboard.w === 160 && p.artboard.h === 80) || (p.artboard.w === 90 && p.artboard.h === 60))) ||
    (p.layers && JSON.stringify(p.layers) !== JSON.stringify(
      [1, 2, 3].map(id => ({ id, name: `레이어 ${id}`, visible: true }))
    ))
  ));
}

/* ----- 1.7.3 「이어서 하기」 보관: 최근 20개를 30일 동안(시안 30 1-3) -----
 * 예전에는 기록(checkpoints)이 끝없이 쌓였다. 켤 때 30일이 지난 것과 최근 20개를 넘는 오래된 것을 지운다.
 * 고정한 기록(pinned)은 세지도 지우지도 않는다. 지우면 되돌릴 수 없다 — 줄의 시각(ts)만 보고 고른다. */
async function pruneRecoveryCheckpoints(db, now = Date.now()) {
  const rows = (await getAll(db, CHECKPOINT_STORE)).filter(row => row && row.pinned !== true);
  const cutoff = now - RECOVERY_KEEP_DAYS * 864e5;
  const newestFirst = rows.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const doomed = newestFirst.filter((row, index) => index >= RECOVERY_KEEP_COUNT || !((row.ts || 0) >= cutoff));
  if (!doomed.length) return 0;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(CHECKPOINT_STORE, "readwrite");
    const store = tx.objectStore(CHECKPOINT_STORE);
    for (const row of doomed) store.delete(row.id);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  });
  return doomed.length;
}

/* ----- F027: 아무 줄도 가리키지 않는 그림 지우기 ----- */
const SWEEP_EVERY = 10;
async function sweepUnusedAssets(db) {
  try {
    const referenced = new Set();
    for (const storeName of [STORE, CHECKPOINT_STORE]) {
      for (const row of await getAll(db, storeName)) for (const hash of row?.assetRefs || []) referenced.add(hash);
    }
    await collectUnusedAssets(referenced);
  } catch {}
}

/* ----- 복구 모달용 시각 포맷 ----- */
function formatTime(ts) {
  try {
    return new Date(ts).toLocaleString("ko-KR", {
      month: "long", day: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  } catch {
    return "";
  }
}

/* ----- initAutosave: 부팅 복구 → 디바운스 자동 저장 구독 ----- */
// 11-29: 부팅 복구 단계를 화면 속성(html[data-autosave-recovery])에 남긴다 — checking → asking(복구 창을 띄움) → done.
// 새로 고친 직후 검사가 「복구 창이 뜰지」를 시간으로 짐작하지 않고 이 신호를 기다린다(느린 컴퓨터에서 창이 늦게 떠 단추를 가리던 흔들림).
const recoveryStage = stage => { try { document.documentElement.dataset.autosaveRecovery = stage; } catch {} };
export async function initAutosave(state, { selectRecoveryCheckpoint, chooseStart } = {}) {
  recoveryStage("checking");
  let db;
  try {
    db = await openDB();
  } catch {
    window.fiveEFlushAutosave = () => snapshotHasWork(serialize(state.get())) === false;
    void showAlert("이 환경에서는 자동 저장을 사용할 수 없습니다. 작업이 끝나면 파일로 저장해 주세요.", {
      title: "자동 저장을 사용할 수 없음",
    });
    recoveryStage("done");
    return;
  }

  let recoveryChoice = "none";
  await warmAssetStore();

  // F166: 닫힌 다른 탭(작업)의 마지막 자동 저장을 먼저 「이어서 하기」 기록으로 옮긴다 — 아래 시작 창·복구 창 목록에 함께 보인다.
  holdSessionLock(SESSION_ID);
  let live = new Set(), latestKey = null;
  try {
    live = await liveSessionLocks();
    ({ latestKey } = await preserveOtherSessions(db, live));
    await pruneRecoveryCheckpoints(db);
  } catch {}

  // (1) 부팅 복구: 남아 있는 스냅샷이 있으면 복원 여부를 묻는다. 아직 자동 저장
  //     구독을 걸기 전이라, 사용자가 결정하는 동안 빈 초기 상태가 스냅샷을
  //     덮어쓰지 않는다.
  try {
    let checkpointRecovered = false;
    // 11-04 시작 창(js/start-screen.js): 「새로 만들기 / 이어서 하기」를 한 화면에서 고른다 — 아래 두 확인창 대신.
    if (typeof chooseStart === "function") {
      const [previewCheckpoints, legacy, latestRow] = await Promise.all([
        listRecoveryCheckpoints({ includeLegacy: false }), inspectLegacyRecovery(), getLatest(db)]);
      const checkpoints = [...previewCheckpoints, ...legacy.checkpoints].sort((a, b) => (b.ts || 0) - (a.ts || 0));
      const latest = latestRow?.data && snapshotHasWork(latestRow.data) ? { ts: latestRow.ts, ...snapshotSummary(latestRow.data) } : null;
      recoveryStage("asking");
      const choice = await chooseStart({ checkpoints, latest,
        remove: item => item.kind === "latest" ? clearAutosaveSnapshots({ key: latestRow?.id }) : deleteRecoveryCheckpoint(item.checkpoint) });
      if (choice?.kind === "checkpoint") { await restoreRecoveryCheckpoint(state, choice.checkpoint); recoveryChoice = "restore"; }
      else if (choice?.kind === "latest") { applyLoaded(state, migrate(await unpackAssets(latestRow))); markProjectStatus(state, captureProjectStatus(state), "recovery"); recoveryChoice = "restore"; }
      else recoveryChoice = "fresh";
      if (latest && choice?.kind !== "latest") {
        // 시작 창에서 그 줄을 × 로 지웠으면(자동 저장 비움) 옮기지 않는다 — 다시 읽어 본다.
        const unchosen = await getLatest(db);
        if (unchosen?.data && snapshotHasWork(unchosen.data)) await preserveLatestSnapshot(db, unchosen, recoveryChoice === "restore" ? "other-restored" : "fresh-start");
      }
      checkpointRecovered = true;
    }
    // 1.7.3 시안 30 1절: 시작 창이 없을 때의 복구 창도 한 번만 — 마지막 자동 저장을 목록 맨 위에 넣는다
    // (예전에는 보관 기록 창을 닫으면 「이전 작업을 복구할까요?」가 또 떴다). 「나중에」를 고르면 자동 저장은 목록에 남긴다.
    if (!checkpointRecovered && typeof selectRecoveryCheckpoint === "function") {
      const [previewCheckpoints, legacy, latestRow] = await Promise.all([
        listRecoveryCheckpoints({ includeLegacy: false }),
        inspectLegacyRecovery(),
        getLatest(db),
      ]);
      const checkpoints = [...previewCheckpoints, ...legacy.checkpoints]
        .sort((a, b) => (b.ts || 0) - (a.ts || 0));
      const latest = latestRow?.data && snapshotHasWork(latestRow.data) ? { ts: latestRow.ts, ...snapshotSummary(latestRow.data) } : null;
      // 12-03 사용자: 시작 창을 끈 경우 복구 창은 「지난번에 본 뒤 새로 생긴 기록」이 있을 때만 띄운다(켤 때마다 X).
      const SEEN_KEY = "5e.recovery.seenTs";
      let seenTs = 0;
      try { seenTs = Number(localStorage.getItem(SEEN_KEY)) || 0; } catch {}
      const hasNew = !!latest || checkpoints.some((c) => (c.ts || 0) > seenTs);
      if (hasNew) {
        const newest = Math.max(seenTs, latest?.ts || 0, ...checkpoints.map((c) => c.ts || 0));
        try { localStorage.setItem(SEEN_KEY, String(newest)); } catch {}
        recoveryStage("asking");
        const selected = await selectRecoveryCheckpoint(checkpoints, { legacyStatus: legacy.status, latest });
        if (selected?.kind === "latest" && latest) {
          applyLoaded(state, migrate(await unpackAssets(latestRow)));
          markProjectStatus(state, captureProjectStatus(state), "recovery");
          recoveryChoice = "restore";
        } else if (selected && selected !== "deferred" && selected.kind !== "latest") {
          await restoreRecoveryCheckpoint(state, selected);
          recoveryChoice = "restore";
          if (latest) await preserveLatestSnapshot(db, latestRow, "other-restored");
        } else {
          recoveryChoice = "deferred";
          if (latest) await preserveLatestSnapshot(db, latestRow, "deferred");
        }
      }
      checkpointRecovered = true;
    }

    if (!checkpointRecovered) {
      const latest = await getLatest(db);
      if (latest && latest.data && snapshotHasWork(latest.data)) {
        recoveryStage("asking");
        const ok = await showConfirm(
          `이전에 작업하던 도해가 남아 있습니다(${formatTime(latest.ts)}).\n「새로 시작」을 고르면 이 작업은 복구하지 않습니다.`,
          { title: "이전 작업을 복구할까요?", okText: "복구", cancelText: "나중에", cancelValue: "deferred", icon: "restore",
            extra: [{ label: "새로 시작", value: false, role: "discard" }] }
        );
        recoveryChoice = ok === "deferred" ? "deferred" : ok ? "restore" : "fresh";
        // 「나중에」는 다음에 다시 고를 수 있게 복구 기록으로 옮긴다(「새로 시작」은 복구하지 않는다는 문구대로 그대로 둔다).
        if (ok === "deferred") await preserveLatestSnapshot(db, latest, "deferred");
        if (ok === true) {
          applyLoaded(state, migrate(await unpackAssets(latest)));
          markProjectStatus(state, captureProjectStatus(state), "recovery");
        }
      }
    }
    await pruneRecoveryCheckpoints(db);
  } catch {
    latestKey = null; // 복구하지 못한 작업의 기록을 새 작업의 정리 대상으로 삼지 않는다.
    void showAlert("이전 자동 저장 작업을 복구하지 못했습니다. 새 작업은 계속할 수 있습니다.", {
      title: "자동 저장 복구 실패",
    });
  }
  recoveryStage("done");

  // F166: 가장 최근 줄의 작업이 아직 남아 있고(되살렸거나 「새로 시작」) 다른 탭에서 열려 있지 않으면 그 작업을 이어 쓴다 —
  // 같은 작업 id로 저장하고 그 줄도 제 것으로 정리해, 다음에 켤 때 「다른 탭 작업」으로 따로 남지 않게.
  let writeSession = SESSION_ID;
  const ownSessions = new Set([SESSION_ID]);
  if (latestKey !== null) {
    const sid = sessionOfKey(latestKey);
    if (!(sid && live.has(sessionLockName(sid)))) {
      ownSessions.add(sid);
      if (sid) { writeSession = sid; holdSessionLock(sid); }
    }
  }

  // (2) 디바운스 자동 저장. serialize 결과가 직전과 같으면(뷰 이동·도구
  //     전환 등 도면 무변화) 저장을 건너뛴다. 빈 도면은 복구 가치가 없으므로
  //     저장하지 않아, 실수로 좋은 스냅샷을 덮어쓰지 않는다.
  //     「같은지」는 문서 지문으로 가린다(그림 src는 참조로 비교) — 예전에는 그림 글자열까지
  //     전체를 JSON.stringify한 뒤 비교해, 바뀐 게 없어도 수십 MB를 매번 문자열로 만들었다.
  let timer = null;
  let dirtySince = null;
  let lastSavedPrint = null;
  let lastQueuedPrint = null;
  let failureNotified = false;
  let writeQueue = Promise.resolve(true);
  let revision = 0;
  let pending = false;
  let savesSinceSweep = 0;
  void sweepUnusedAssets(db);

  const schedule = () => {
    const now = Date.now();
    if (dirtySince === null) dirtySince = now;
    const due = Math.min(now + DEBOUNCE_MS, dirtySince + MAX_DIRTY_WAIT_MS);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      dirtySince = null;
      captureAndQueue();
    }, Math.max(0, due - now));
  };

  // 12-03 F169: 이 작업에 그림이 있었다가(되살렸거나 그렸다가) 모두 지우면, 남아 있던 이 작업의 자동 저장 줄도 지운다 —
  // 예전에는 빈 도면을 저장하지 않아 지운 그림이 다음에 켤 때 복구로 다시 나왔다. 다른 탭의 줄·「이어서 하기」 기록은 그대로.
  let hadWork = recoveryChoice === "restore";
  const captureAndQueue = ({ urgent = false } = {}) => {
    const snap = serialize(state.get());
    const empty = !snapshotHasWork(snap);
    if (empty && !hadWork) return;
    const print = empty ? null : snapshotFingerprint(snap);
    // 저장 도중 실행 취소로 직전 저장본과 같아져도 중간 편집이 마지막 기록이 되면 안 된다.
    if (!empty && (pending ? !urgent && sameFingerprint(print, lastQueuedPrint)
                           : sameFingerprint(print, lastSavedPrint))) return;
    const statusToken = captureProjectStatus(state);
    const data = empty ? null : jsonClone(snap);
    const current = ++revision;
    if (!empty) hadWork = true;
    pending = true;
    lastQueuedPrint = print;
    const write = async () => {
      if (current !== revision) return false;
      try {
        if (empty) {
          await clearSessionSnapshots(db, ownSessions);
        } else {
          const packed = urgent ? packAssetsSync(data) : await packAssets(data);
          // 긴 그림 처리 중 종료 저장이 먼저 끝났다면 이전 사본의 트랜잭션을 열지 않는다.
          if (current !== revision) return false;
          await saveSnapshot(db, packed.data, { urgent, sid: writeSession, ownSessions, refs: packed.refs });
          if (!urgent && ++savesSinceSweep >= SWEEP_EVERY) { savesSinceSweep = 0; void sweepUnusedAssets(db); }
        }
        if (current !== revision) return false;
        hadWork = !empty;
        lastSavedPrint = print;
        if (!empty) markProjectStatus(state, statusToken, "recovery");
        failureNotified = false;
        return true;
      } catch {
        if (current !== revision) return false;
        lastSavedPrint = null;
        if (!failureNotified) {
          failureNotified = true;
          void showAlert("자동 저장에 실패했습니다. 자동으로 다시 시도하며, 작업이 끝나면 파일로도 저장해 주세요.", {
            title: "자동 저장 실패",
          });
        }
        schedule();
        return false;
      } finally {
        if (current === revision) { pending = false; lastQueuedPrint = null; }
      }
    };
    // 종료 직전에는 대기 중인 그림 처리를 무효화하고 즉시 쓰기 시작한다.
    writeQueue = urgent ? write() : writeQueue.then(write, write);
  };

  const flush = () => {
    if (!timer && !pending) return;
    clearTimeout(timer);
    timer = null;
    dirtySince = null;
    captureAndQueue({ urgent: true });
  };

  // 글자를 치는 동안의 초안(draftText)은 저장 내용에 들어가지 않으므로 예약을 미루지 않는다.
  // (viewBox·선택·도구만 바뀐 변경은 change 인자로 가릴 수 없어 예약은 그대로 두고, 위 지문 비교가 싸게 걸러 낸다.)
  state.subscribe((_, change) => { if (change !== "native-text-input") schedule(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  // 12-02 F165: WebKit(Safari)은 visibilitychange·pagehide 때 연 IndexedDB 쓰기를 문서와 함께 버린다 — beforeunload에서 연 쓰기만 남았다.
  // 경고를 띄우지 않고 쓰기만 먼저 시작한다(이미 시작했으면 뒤의 pagehide는 할 일이 없다).
  window.addEventListener("beforeunload", flush);
  window.addEventListener("pagehide", flush);
  // 12-02 F167: 설치판은 그림 미저장을 닫을 때 묻지 않는다(자동 저장·「이어서 하기」를 믿음). 창을 닫기 직전에 주 프로그램
  // (desktop/main.cjs guardWindowClose)이 이것을 불러, 기다리던 자동 저장을 바로 쓰고 끝날 때까지 기다린다.
  window.fiveEFlushAutosave = async () => {
    flush();
    const closing = writeQueue;
    return (await closing) && closing === writeQueue && !timer;
  };
  return recoveryChoice;
}

// Explicit checkpoint before replacing a document; never discard work on failure.
export async function createRecoveryCheckpoint(state, { reason = "mode-switch" } = {}) {
  const snapshot = jsonClone(serialize(state.get()));
  if (!snapshotHasWork(snapshot)) return null;
  const packed = await packAssets(snapshot);
  const db = await openDB();
  try {
    const saved = await saveCheckpoint(db, packed.data, reason, packed.refs);
    return { ...saved, source: "preview", reason };
  } finally {
    db.close();
  }
}

export async function listRecoveryCheckpoints({ includeLegacy = true } = {}) {
  const checkpoints = [];
  const db = await openDB();
  try {
    const rows = await getAll(db, CHECKPOINT_STORE);
    checkpoints.push(...rows.map(row => ({
      id: row.id, source: "preview", reason: row.reason || "mode-switch", ts: row.ts,
      label: row.label || snapshotSummary(row.data).label,
      pageCount: Number.isInteger(row.pageCount) ? row.pageCount : snapshotSummary(row.data).pageCount,
    })));
  } finally {
    db.close();
  }
  if (includeLegacy) {
    const legacy = await inspectLegacyRecovery();
    checkpoints.push(...legacy.checkpoints);
  }
  return checkpoints.sort((a, b) => (b.ts || 0) - (a.ts || 0));
}

export async function restoreRecoveryCheckpoint(state, checkpoint) {
  if (!checkpoint || !Number.isInteger(checkpoint.id)
      || (checkpoint.source !== "preview" && checkpoint.source !== "legacy")) {
    throw new Error("복구 checkpoint 식별자가 올바르지 않습니다.");
  }
  const db = checkpoint.source === "preview" ? await openDB() : await openLegacyDB();
  if (!db) throw new Error("기존 복구 저장소를 찾을 수 없습니다.");
  try {
    const storeName = checkpoint.source === "preview" ? CHECKPOINT_STORE : STORE;
    if (!db.objectStoreNames.contains(storeName)) throw new Error("복구 저장소를 찾을 수 없습니다.");
    const row = await getById(db, storeName, checkpoint.id);
    if (!row?.data) throw new Error("복구 checkpoint를 찾을 수 없습니다.");
    applyLoaded(state, migrate(checkpoint.source === "preview" ? await unpackAssets(row) : row.data));
    markProjectStatus(state, captureProjectStatus(state), "recovery");
    return { id: checkpoint.id, source: checkpoint.source };
  } finally {
    db.close();
  }
}

// 시작 창의 「이어서 하기」 × (11-04): 기록 하나를 지운다 — 되돌릴 수 없다(시작 창이 먼저 확인을 받음).
export async function deleteRecoveryCheckpoint(checkpoint) {
  if (!checkpoint || !Number.isInteger(checkpoint.id) || (checkpoint.source !== "preview" && checkpoint.source !== "legacy")) return false;
  const db = checkpoint.source === "preview" ? await openDB() : await openLegacyDB();
  if (!db) return false;
  try {
    const storeName = checkpoint.source === "preview" ? CHECKPOINT_STORE : STORE;
    if (!db.objectStoreNames.contains(storeName)) return false;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(checkpoint.id);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
    return true;
  } finally { db.close(); }
}
// 마지막 자동 저장(이어서 하기 맨 위 줄)을 지운다.
// F166: key(가장 최근 줄)를 주면 그 작업의 줄만 지운다 — 다른 탭의 자동 저장은 남긴다.
export async function clearAutosaveSnapshots({ key } = {}) {
  const db = await openDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      if (key === undefined || key === null) tx.objectStore(STORE).clear();
      else deleteSessionRows(tx.objectStore(STORE), key);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
    return true;
  } finally { db.close(); }
}

export async function checkpointBeforeModeSwitch(state) {
  return createRecoveryCheckpoint(state, { reason: "mode-switch" });
}
