/* ===== 자동 저장 그림 한 번만 담기 (1.7.3 A6 · 밤샘 F027) =====
 *
 * 자동 저장(최근 8개)과 「이어서 하기」 기록(최근 20개)이 저장할 때마다 그림 data URL 전체를 새 줄에 담아,
 * 27MB 문서 하나가 IndexedDB 216MB 이상을 차지했다. 큰 data URL은 내용 해시(SHA-256)를 이름으로 한 따로 된
 * 저장소에 한 번만 두고, 저장 줄에는 「5e-asset:<해시>」만 남긴다(줄의 assetRefs에 쓴 해시 목록).
 *
 * - 옛 저장본(assetRefs 없음)은 그대로 읽는다 — 글자열을 바꾸지 않는다.
 * - 떠나기 직전(urgent) 저장은 문서가 내려가기 전에 트랜잭션을 바로 열어야 해서(F165) 해시를 새로 셀 수 없다 —
 *   이미 해시를 알고 저장소에 들어 있는 그림만 이름으로 바꾸고 나머지는 그대로 담는다.
 * - 그림을 먼저 쓰고(끝날 때까지 기다림) 그 뒤에 줄을 쓴다 — 줄이 가리키는 그림이 없는 일이 없게.
 * - 아무 줄도 가리키지 않는 그림은 켤 때와 저장 몇 번마다 지운다(방금 쓴 것은 10분 동안 남김 — 다른 탭이 쓰는 중일 수 있음).
 */

const ASSET_DB_NAME = "5e-preview-autosave-assets";
const ASSET_STORE = "assets";
// 그림마다 마지막으로 쓴 시각(작은 값) — 지우기 판단에 큰 그림 값을 읽지 않으려고 따로 둔다.
const TOUCH_STORE = "touched";
const REF_PREFIX = "5e-asset:";
// 이보다 짧은 글자열은 그대로 둔다(작은 아이콘 등은 따로 두는 비용이 더 큼).
const MIN_ASSET_LENGTH = 16 * 1024;
const GC_MIN_AGE_MS = 10 * 60 * 1000;
const HASH_CACHE_LIMIT = 32;

const hashCache = new Map();
const knownStored = new Set();

const isAssetCandidate = value => typeof value === "string" && value.length >= MIN_ASSET_LENGTH && value.startsWith("data:");

function rememberHash(value, hash) {
  if (hashCache.has(value)) hashCache.delete(value);
  hashCache.set(value, hash);
  while (hashCache.size > HASH_CACHE_LIMIT) hashCache.delete(hashCache.keys().next().value);
}

async function hashOf(value) {
  const cached = hashCache.get(value);
  if (cached) return cached;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle?.digest) return null;
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(value));
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  rememberHash(value, hash);
  return hash;
}

// 객체 나무를 돌며 글자열 칸마다 fn(값) → 새 값(같으면 그대로). 제자리에서 바꾼다(jsonClone한 사본에만 쓴다).
function walkStrings(node, fn) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const v = node[i];
      if (typeof v === "string") { const next = fn(v); if (next !== v) node[i] = next; }
      else if (v && typeof v === "object") walkStrings(v, fn);
    }
    return;
  }
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (typeof v === "string") { const next = fn(v); if (next !== v) node[key] = next; }
    else if (v && typeof v === "object") walkStrings(v, fn);
  }
}

let dbPromise = null;
function openAssetDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(ASSET_DB_NAME, 1); } catch (error) { reject(error); return; }
    req.onupgradeneeded = () => {
      for (const name of [ASSET_STORE, TOUCH_STORE]) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}
let assetDb = null;
// 떠나기 직전 저장이 바로 쓸 수 있게 미리 열어 둔다.
export async function warmAssetStore() {
  try {
    assetDb = await openAssetDB();
    const keys = await new Promise((resolve, reject) => {
      const req = assetDb.transaction(ASSET_STORE, "readonly").objectStore(ASSET_STORE).getAllKeys();
      req.onsuccess = () => resolve(req.result || []); req.onerror = () => reject(req.error);
    });
    for (const key of keys) knownStored.add(key);
    return true;
  } catch { return false; }
}

