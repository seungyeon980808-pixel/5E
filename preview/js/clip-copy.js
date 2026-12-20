// 5E 복사 하나로(1.7.3 사용성 2묶음, 시안 1.7.3-시안4 1~2장) — 5E 어디서 「복사」하든 이 함수 하나를 부른다.
//
// ── 바깥에서 쓰는 API(바꾸지 않음) ─────────────────────────────────────────────
// copyToClipboard({ dataUrl | blob | svg | canvas, objects?, sourceRect?, label?, from,
//                   name?, kind?, widthMm?, heightMm?, dpi?, moving?, ref?, addToClip = true })
//   → Promise<{ ok: boolean, item?: 클립보드 항목, os?: 'desktop'|'web'|null, error?: Error }>
//   · 그림 하나(dataUrl·blob·svg 글·canvas, 모두 Promise여도 됨)를 흰 바탕 PNG로 맥·윈도우 클립보드에 쓴다.
//     벡터(svg·5E 객체)는 600 dpi, 래스터는 원래 화소보다 키우지 않는다. 어느 쪽이든 약 24MP를 넘지 않는다.
//     PNG에 실제 크기(pHYs)를 적어 한글·PPT·Keynote에 붙였을 때 물리 크기가 그대로다.
//     실제 크기는 widthMm·heightMm > dpi(래스터를 그린 dpi, 예: 600으로 그렸으면 dpi: 600) > PNG의 pHYs > 300 dpi로 봄 순서로 정한다.
//   · objects(5E 객체 배열)가 있으면 5E 전용 형식도 함께 쓴다 → 5E에 다시 붙이면 고칠 수 있는 객체로 들어온다.
//   · 5E 클립보드(머리줄 클립보드 단추의 띠)에도 넣고, sourceRect(화면 좌표 {left,top,width,height})에서
//     얇은 스캔선(0.7초)과 머리줄 단추까지 1초 날아가는 그림을 보인 뒤(움직임 줄이기면 알림만) 개수 배지를 올리고
//     단추 아래에 「✓ 복사됨 · 한글·PPT에서 ⌘V · 클립보드 ⌥V」를 2초 보인다. 실패하면 흐린 빨강 알림 5초.
//   · Safari는 사용자 동작 안에서만 클립보드 쓰기를 받는다 — 눌린 그 자리(클릭·⌘C)에서 기다리지 말고 바로 부른다.
//   · label: 알림 앞에 붙일 짧은 말(없으면 「복사됨」). from: 출처 이름(「5E 그림」「라이브러리」「AI 그래프」「5E_hwp」…).
// openClipboardStrip({ big?, context? }) — 클립보드 띠를 연다. big이면 크게 보기, context는 연 화면
//   ('image'·'library'·'ai'·'exam'·'hwp'; 생략하면 지금 화면에서 정한다).
// ──────────────────────────────────────────────────────────────────────────────
import { clipAdd, clipKindFor } from './drawer.js?v=1.7.0-four-session-integration';
import { markOSClipboardOwn } from './clipboard-store.js?v=1.7.0-four-session-integration';

export const CLIP_DPI = 600;
export const CLIP_MAX_PIXELS = 24e6;
export const RASTER_DEFAULT_DPI = 300;// 크기를 모르는 래스터 그림은 300 dpi로 본다(5E 인쇄 기본)
export const CLIP_DATA_FORMAT = '5e-clip';
export const WEB_CLIP_MIME = 'web application/x-5e-clip';
const MM_PER_INCH = 25.4;

// 크기 정하기(순수 함수, 검사용): 물리 크기(mm)와 원하는 dpi로 화소 수를 정하고, 넘으면 24MP 안으로 줄인다.
// 래스터(nativeW·nativeH)는 원래 화소보다 키우지 않는다. 돌려주는 dpi는 실제 화소/인치라 물리 크기가 그대로다.
export function clipRasterSize({ widthMm, heightMm, dpi = CLIP_DPI, maxPixels = CLIP_MAX_PIXELS, nativeW = 0, nativeH = 0 } = {}) {
  if (!(widthMm > 0) || !(heightMm > 0)) {
    if (!(nativeW > 0) || !(nativeH > 0)) return null;
    widthMm = nativeW / RASTER_DEFAULT_DPI * MM_PER_INCH; heightMm = nativeH / RASTER_DEFAULT_DPI * MM_PER_INCH;
  }
  let w = widthMm / MM_PER_INCH * dpi, h = heightMm / MM_PER_INCH * dpi;
  if (nativeW > 0 && nativeH > 0 && nativeW < w) { const k = nativeW / w; w *= k; h *= k; }
  if (w * h > maxPixels) { const k = Math.sqrt(maxPixels / (w * h)); w *= k; h *= k; }
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  return { width: w, height: h, dpi: w / (widthMm / MM_PER_INCH), widthMm, heightMm };
}

