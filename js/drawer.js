// 5E 클립보드(11-14, 시안 clipboard-hub-1114 v4) — 옛 「서랍」(11-13)을 키운 것. 세 프로그램 어디서나 넣고 꺼내 쓰는 작업 중 보관함.
// 저장은 같은 출처의 IndexedDB 하나(옛 서랍과 같은 곳)라서, 서랍에 담아 둔 그림은 그대로 클립보드 항목이 된다(출처 「옛 서랍」).
// 바뀌면 BroadcastChannel로 알려 5E_image·5E_exam(iframe)·5E_hwp의 클립보드가 모두 다시 그린다.
// 항목: {id, src(그림 data:URL), thumb?(작은 그림, 11-29), name, w, h, at, kind(img·graph·eq·text·obj), source(5E_image·5E_exam·5E_hwp·라이브러리·밖에서), pinned, moving, objects?(5E 객체 원본), text?, origin?(문서 출처, 12-01)}
// moving = ⌘X로 넣은 것: 한 번 넣으면 클립보드에서 빠진다(옮기기). 고정하지 않은 것은 50개를 넘으면 오래된 것부터 빠진다.
import { jsonClone } from './json-clone.js?v=1.7.0-four-session-integration';
import { clipItemSourceOrigin } from './ai-source-origin.js?v=1.7.0-four-session-integration';

