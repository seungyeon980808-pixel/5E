// 12-07(1.7.3): 설치판 라이브러리의 쪽 그리기 일꾼 — PDFium(WebAssembly, vendor/pdfium)으로 그리고 PNG까지 여기서 만든다.
// 교과서처럼 큰 사진이 많은 PDF에서 pdf.js보다 쪽마다 5~10배 빨랐다(교과서_중2 216쪽 220dpi: pdf.js 1.13초 · PDFium 0.22초).
// 글자 뽑기·그림 상자 찾기·쪽 크기는 pdf.js가 그대로 맡는다. 여기서는 그림만 그린다.
//
// 받는 말: { id, op: 'open', doc, bytes(ArrayBuffer) } · { id, op: 'render', doc, page(1부터), width, height, fullWidth, fullHeight, offsetX, offsetY, rotate } · { id, op: 'close', doc }
// 주는 말: { id, ok: true, bytes?(ArrayBuffer PNG) } · { id, ok: false, error }

const FPDF_ANNOT = 0x01, FPDF_REVERSE_BYTE_ORDER = 0x10; // 주석도 그리고, 바이트 순서를 RGBA로(캔버스 ImageData와 같게)
let enginePromise = null;
let sharedCanvas = null;
let sharedCtx = null;
const docs = new Map(); // doc → { handle, ptr }

function engine() {
  if (!enginePromise) enginePromise = (async () => {
    const { init } = await import(new URL('../../vendor/pdfium/pdfium.js', import.meta.url).href);
    const wasmBinary = await (await fetch(new URL('../../vendor/pdfium/pdfium.wasm', import.meta.url))).arrayBuffer();
    const P = await init({ wasmBinary });
    P.PDFiumExt_Init();
    return P;
  })();
  return enginePromise;
}

async function open(doc, bytes) {
  const P = await engine();
  close(P, doc);
  const data = new Uint8Array(bytes);
  const ptr = P.pdfium._malloc(data.length);
  P.pdfium.HEAPU8.set(data, ptr);
  const handle = P.FPDF_LoadMemDocument(ptr, data.length, '');
  if (!handle) { P.pdfium._free(ptr); throw new Error(`PDFium이 문서를 열지 못했습니다(오류 ${P.FPDF_GetLastError?.() ?? '?'})`); }
  docs.set(doc, { handle, ptr });
}

function close(P, doc) {
  const value = docs.get(doc);
  if (!value) return;
  docs.delete(doc);
  try { P.FPDF_CloseDocument(value.handle); } catch { }
  try { P.pdfium._free(value.ptr); } catch { }
}

async function render(message) {
  const P = await engine();
  const value = docs.get(message.doc);
  if (!value) throw new Error('PDFium 문서가 열려 있지 않습니다');
  const page = P.FPDF_LoadPage(value.handle, message.page - 1);
  if (!page) throw new Error(`PDFium이 ${message.page}쪽을 읽지 못했습니다`);
  const { width, height } = message;
  const bitmap = P.FPDFBitmap_CreateEx(width, height, 4, 0, 0); // FPDFBitmap_BGRA(4) — REVERSE_BYTE_ORDER로 RGBA가 된다
  try {
    P.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff);
    // 자른 부분만 그린다: 쪽 전체 크기(fullWidth×fullHeight)를 offset만큼 밀어 놓고 이 비트맵 크기만큼만 칠한다(pdf.js transform과 같은 뜻).
    P.FPDF_RenderPageBitmap(bitmap, page, -message.offsetX, -message.offsetY, message.fullWidth, message.fullHeight, message.rotate || 0, FPDF_ANNOT | FPDF_REVERSE_BYTE_ORDER);
    const buffer = P.FPDFBitmap_GetBuffer(bitmap), stride = P.FPDFBitmap_GetStride(bitmap);
    const pixels = new Uint8ClampedArray(width * height * 4);
    const heap = P.pdfium.HEAPU8;
    if (stride === width * 4) pixels.set(heap.subarray(buffer, buffer + pixels.length));
    else for (let row = 0; row < height; row += 1) pixels.set(heap.subarray(buffer + row * stride, buffer + row * stride + width * 4), row * width * 4);
    if (!sharedCanvas) {
      sharedCanvas = new OffscreenCanvas(width, height);
      sharedCtx = sharedCanvas.getContext('2d');
    } else if (sharedCanvas.width !== width || sharedCanvas.height !== height) {
      sharedCanvas.width = width;
      sharedCanvas.height = height;
    }
    sharedCtx.putImageData(new ImageData(pixels, width, height), 0, 0);
    const blob = await sharedCanvas.convertToBlob({ type: 'image/png' });
    return await blob.arrayBuffer();
  } finally {
    P.FPDFBitmap_Destroy(bitmap);
    P.FPDF_ClosePage(page);
  }
}

self.onmessage = async ({ data: message }) => {
  try {
    if (message.op === 'open') { await open(message.doc, message.bytes); self.postMessage({ id: message.id, ok: true }); return; }
    if (message.op === 'close') { if (enginePromise) close(await engine(), message.doc); self.postMessage({ id: message.id, ok: true }); return; }
    if (message.op === 'render') { const bytes = await render(message); self.postMessage({ id: message.id, ok: true, bytes }, [bytes]); return; }
    throw new Error(`모르는 요청: ${message.op}`);
  } catch (error) {
    self.postMessage({ id: message.id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};