// PNG pHYs(물리 크기) 쓰기·읽기 — 순수 함수(Uint8Array). PNG가 아니면 그대로 돌려준다.
const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const isPng = b => b?.length > 33 && SIG.every((v, i) => b[i] === v);
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunks(b) { const out = []; let p = 8; const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  while (p + 12 <= b.length) { const len = dv.getUint32(p), type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]); out.push({ at: p, len, type }); p += 12 + len; if (type === 'IEND') break; }
  return out; }
export function readPngDpi(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (!isPng(b)) return null;
  const c = chunks(b).find(x => x.type === 'pHYs' && x.len === 9); if (!c) return null;
  const dv = new DataView(b.buffer, b.byteOffset + c.at + 8, 9);
  if (dv.getUint8(8) !== 1) return null;// 단위가 미터일 때만
  return { x: dv.getUint32(0) * 0.0254, y: dv.getUint32(4) * 0.0254 };
}
export function writePngDpi(bytes, dpi) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (!isPng(b) || !(dpi > 0)) return b;
  const old = chunks(b).filter(x => x.type === 'pHYs');
  let src = b;
  if (old.length) { const parts = []; let p = 0; for (const c of old) { parts.push(src.subarray(p, c.at)); p = c.at + 12 + c.len; } parts.push(src.subarray(p)); const n = parts.reduce((s, x) => s + x.length, 0); const o = new Uint8Array(n); let q = 0; for (const x of parts) { o.set(x, q); q += x.length; } src = o; }
  const ppm = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1; dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(src.length + 21); out.set(src.subarray(0, 33), 0); out.set(chunk, 33); out.set(src.subarray(33), 54);
  return out;
}

// 5E 전용 자료(객체 원본) — 맥 클립보드에 그림과 함께 쓰고, 5E에 다시 붙이면 읽는다.
export function encodeClipData({ objects = null, widthMm = 0, heightMm = 0, name = '', from = '' } = {}) {
  return JSON.stringify({ format: CLIP_DATA_FORMAT, version: 1, objects: Array.isArray(objects) && objects.length ? objects : null, widthMm: +widthMm || 0, heightMm: +heightMm || 0, name: String(name || ''), from: String(from || '') });
}
export function decodeClipData(text) {
  let v; try { v = typeof text === 'string' ? JSON.parse(text) : text; } catch { return null; }
  if (!v || v.format !== CLIP_DATA_FORMAT || v.version !== 1) return null;
  return { objects: Array.isArray(v.objects) && v.objects.length ? v.objects : null, widthMm: +v.widthMm || 0, heightMm: +v.heightMm || 0, name: String(v.name || ''), from: String(v.from || '') };
}