export const DRAWER_MIME = 'application/x-5e-drawer';
export const CLIP_MIME = DRAWER_MIME;
// 12-03: 띠에서 고른 묶음을 끌 때 함께 싣는 id 목록(JSON 배열, 끈 카드가 맨 앞). 없으면 CLIP_MIME 한 장.
export const CLIP_IDS_MIME = 'application/x-5e-drawer-ids';
const DB = 'fivee-drawer', STORE = 'items', LIMIT = 50;
// 1.7.3(사용자 12-01): 개수(50)만 보면 큰 그림이 쌓여 수백 MB가 됐다 — 고정하지 않은 것의 합이 200MB를 넘으면 오래된 것부터 뺀다(가장 새 것은 남김).
const BYTE_LIMIT = 200 * 1024 * 1024;
let dbp = null;
// 12-01: 여는 데 실패하면(저장 공간·사생활 보호 모드·막힘) 실패한 약속을 붙들고 있지 않는다 — 다음에 다시 연다.
// 연결이 닫히거나 다른 판이 구조를 바꾸려 할 때도 놓아 준다.
function db() {
  if (dbp) return dbp;
  let mine = null;
  const drop = () => { if (dbp === mine) dbp = null; };
  mine = new Promise((resolve, reject) => {
    const fail = error => { queueMicrotask(drop); reject(error || new Error('클립보드 저장소를 열지 못했습니다.')); };
    let r; try { r = indexedDB.open(DB, 1); } catch (error) { fail(error); return; }
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => { const d = r.result; d.onclose = drop; d.onversionchange = () => { drop(); try { d.close(); } catch { } }; resolve(d); };
    r.onerror = () => fail(r.error);
  });
  return (dbp = mine);
}
// 거래가 중단되면(저장 공간 초과는 onerror 없이 onabort만 올 수 있다) 끝나지 않는 약속으로 남았다 — onabort에서도 끝낸다.
const tx = async (mode, fn) => { const d = await db(); return new Promise((resolve, reject) => {
  let t; try { t = d.transaction(STORE, mode); } catch (error) { dbp = null; reject(error); return; }// 닫힌 연결 — 다음에 다시 연다
  const s = t.objectStore(STORE); const out = fn(s);
  t.oncomplete = () => resolve(out?.result ?? out); t.onerror = () => reject(t.error);
  t.onabort = () => reject(t.error || new DOMException('클립보드 저장이 중단되었습니다.', 'AbortError'));
}); };
const listeners = new Set();
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('5e-drawer') : null;
// Node(검사)에서는 이 채널이 프로세스를 붙잡아 검사가 끝나지 않는다 — 브라우저엔 unref가 없어 그대로.
try { channel?.unref?.(); } catch {}
// 12-02(F050): 알림에 바뀐 항목 id를 싣는다 — 받는 쪽은 그 항목만 다시 읽는다(id가 없는 알림이면 목록을 통째로 다시 읽는다).
channel?.addEventListener('message', event => { const ids = event?.data?.ids; if (Array.isArray(ids)) markDirty(ids); else forgetAll(); listeners.forEach(f => f()); });
const changed = (ids = []) => { markDirty(ids); listeners.forEach(f => f()); channel?.postMessage({ type: 'change', ids: [...ids] }); };
const KINDS = new Set(['img', 'graph', 'eq', 'text', 'obj']);
// 1.7.3(사용자 11-29 「완전 같은 그림인데 하나는 편집 가능 그림」): 속성은 들어 있는 객체로 정한다.
// 그래프(좌표평면·함수) → graph, 그림 객체 하나뿐(사진·캡처) → img(다시 붙여도 그림 한 장), 수식만 → eq, 글만 → text, 그 밖(라벨·도형·화살표…) → obj.
const GRAPH_TYPES = new Set(['funcgraph', 'coordplane', 'chemgraph']);
const editableImage = o => Boolean(o?.aiEditableLabelPlan?.labels?.length || o?.aiLabelEditingBackground);
export const clipItemEditable = it => Array.isArray(it?.objects) && it.objects.some(o => o && (o.type !== 'image' || editableImage(o)));
export function clipKindFor(objects, fallback = 'img') {
  const list = Array.isArray(objects) ? objects.filter(o => o && typeof o === 'object') : [];
  if (!list.length) return KINDS.has(fallback) ? fallback : 'img';
  if (list.some(o => GRAPH_TYPES.has(o.type))) return 'graph';
  // AI 그림을 캔버스에 넣은 것은 그림 객체 안에 고칠 수 있는 라벨 계획(aiEditableLabelPlan)을 품는다 — 그것은 편집 가능 그림.
  if (list.every(o => o.type === 'image' && !editableImage(o))) return 'img';
  if (list.every(o => o.type === 'formula')) return 'eq';
  if (list.every(o => o.type === 'text')) return 'text';
  return 'obj';
}
// 옛 서랍 항목(kind·source 없음)도 그대로 읽는다. 객체가 있으면 속성은 객체로 다시 정한다(예전에 「편집 가능」으로 잘못 적힌 것도 바로잡힘).
const norm = it => it && ({ ...it, kind: it.objects?.length ? clipKindFor(it.objects, it.kind) : KINDS.has(it.kind) ? it.kind : 'img', source: it.source || '옛 서랍', pinned: !!it.pinned, moving: !!it.moving });
// 같은 그림인지: 손대지 않은 그림 객체 하나만 든 항목은 그 그림의 원본으로, 아니면 항목 그림으로 견준다.
// 자르기(srcRect)·지우개(cutouts)·돌리기·뒤집기·투명도가 있으면 원본과 다른 그림이라 원본으로 견주지 않는다.
const fullRect = r => !r || (Math.abs((r.x || 0)) < 1e-6 && Math.abs((r.y || 0)) < 1e-6 && Math.abs((r.w ?? 1) - 1) < 1e-6 && Math.abs((r.h ?? 1) - 1) < 1e-6);
const untouchedImage = o => o?.type === 'image' && !editableImage(o) && typeof o.src === 'string' && o.src && fullRect(o.srcRect) && !(Array.isArray(o.cutouts) && o.cutouts.length)
  && !o.rotation && !o.flipX && !o.flipY && (o.opacity == null || o.opacity === 1)
  && !o.filter && !o.grayscale && !o.invert && !o.bgRemoved && (o.contrast == null || o.contrast === 1) && (o.brightness == null || o.brightness === 1);
export const clipPictureKey = it => { const o = Array.isArray(it?.objects) && it.objects.length === 1 ? it.objects[0] : null; return untouchedImage(o) ? o.src : it?.src || ''; };
const pictureKey = clipPictureKey;