// 저장할 사본(data)의 큰 그림을 이름으로 바꾼다. 돌려주는 refs는 줄에 함께 적고, 새 그림은 줄보다 먼저 저장소에 쓴다.
export async function packAssets(data) {
  const found = new Map();
  const candidates = new Set();
  walkStrings(data, value => { if (isAssetCandidate(value)) candidates.add(value); return value; });
  if (!candidates.size) return { data, refs: [] };
  try { if (!assetDb) await warmAssetStore(); } catch {}
  if (!assetDb) return { data, refs: [] };
  for (const value of candidates) {
    let hash = null;
    try { hash = await hashOf(value); } catch {}
    if (hash) found.set(value, hash);
  }

  try {
    // 새 그림은 담고, 이미 있는 그림도 쓴 시각을 새로 적는다(다른 탭이 막 지우려던 그림을 살림).
    await new Promise((resolve, reject) => {
      const tx = assetDb.transaction([ASSET_STORE, TOUCH_STORE], "readwrite");
      const store = tx.objectStore(ASSET_STORE), touched = tx.objectStore(TOUCH_STORE), ts = Date.now();
      // 다른 탭에서 지웠을 수도 있다. 같은 트랜잭션에서 키만 확인하고 없으면 원본을 다시 담는다.
      for (const [value, hash] of found) {
        if (!knownStored.has(hash)) store.put({ data: value }, hash);
        else {
          const check = store.getKey(hash);
          check.onsuccess = () => { if (check.result === undefined) store.put({ data: value }, hash); };
        }
      }
      for (const hash of found.values()) touched.put(ts, hash);
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
    for (const hash of found.values()) knownStored.add(hash);
  } catch {
    for (const hash of found.values()) knownStored.delete(hash);
    return { data, refs: [] };
  }
  const refs = new Set();
  walkStrings(data, value => { const hash = found.get(value); if (!hash) return value; refs.add(hash); return REF_PREFIX + hash; });
  return { data, refs: [...refs] };
}

// 떠나기 직전용: 기다리지 않는다 — 이미 저장소에 있는 그림만 이름으로 바꾼다.
export function packAssetsSync(data) {
  if (!assetDb || !knownStored.size) return { data, refs: [] };
  const refs = new Set();
  walkStrings(data, value => {
    if (!isAssetCandidate(value)) return value;
    const hash = hashCache.get(value);
    if (!hash || !knownStored.has(hash)) return value;
    refs.add(hash); return REF_PREFIX + hash;
  });
  return { data, refs: [...refs] };
}

// 저장 줄을 읽어 되살리기 전에 이름을 그림으로 되돌린다. 옛 줄(assetRefs 없음)은 그대로 돌려준다.
export async function unpackAssets(row) {
  const data = row?.data;
  const refs = Array.isArray(row?.assetRefs) ? row.assetRefs : [];
  if (!data || !refs.length) return data;
  const db = assetDb || await openAssetDB();
  const values = new Map();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(ASSET_STORE, "readonly"), store = tx.objectStore(ASSET_STORE);
    for (const hash of refs) {
      const req = store.get(hash);
      req.onsuccess = () => { if (typeof req.result?.data === "string") { values.set(hash, req.result.data); rememberHash(req.result.data, hash); knownStored.add(hash); } };
    }
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  });
  const wanted = new Set(refs);
  // 없는 그림으로 현재 작업을 덮지 않는다. 다음 저장에서는 원본을 다시 담는다.
  const missing = [...wanted].filter(hash => !values.has(hash));
  for (const hash of missing) knownStored.delete(hash);
  if (missing.length) throw new Error("복구 기록에 필요한 그림을 찾을 수 없습니다.");
  walkStrings(data, value => {
    if (!value.startsWith(REF_PREFIX)) return value;
    const hash = value.slice(REF_PREFIX.length);
    if (!wanted.has(hash)) return value;
    return values.get(hash);
  });
  return data;
}

// 아무 줄도 가리키지 않는 그림 지우기. referenced: 남은 줄들의 assetRefs 합.
export async function collectUnusedAssets(referenced) {
  try {
    const db = assetDb || await openAssetDB();
    const now = Date.now();
    await new Promise((resolve, reject) => {
      const tx = db.transaction([ASSET_STORE, TOUCH_STORE], "readwrite");
      const store = tx.objectStore(ASSET_STORE), touched = tx.objectStore(TOUCH_STORE);
      const keysReq = store.getAllKeys(), touchReq = touched.openCursor();
      const times = new Map();
      touchReq.onsuccess = () => {
        const cursor = touchReq.result;
        if (cursor) { times.set(cursor.key, Number(cursor.value) || 0); cursor.continue(); return; }
        keysReq.onsuccess = null;
        const sweep = () => {
          for (const key of keysReq.result || []) {
            if (referenced.has(key) || now - (times.get(key) || 0) < GC_MIN_AGE_MS) continue;
            store.delete(key); touched.delete(key); knownStored.delete(key);
          }
        };
        if (keysReq.readyState === "done") sweep(); else keysReq.onsuccess = sweep;
      };
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  } catch {}
}

export const ASSET_REF_PREFIX = REF_PREFIX;