// ── 5E가 방금 쓴 그림(자기 복사) 기억 ── 5E에 다시 붙이면 그림 대신 객체로 넣는다.
// 창을 떠났다 돌아오면(다른 앱에서 복사했을 수 있음) 무효 — 설치판은 돌아올 때 맥 클립보드 서명으로 다시 확인한다.
const topWin = () => { try { return globalThis.top?.document ? globalThis.top : globalThis; } catch { return globalThis; } };
const own = () => (topWin().__fiveEClipOwn ||= { rec: null });
export function rememberOwnCopy(rec) { own().rec = rec ? { ...rec, at: Date.now(), valid: true } : null; }
export function forgetOwnCopy() { if (own().rec) own().rec.valid = false; }
// 붙이기(paste) 처리에서 그 자리에서 부른다: 클립보드 자료에 그림이 있고 5E가 방금 쓴 것이면 객체를 돌려준다.
export function ownObjectsForPaste(data) {
  const r = own().rec; if (!r?.valid || !r.objects?.length) return null;
  const hasImage = [...(data?.items || [])].some(i => i.kind === 'file' && /^image\//.test(i.type)) || [...(data?.types || [])].includes('Files');
  if (!hasImage) return null;
  return { objects: r.objects, clipRef: r.ref || null };
}
// 붙이기(paste) 처리에서 부른다: 5E가 방금 캔버스에서 복사한 그림(객체 원본 없음, 예: ⌥C 상자 복사)이면 그때의 mm·화소 수를 돌려준다.
// 붙일 그림의 화소 수가 같을 때만 그 mm로 넣는다(insertImageFromSrc의 sizeMm·sizeMmPx).
export function ownImageSizeForPaste(data) {
  const r = own().rec; if (!r?.valid || !r.mm || r.objects?.length) return null;
  const hasImage = [...(data?.items || [])].some(i => i.kind === 'file' && /^image\//.test(i.type)) || [...(data?.types || [])].includes('Files');
  return hasImage ? { sizeMm: { ...r.mm }, sizeMmPx: { ...r.px } } : null;
}
let ownWatch = false;
function watchOwnCopy() {
  if (ownWatch || typeof window === 'undefined') return; ownWatch = true;
  const w = topWin();
  // 5E 안의 iframe(5E_exam·5E_hwp 편집기)으로 초점이 옮겨 간 것은 떠난 것이 아니다.
  w.addEventListener('blur', () => setTimeout(() => { if (!w.document.hasFocus() || !(w.document.activeElement instanceof w.HTMLIFrameElement)) forgetOwnCopy(); }, 0));
  w.addEventListener('focus', () => { const r = own().rec, read = w.fiveEDesktop?.readClipboardImageInfo; if (!r?.sig || typeof read !== 'function') return;
    void read({ knownSig: r.sig }).then(info => { if (info?.sig && info.sig === r.sig) r.valid = true; }).catch(() => {}); });// 같은 그림이면 서명만 받는다(12-04)
}

// ── 그림 만들기 ──
const loadImage = src => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('그림을 읽지 못했습니다.')); i.src = src; });
const blobToBytes = async blob => new Uint8Array(await blob.arrayBuffer());
const toBlob = canvas => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('PNG를 만들지 못했습니다.')), 'image/png'));
function svgSizeMm(svg) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const mm = v => { const m = /^\s*([\d.]+)\s*(mm|cm|in|pt|px)?\s*$/.exec(v || ''); if (!m) return 0; const n = +m[1]; return { mm: n, cm: n * 10, in: n * 25.4, pt: n * 25.4 / 72, px: n * 25.4 / 96 }[m[2] || 'px']; };
  let w = mm(doc.getAttribute('width')), h = mm(doc.getAttribute('height'));
  if (!(w > 0) || !(h > 0)) { const vb = (doc.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number); if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) { w = vb[2] * 25.4 / 96; h = vb[3] * 25.4 / 96; } }
  return { w, h };
}
// 들어온 그림 하나 → { bytes(PNG, pHYs 포함), width, height, dpi, widthMm, heightMm }
// dpi: 래스터(blob·dataUrl·canvas)를 몇 dpi로 그렸는지 — 주면 그것으로 실제 크기를 정한다(예: 600 dpi로 그린 그림).
export async function renderClipPng({ dataUrl, blob, svg, canvas, widthMm, heightMm, dpi } = {}) {
  [dataUrl, blob, svg, canvas] = await Promise.all([dataUrl, blob, svg, canvas]);
  let source, bitmap = null, nativeW = 0, nativeH = 0, vector = false, srcDpi = null;
  if (canvas) { source = canvas; nativeW = canvas.width; nativeH = canvas.height; }
  else if (svg) {
    vector = true; const size = svgSizeMm(svg);
    if (!(widthMm > 0)) { widthMm = size.w; heightMm = size.h; }
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    try { source = await loadImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  } else {
    if (!blob && typeof dataUrl === 'string') blob = await (await fetch(dataUrl)).blob();
    if (!blob) throw new Error('복사할 그림이 없습니다.');
    if (/svg/.test(blob.type)) return renderClipPng({ svg: await blob.text(), widthMm, heightMm });
    srcDpi = readPngDpi(await blobToBytes(blob));
    // 12-04: 큰 사진은 createImageBitmap으로 화면을 막지 않고 푼다(웹킷은 <img>를 그릴 때 풀어 0.15초 넘게 멈췄다). 못 쓰면 예전처럼.
    if (typeof createImageBitmap === 'function') { try { bitmap = source = await createImageBitmap(blob); nativeW = source.width; nativeH = source.height; } catch { bitmap = source = null; } }
    if (!source) {
      const url = URL.createObjectURL(blob);
      try { source = await loadImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
      nativeW = source.naturalWidth; nativeH = source.naturalHeight;
    }
  }
  if (!(widthMm > 0) && !vector && dpi > 0 && nativeW > 0) { widthMm = nativeW / dpi * 25.4; heightMm = nativeH / dpi * 25.4; }
  if (!(widthMm > 0) && srcDpi?.x > 0) { widthMm = nativeW / srcDpi.x * 25.4; heightMm = nativeH / srcDpi.y * 25.4; }
  const size = clipRasterSize({ widthMm, heightMm, nativeW: vector ? 0 : nativeW, nativeH: vector ? 0 : nativeH });
  if (!size) throw new Error('그림 크기를 알 수 없습니다.');
  const out = document.createElement('canvas'); out.width = size.width; out.height = size.height;
  const g = out.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, size.width, size.height);
  g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, size.width, size.height);
  // 12-01: PNG를 뽑은 뒤 캔버스 화소 버퍼를 바로 놓는다(크기 0). 받은 canvas(source)는 부른 쪽 것이라 건드리지 않는다.
  try { bitmap?.close?.(); } catch { }
  let bytes; try { bytes = writePngDpi(await blobToBytes(await toBlob(out)), size.dpi); } finally { out.width = 0; out.height = 0; }
  return { bytes, width: size.width, height: size.height, dpi: size.dpi, widthMm: size.widthMm, heightMm: size.heightMm };
}
// 12-04(사용자 「라이브러리 복사가 버벅인다」): 큰 사진(수십 MB)을 글자로 한 번에 바꾸면(btoa) 화면이 0.2~0.6초 멈췄다 —
// FileReader는 화면을 막지 않고 바꾼다(재 보니 4000×2800에서 442ms → 29ms). 없으면 예전처럼 한다.
const bytesToDataUrlSync = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return `data:image/png;base64,${btoa(s)}`; };
const bytesToDataUrl = bytes => typeof FileReader !== 'function' || typeof Blob !== 'function' ? Promise.resolve(bytesToDataUrlSync(bytes))
  : new Promise(res => { const fr = new FileReader(); fr.onload = () => res(typeof fr.result === 'string' && fr.result.startsWith('data:image/png') ? fr.result : bytesToDataUrlSync(bytes)); fr.onerror = () => res(bytesToDataUrlSync(bytes)); fr.readAsDataURL(new Blob([bytes], { type: 'image/png' })); });