// 11-29: 목록·크게 보기는 작은 그림(thumb, 긴 변 THUMB_EDGE 이하)을 그린다 — 50개 원본을 다 그리면 무거웠다. 넣기·붙이기는 원본 src 그대로.
// thumb: 없음(undefined) = 아직 안 만듦(옛 항목, 열 때 만든다), '' = 원본이 이미 작아서 원본을 쓴다.
export const THUMB_EDGE = 480;
export function thumbSize(w, h, edge = THUMB_EDGE) {
  if (!(w > 0) || !(h > 0)) return null;
  const k = Math.min(1, edge / Math.max(w, h));
  return k >= 1 ? null : { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
export const clipThumbSrc = it => (it && typeof it.thumb === 'string' && it.thumb.startsWith('data:image/') ? it.thumb : it?.src || '');
// 작은 그림을 만든다(브라우저). 만들 수 없으면(그림을 못 읽음) null — 그때는 원본을 그대로 보인다.
export async function makeThumb(src, edge = THUMB_EDGE) {
  if (typeof document === 'undefined' || typeof Image !== 'function') return null;
  // 12-04(사용자 「라이브러리 복사가 버벅인다」): 큰 사진은 <img>로 읽으면 화면 쪽에서 풀어 0.1~0.35초 멈췄다 —
  // createImageBitmap은 화면을 막지 않고 푼다. 못 쓰면(옛 브라우저·읽지 못함) 아래 예전 길로.
  if (typeof createImageBitmap === 'function' && typeof src === 'string' && src.startsWith('data:image/') && !src.startsWith('data:image/svg')) {
    let bmp = null, c = null;
    try {
      bmp = await createImageBitmap(await (await fetch(src)).blob());
      const size = thumbSize(bmp.width, bmp.height, edge);
      if (!size) return '';
      c = document.createElement('canvas'); c.width = size.w; c.height = size.h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, size.w, size.h);
      return c.toDataURL('image/png');
    } catch { /* 아래 예전 길 */ } finally { try { bmp?.close?.(); } catch { } if (c) { c.width = 0; c.height = 0; } }
  }
  const img = new Image(); img.decoding = 'async';
  try { await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('그림을 읽지 못했습니다.')); img.src = src; }); } catch { return null; }
  const size = thumbSize(img.naturalWidth, img.naturalHeight, edge);
  if (!size) return '';
  // 12-01: PNG를 뽑은 뒤 캔버스 화소 버퍼를 바로 놓는다(크기 0).
  let c = null;
  try { c = document.createElement('canvas'); c.width = size.w; c.height = size.h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, size.w, size.h); return c.toDataURL('image/png'); } catch { return null; }
  finally { if (c) { c.width = 0; c.height = 0; } }
}
// 옛 항목(thumb 없음)의 작은 그림을 만들어 둔다. 바뀐 것이 있으면 한 번만 알린다.
export async function clipEnsureThumbs(list) {
  let n = 0; const ids = [];
  for (const it of list || []) {
    if (!it || typeof it.thumb === 'string') continue;
    const thumb = await makeThumb(it.src); if (thumb == null) continue;
    const cur = await tx('readonly', s => s.get(it.id)); if (!cur || typeof cur.thumb === 'string') continue;
    await tx('readwrite', s => s.put({ ...cur, thumb })); n++; ids.push(it.id);
  }
  if (n) changed(ids);
  return n;
}

