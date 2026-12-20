// 12-07(1.7.3): PDFium 일꾼(pdfium-worker.js)을 부르는 작은 창구. 일꾼은 처음 쓸 때 하나만 띄우고 문서들이 같이 쓴다.
// 일꾼을 띄우지 못하거나 엔진이 한 번 실패하면 available이 거짓이 되어 pdf-runtime이 예전처럼 pdf.js로 그린다.
export function createPdfiumRenderer() {
  let worker = null, broken = false, serial = 0;
  const waiting = new Map();
  function start() {
    if (worker || broken) return worker;
    try {
      worker = new Worker(new URL('./pdfium-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => { const job = waiting.get(data.id); if (!job) return; waiting.delete(data.id); data.ok ? job.resolve(data) : job.reject(new Error(data.error)); };
      worker.onerror = event => { broken = true; for (const job of waiting.values()) job.reject(new Error(event.message || 'PDFium 일꾼 오류')); waiting.clear(); try { worker.terminate(); } catch { } worker = null; };
    } catch { broken = true; worker = null; }
    return worker;
  }
  function ask(message, transfer = []) {
    const w = start();
    if (!w) return Promise.reject(new Error('PDFium 일꾼을 띄우지 못했습니다'));
    const id = ++serial;
    return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); w.postMessage({ ...message, id }, transfer); });
  }
  return Object.freeze({
    get available() { return !broken; },
    /** bytes: ArrayBuffer(일꾼으로 넘어가 여기서는 비게 된다) */
    open(doc, bytes) { return ask({ op: 'open', doc, bytes }, [bytes]); },
    close(doc) { return worker ? ask({ op: 'close', doc }).catch(() => {}) : Promise.resolve(); },
    async render(request) { const reply = await ask({ op: 'render', ...request }); return new Uint8Array(reply.bytes); },
  });
}