// ── 맥·윈도우 클립보드 쓰기 ── 설치판은 IPC(물리 크기 그대로 + 5E 형식), 웹은 navigator.clipboard(+웹 전용 형식).
// dataPromise: 5E 형식 글(없으면 null). 큰 그림이 든 객체는 이 글이 수십 MB라, ⌘C 처리기 안에서 바로 만들지 않고
// 그림이 다 된 뒤에 한 번만 만들어 설치판·웹 형식에 함께 쓴다(F046). 웹은 ClipboardItem에 Promise를 넘겨
// 사용자 동작 안에서 쓰기를 시작하는 것은 그대로다(Safari).
function writeOS(pngPromise, dataPromise, hasWebData, nav = null) {
  const w = topWin(), desktop = w.fiveEDesktop || globalThis.fiveEDesktop;
  if (typeof desktop?.writeClipboardImage === 'function') {
    return { via: 'desktop', done: Promise.all([pngPromise, dataPromise]).then(([r, data]) => desktop.writeClipboardImage({ png: r.bytes, data })).then(res => { if (!res?.ok) throw new Error(res?.message || '클립보드에 쓰지 못했습니다.'); return res; }) };
  }
  // nav: 다른 창(5E_hwp 편집기 iframe)의 사용자 동작 안에서 쓸 때 그 창의 clipboard·ClipboardItem.
  const clip = nav?.clipboard || globalThis.navigator?.clipboard, Item = nav?.ClipboardItem || globalThis.ClipboardItem;
  if (!clip?.write || typeof Item !== 'function') return { via: null, done: Promise.reject(new Error('이 브라우저는 그림 복사를 지원하지 않습니다.')) };
  const entries = { 'image/png': pngPromise.then(r => new Blob([r.bytes], { type: 'image/png' })) };
  entries['image/png'].catch(() => {});// 그림을 못 만들거나 취소되면 아래 done이 실패를 알린다 — 처리 안 된 거부로 남기지 않는다
  try { if (hasWebData && Item.supports?.(WEB_CLIP_MIME)) entries[WEB_CLIP_MIME] = dataPromise.then(text => new Blob([text || ''], { type: WEB_CLIP_MIME })); } catch { }// 크롬: 「web …」 형식은 Blob의 type이 같은 이름이어야 쓴다(text/plain이면 복사 전체가 실패했다)
  // 사용자 동작 안에서 바로 부른다(Safari는 동작 밖 쓰기를 막는다).
  let done; try { done = clip.write([new Item(entries)]).then(() => ({ ok: true })); } catch (e) { done = Promise.reject(e); }
  return { via: 'web', done };
}