// 11-29: 라이브러리 그림이 주소(http·상대 경로·blob)로만 오면 「클립보드에 넣기」가 「넣을 그림이 없습니다」로 실패했다 — 그림 자료(data:)로 바꿔 넣는다.
const toBase64 = bytes => { if (typeof Buffer === 'function') return Buffer.from(bytes).toString('base64'); let out = ''; for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(out); };
export async function blobToDataUrl(blob) { const type = blob.type || 'application/octet-stream'; return `data:${type};base64,${toBase64(new Uint8Array(await blob.arrayBuffer()))}`; }
const baseHref = () => { try { return globalThis.location?.href || undefined; } catch { return undefined; } };
const crossOrigin = url => { try { const here = globalThis.location?.origin; return !!here && here !== 'null' && /^https?:$/.test(url.protocol) && url.origin !== here; } catch { return false; } };
export const CORS_MESSAGE = '다른 사이트의 그림이라 가져오지 못했습니다 — 그림을 내려받아 클립보드로 끌어 넣어 주세요.';
const NOT_IMAGE = '받은 파일이 그림이 아닙니다.';
// 브라우저가 읽을 수 있는 그림이면 캔버스로 다시 그려 PNG로 — fetch가 막힌 곳(설치판 file:// 등)이나 형식이 이상한 응답.
async function drawToDataUrl(href) {
  if (typeof document === 'undefined' || typeof Image !== 'function') throw new Error('그림을 읽지 못했습니다.');
  const img = new Image(); img.crossOrigin = 'anonymous';
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('그림을 읽지 못했습니다.')); img.src = href; });
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
  try { return c.toDataURL('image/png'); }// 다른 출처 그림이면 SecurityError
  finally { c.width = 0; c.height = 0; }// 원본 크기 캔버스 — PNG를 뽑은 뒤 바로 놓는다
}
export async function srcToDataUrl(src, { fetchImpl = globalThis.fetch } = {}) {
  if (typeof src !== 'string' || !src.trim()) throw new Error('클립보드에 넣을 그림이 없습니다.');
  if (src.startsWith('data:image/')) return src;
  if (src.startsWith('data:')) throw new Error('그림 파일이 아니라 클립보드에 넣을 수 없습니다.');
  let url; try { url = new URL(src, baseHref()); } catch { throw new Error('그림 주소가 올바르지 않습니다.'); }
  const foreign = crossOrigin(url);
  let fetchError = null;
  if (typeof fetchImpl === 'function') {
    try {
      const r = await fetchImpl(url.href, { credentials: 'same-origin' });
      if (!r.ok) throw Object.assign(new Error(`그림을 불러오지 못했습니다 (HTTP ${r.status}).`), { http: true });
      const blob = await r.blob();
      if (/^image\//.test(blob.type)) return await blobToDataUrl(blob);
      fetchError = new Error(NOT_IMAGE);
    } catch (e) { if (e?.http) throw e; fetchError = e; }
  }
  try { return await drawToDataUrl(url.href); }
  catch (e) { if (foreign || e?.name === 'SecurityError') throw new Error(CORS_MESSAGE); throw new Error(fetchError?.message === NOT_IMAGE ? NOT_IMAGE : '그림을 불러오지 못했습니다.'); }
}

// 1.7.3 밤샘 점검: 여러 장을 한꺼번에 넣으면 같은 밀리초에 들어가 at이 같아져, 목록 순서가 무작위 id 순서로 뒤집혔다
// (라이브러리 여러 영역 「클립보드에 넣기」는 1번이 맨 앞에 오게 뒤에서부터 넣는다). 넣는 시각을 늘 앞보다 크게 한다.
let lastClipAt = 0;
function clipNow() { lastClipAt = Math.max(Date.now(), lastClipAt + 1); return lastClipAt; }
// 12-01: 가벼운 목록 — 넣을 때마다 원본 그림까지 든 목록 전체(getAll, 수십~수백 MB)를 두 번 읽던 것을 없앤다.
// 항목마다 {id, at, pinned, moving, ref, fp(같은 그림 견주기용 지문)}만 기억해 두고, 같은 그림 후보·넘친 항목만 낱개로 읽는다.
// 다른 창·iframe이 바꾸면(BroadcastChannel) 버리고 다음에 한 번 다시 읽는다. 목록을 읽을 때마다(clipList) 새로 맞춘다.
let light = null, lightEpoch = 0;
// 12-02(F050): 목록 기억 — 원본까지 든 항목을 id별로 기억해 두고, 바뀐 항목(dirty)만 낱개로 다시 읽는다.
// 예전에는 항목 하나가 바뀔 때마다(띠가 닫혀 있어도, 다른 창 알림에도) 목록 전체를 getAll로 다시 읽었다(큰 그림 12개면 수백 ms).
let full = null;
const dirty = new Set();
function forgetAll() { full = null; light = null; dirty.clear(); lightEpoch++; }
function markDirty(ids) { for (const id of ids || []) if (typeof id === 'string' && id) dirty.add(id); }
async function syncFull() {
  if (!full) {
    const epoch = lightEpoch; dirty.clear();// 읽는 동안 바뀐 것은 다시 dirty에 들어와 다음에 낱개로 읽힌다
    const all = await tx('readonly', s => s.getAll());
    const map = new Map((all || []).filter(Boolean).map(it => [it.id, it]));
    if (epoch === lightEpoch) { full = map; light = new Map([...map.values()].map(it => [it.id, lightOf(it)])); }
    return map;
  }
  // 알림 없이 저장소가 바뀐 경우(다른 판의 창·직접 쓰기)도 놓치지 않게 id 목록(가벼움)만 견주어 새로 생기거나 없어진 것을 dirty로.
  { const epoch = lightEpoch, cache = full, keys = await tx('readonly', s => s.getAllKeys());
    if (epoch === lightEpoch && cache === full) { const have = new Set(keys || []);
      for (const id of have) if (!full.has(id)) dirty.add(id);
      for (const id of full.keys()) if (!have.has(id)) dirty.add(id); } }
  if (dirty.size && full) {
    const ids = [...dirty], epoch = lightEpoch, cache = full; dirty.clear();
    const rows = await tx('readonly', s => ids.map(id => s.get(id)));
    if (epoch === lightEpoch && cache === full) ids.forEach((id, i) => { const it = rows[i]?.result;
      if (it) { full.set(id, it); light?.set(id, lightOf(it)); } else { full.delete(id); light?.delete(id); } });
  }
  return full;
}
// 지문: 길이 + 앞·뒤 48자 + 고르게 뽑은 48자. 지문이 같을 때만 원본을 읽어 통째로 견준다(달라도 같다고 하지 않는다).
export function clipFingerprint(key) {
  if (typeof key !== 'string' || !key) return '';
  const n = key.length, step = Math.max(1, Math.floor(n / 48)); let mid = '';
  for (let i = step; i < n; i += step) mid += key[i];
  return `${n}:${key.slice(0, 48)}:${mid}:${key.slice(-48)}`;
}
// 항목이 차지하는 대략의 크기(글자 수 ≈ 바이트): 그림·작은 그림·5E 객체 원본.
const clipBytesOf = it => { let n = (typeof it.src === 'string' ? it.src.length : 0) + (typeof it.thumb === 'string' ? it.thumb.length : 0);
  if (Array.isArray(it.objects)) for (const o of it.objects) n += typeof o?.src === 'string' ? o.src.length : 200; return n; };
const lightOf = it => ({ id: it.id, at: +it.at || 0, pinned: !!it.pinned, moving: !!it.moving, ref: typeof it.ref === 'string' ? it.ref : '', fp: clipFingerprint(pictureKey(it)), bytes: clipBytesOf(it) });
async function lightList() {
  const map = await syncFull();
  if (light && full === map) return light;
  return new Map([...map.values()].map(it => [it.id, lightOf(it)]));
}
const getMany = async ids => ids.length ? (await tx('readonly', s => ids.map(id => s.get(id)))).map(r => norm(r.result)).filter(Boolean) : [];
// 돌려주는 항목은 기억과 나누지 않는다(구조는 새로 만들고 그림 글자열만 함께 쓴다) — 받는 쪽이 고쳐도 기억이 바뀌지 않게.
export async function clipList() {
  const map = await syncFull();
  return [...map.values()].map(it => norm(jsonClone(it))).sort((a, b) => b.at - a.at);
}
export async function clipGet(id) { return norm(await tx('readonly', s => s.get(id))); }
// 1.7.3: 맥·윈도우 클립보드에도 들어 있는 항목(띠의 초록 점) — 마지막으로 5E가 쓰거나 밖에서 받아 온 것 하나.
const OS_ID_KEY = 'fivee-clip-os-id';
export function clipOsId() { try { return globalThis.localStorage?.getItem(OS_ID_KEY) || ''; } catch { return ''; } }
export function setClipOsId(id) { try { if (id) globalThis.localStorage?.setItem(OS_ID_KEY, id); else globalThis.localStorage?.removeItem(OS_ID_KEY); } catch { } changed(); }
// 1.7.3(사용자 결정 12-01): 라이브러리에서 온 그림은 문서 출처(origin)를 품는다 — 클립보드를 거쳐 AI 칸으로 가도 어느 문서·몇 쪽·어느 영역인지 끊기지 않게.
// origin = { sourceKind('unified-library' 등), source({documentId, pageNumber, rect, documentTitle …} — 라이브러리 unifiedLibrarySourceMetadata 모양) }.
// 항목의 source(「라이브러리」 같은 화면 표시 글자)와는 다른 칸이다. 화면에는 그리지 않는다.
const ORIGIN_LIMIT = 20000;
export function clipOrigin(value) {
  if (!value || typeof value !== 'object') return null;
  try {
    const sourceKind = typeof value.sourceKind === 'string' ? value.sourceKind.slice(0, 40) : '';
    const source = value.source && typeof value.source === 'object' ? JSON.parse(JSON.stringify(value.source)) : null;
    if (!sourceKind && !source) return null;
    if (source && JSON.stringify(source).length > ORIGIN_LIMIT) return sourceKind ? { sourceKind, source: null } : null;
    return { sourceKind, source };
  } catch { return null; }
}
// 클립보드 항목 → AI 창 참고 그림(aiPanel.open의 references 한 칸). 출처가 있으면 예전 작업대가 넘기던 모양({sourceKind, source}) 그대로.
export function clipAiReference(it) {
  // 12-14: 출처 규칙은 ai-source-origin.js 한 곳(한글 그림=기출, 캔버스 객체의 문서 출처도 이어받음).
  const origin = clipItemSourceOrigin({ ...it, origin: clipOrigin(it?.origin) });
  return { dataUrl: it?.src, name: it?.name || '클립보드 그림', sourceKind: origin.sourceKind, ...(origin.source ? { source: origin.source } : {}) };
}
export async function clipAdd({ src, name = '그림', w = 0, h = 0, kind = 'img', source = '5E', objects = null, text = null, moving = false, ref = null, mm = null, canvasMm = false, onOS = false, origin = null } = {}) {
  const original = clipPictureKey({src, objects});
  const preserveOriginal = original !== src;
  src = await srcToDataUrl(original);
  if (preserveOriginal) {
    // 복사용 합성 PNG 대신 손대지 않은 원본 화소와 실제 크기를 보관한다.
    objects = [{...objects[0], src}];
    if (typeof Image === 'function') {
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('원본 이미지를 읽지 못했습니다.')); image.src = src; });
      w = image.naturalWidth; h = image.naturalHeight;
    }
  }
  // 크기를 알고 이미 작으면 그림을 다시 읽지 않는다(⌘C 직후 바로 들어가게).
  const thumb = w > 0 && h > 0 && !thumbSize(w, h) ? '' : await makeThumb(src);
  const item = { id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, src, name: String(name || '그림').slice(0, 80), w: Math.round(w) || 0, h: Math.round(h) || 0,
    at: clipNow(), kind: KINDS.has(kind) ? kind : 'img', source: String(source).slice(0, 40), pinned: false, moving: !!moving };
  if (thumb != null) item.thumb = thumb;
  if (Array.isArray(objects) && objects.length) item.objects = objects;
  if (typeof text === 'string' && text) item.text = text.slice(0, 20000);
  if (typeof ref === 'string' && ref) item.ref = ref.slice(0, 40);
  // 물리 크기(mm) — 띠에서 맥 클립보드로 다시 복사할 때 같은 크기로(1.7.3).
  if (mm && mm.w > 0 && mm.h > 0) item.mm = { w: +mm.w, h: +mm.h };
  // 12-03(사용자): 캔버스에서 나온 그림(⌥C 상자 복사·⌘C·내보내기 복사)은 캔버스로 돌아올 때 이 mm 그대로 넣는다 — clipCanvasMm.
  if (item.mm && canvasMm) item.canvasMm = true;
  origin = clipOrigin(origin); if (origin) item.origin = origin;
  // 같은 그림이 이미 있으면 새 카드를 하나 더 만들지 않는다 — 옛 카드를 빼고 새 것을 맨 앞에(고정·맥 클립보드 표시는 이어받음).
  // 옮기는 중(⌘X) 항목은 견주지 않는다.
  // 12-01: 목록 전체를 읽지 않는다 — 가벼운 목록에서 지문이 같은 것만 낱개로 읽어 통째로 견준다.
  const key = pictureKey(item), metas = await lightList(), fp = clipFingerprint(key);
  const before = moving || !key ? [] : (await getMany([...metas.values()].filter(m => !m.moving && m.fp === fp).map(m => m.id)))
    .filter(x => !x.moving && pictureKey(x) === key).sort((a, b) => b.at - a.at);
  // 고칠 수 있는 카드를 그림 한 장짜리가 밀어내지 않는다 — 고칠 수 있는 옛 카드를 맨 앞으로 올리고 새 카드는 만들지 않는다.
  const keep = !clipItemEditable(item) && before.find(clipItemEditable);
  if (keep) { const next = { ...keep, at: clipNow() }; if (!next.origin && item.origin) next.origin = item.origin;
    await tx('readwrite', s => s.put(next)); light?.set(next.id, lightOf(next));
    if (onOS) { try { globalThis.localStorage?.setItem(OS_ID_KEY, next.id); } catch { } } changed([next.id]); return next; }
  if (before.length) { if (before.some(x => x.pinned)) item.pinned = true; if (before.some(x => x.id === clipOsId())) onOS = true;
    // 같은 그림이면 출처도 이어받는다(새로 넣은 쪽이 출처를 모를 때만).
    if (!item.origin) { const known = before.find(x => x.origin)?.origin; if (known) item.origin = known; }
    // 새 이름이 「그림」처럼 뭉뚱그린 것이면 앞 카드의 이름(라이브러리 제목 등)을 이어받는다.
    if (/^(그림|5E 객체|한글 그림|클립보드 그림)$/.test(item.name) && before[0].name && !/^(그림|5E 객체)$/.test(before[0].name)) item.name = before[0].name; }
  if (onOS) { try { globalThis.localStorage?.setItem(OS_ID_KEY, item.id); } catch { } }
  // 한 거래로: 같은 그림의 옛 카드 빼기 → 새 카드 넣기 → 고정하지 않은 것이 50개를 넘으면 오래된 것 빼기 → 앞의 「옮기는 중」 풀기.
  // ⌘X는 하나만 「옮기는 중」으로 둔다 — 새로 잘라 내면 앞의 옮기는 중 표시는 보통 항목이 된다(원래 자리는 ⌘Z로 되돌린다).
  const gone = new Set(before.map(x => x.id)), mine = lightOf(item);
  const rest = [...metas.values()].filter(m => !gone.has(m.id) && m.id !== item.id);
  const unpinned = [mine, ...rest].filter(m => !m.pinned).sort((a, b) => b.at - a.at);
  const extra = []; let total = 0;
  unpinned.forEach((m, i) => { total += m.bytes || 0; if (i > 0 && (i >= LIMIT || total > (globalThis.__fiveEClipByteLimit || BYTE_LIMIT))) extra.push(m.id); });/* __fiveEClipByteLimit: 검사용 */
  const settle = moving ? rest.filter(m => m.moving).map(m => m.id) : [];
  const removed = [], settled = [];
  await tx('readwrite', s => {
    gone.forEach(id => s.delete(id));
    s.put(item);
    // 가벼운 목록이 낡았을 수 있다(다른 창이 방금 고정) — 지우기 전에 그 항목만 다시 읽어 확인한다.
    extra.forEach(id => { const r = s.get(id); r.onsuccess = () => { if (!r.result) removed.push(id); else if (!r.result.pinned) { s.delete(id); removed.push(id); } }; });
    settle.forEach(id => { const r = s.get(id); r.onsuccess = () => { if (r.result?.moving) { s.put({ ...r.result, moving: false }); settled.push(id); } }; });
  });
  if (light === metas) { gone.forEach(id => metas.delete(id)); removed.forEach(id => metas.delete(id));
    settle.forEach(id => { const m = metas.get(id); if (m) m.moving = false; });
    extra.filter(id => !removed.includes(id)).forEach(id => { const m = metas.get(id); if (m) m.pinned = true; });
    metas.set(item.id, mine); }
  changed([...gone, item.id, ...extra, ...settle]); return item;
}
// 캔버스에 다시 넣을 실제 크기(mm). 캔버스에서 나온 항목만 — 밖에서 온 그림·옛 항목(표시 없음)은 null(예전처럼 화소로 맞춘다).
// 12-03 고치기 전에 넣어 둔 캔버스 그림(표시 없음)도 출처(5E_image·5E 그림)와 mm가 있으면 캔버스 그림으로 본다.
const CANVAS_CLIP_SOURCES = new Set(['5E_image', '5E 그림']);
export function clipCanvasMm(it) { const m = it?.canvasMm || CANVAS_CLIP_SOURCES.has(it?.source) ? it?.mm : null; return m && m.w > 0 && m.h > 0 ? { w: +m.w, h: +m.h } : null; }
export async function clipRemove(id) { await tx('readwrite', s => s.delete(id)); light?.delete(id); changed([id]); }
export async function clipRemoveMany(ids) { await tx('readwrite', s => ids.forEach(id => s.delete(id))); ids.forEach(id => light?.delete(id)); changed(ids); }
export async function clipPin(id, on) { const it = await clipGet(id); if (!it) return; const next = { ...it, pinned: on == null ? !it.pinned : !!on }; await tx('readwrite', s => s.put(next)); light?.set(id, lightOf(next)); changed([id]); }
// 넣은 뒤 부른다: 잘라 낸(옮기는 중) 항목이면 클립보드에서 뺀다.
export async function clipConsume(id) { const it = await clipGet(id); if (it?.moving) await clipRemove(id); }
// ⌘X로 잘라 낸 5E 객체를 ⌘V로 붙였을 때: 같은 복사 표(ref)의 옮기는 중 항목을 뺀다.
export async function clipConsumeRef(ref) { if (!ref) return; const it = [...(await lightList()).values()].sort((a, b) => b.at - a.at).find(x => x.ref === ref && x.moving); if (it) await clipRemove(it.id); }
export function onClipChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const isClipDrag = dt => !!dt && [...(dt.types || [])].includes(CLIP_MIME);
export async function clipFromDrop(dt) { const id = dt?.getData(CLIP_MIME); return id ? clipGet(id) : null; }
export function clipIdsFromDrop(dt) { let ids = []; try { ids = JSON.parse(dt?.getData(CLIP_IDS_MIME) || '[]'); } catch { } if (!Array.isArray(ids) || !ids.length) { const id = dt?.getData(CLIP_MIME); ids = id ? [id] : []; } return ids.filter(x => typeof x === 'string'); }
export async function clipListFromDrop(dt) { return (await Promise.all(clipIdsFromDrop(dt).map(id => clipGet(id)))).filter(Boolean); }

// 옛 서랍 이름(받는 곳 코드가 그대로 쓴다).
export const drawerList = clipList, drawerGet = clipGet, drawerRemove = clipRemove, onDrawerChange = onClipChange;
export const drawerAdd = o => clipAdd({ source: '라이브러리', ...o });
export const isDrawerDrag = isClipDrag, drawerFromDrop = clipFromDrop;