// iframe(5E_exam·5E_hwp 편집기) 안의 화면 좌표 → 위 문서 좌표(날아가는 그림은 위 문서에 그린다).
function toTopRect(r) {
  if (!r || !(r.width >= 0)) return null;
  let x = r.left, y = r.top;
  try { for (let w = globalThis; w !== topWin() && w.frameElement; w = w.parent) { const f = w.frameElement.getBoundingClientRect(); x += f.left; y += f.top; } } catch { }
  return { left: x, top: y, width: r.width, height: r.height };
}
export function copyToClipboard(opts = {}) {
  watchOwnCopy();
  let objects = opts.objects ?? null;
  const { sourceRect = null, label = '', from = '5E', name, kind, moving = false, ref = null, addToClip = true, canvasSize = false } = opts;
  // PNG를 준비하면서 얻은 원본 크기로 라벨을 구성한다. Safari에서 쓰기 시작은 클릭 안에 유지한다.
  const pngPromise = renderClipPng(opts).then(r => {
    if (opts.getObjects) objects = opts.getObjects();
    return r;
  });
  pngPromise.catch(() => {});
  const dataPromise = pngPromise.then(r => encodeClipData({ objects, widthMm: r.widthMm, heightMm: r.heightMm, name, from }), () => null);
  // 웹은 동작 안에서 바로 쓰기를 시작한다 — 5E 형식은 객체가 있을 때만, 글은 그림과 함께 나중에 채운다.
  const os = writeOS(pngPromise, dataPromise, !!objects?.length || !!opts.getObjects, opts.nav);
  const ui = clipUi();
  const rect = toTopRect(sourceRect);
  return (async () => {
    let item = null, error = null;
    const osResult = await os.done.catch(e => { error = e; return null; });
    // canvasSize(12-03): 캔버스에서 나온 그림 — ⌘V로 다시 붙일 때 같은 mm로 넣도록 크기·화소 수를 기억한다(ownImageSizeForPaste).
    if (osResult) { const r = canvasSize ? await pngPromise.catch(() => null) : null;
      markOSClipboardOwn(osResult.sig); rememberOwnCopy({ objects, ref, sig: osResult.sig || null, ...(r?.widthMm > 0 ? { mm: { w: r.widthMm, h: r.heightMm }, px: { w: r.width, h: r.height } } : {}) }); }
    try {
      if (addToClip) {
        const r = await pngPromise;
        item = await clipAdd({ src: await bytesToDataUrl(r.bytes), w: r.width, h: r.height, name: name || label || from || '그림', kind: clipKindFor(objects, kind || 'img'), source: from, objects, moving, ref, mm: { w: r.widthMm, h: r.heightMm }, canvasMm: !!canvasSize, onOS: !!osResult,
          origin: await Promise.resolve(opts.origin).catch(() => null) });
      }
    } catch (e) { error ||= e; }
    // 부른 쪽이 그림을 넘기기 전에 취소(AbortError)했으면 조용히 끝낸다 — 창을 닫았는데 빨간 알림이 뜨지 않게.
    if (item || (!addToClip && osResult)) await ui.fly(rect, pngPromise);
    const ok = !!osResult && (!addToClip || !!item);
    if (ok) ui.toast({ ok, label });
    else if (error?.name !== 'AbortError') {
      const message = item ? '5E에만 저장했습니다. 시스템 클립보드에 쓰지 못했습니다.'
        : osResult ? '시스템에만 복사했습니다. 5E에 저장하지 못했습니다.'
        : error?.message || '복사하지 못했습니다';
      ui.toast({ ok, message }); error = new Error(message);
    }
    return { ok, item, os: os.via, osCopied: !!osResult, error: ok ? null : error };
  })();
}

// 클립보드 띠 열기 — 띠는 위 문서 하나에 있다(5E_exam iframe에서 불러도 위 문서의 띠가 열린다).
export function openClipboardStrip({ big = false, context } = {}) {
  const clip = topWin().fiveEClipboard || globalThis.fiveEClipboard;
  if (!clip) return false;
  if (big) clip.openBig?.({ context }); else clip.open?.({ context });
  return true;
}

// 날아가기·알림·배지 — 클립보드 띠(clipboard-view.js)가 단 함수를 쓴다. 띠가 없으면 조용히 넘어간다.
function clipUi() {
  const ui = topWin().fiveEClipUi || globalThis.fiveEClipUi;
  return { fly: async (rect, png) => { try { await ui?.fly?.(rect, png); } catch { } }, toast: o => { try { ui?.toast?.(o); } catch { } } };
}
