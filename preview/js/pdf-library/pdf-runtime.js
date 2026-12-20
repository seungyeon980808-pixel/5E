import { readPageTextContent } from "./pdf-text-content.js?v=1.7.0-four-session-integration";
import {
  createCropSource,
  createDocumentRecord,
  createItemRecord,
  createPageRecord,
  createRenderResult,
} from "./contract.js?v=1.7.0-four-session-integration";
import { collectPageGraphicMarks, detectFigureCandidates as detectGraphics } from "./figure-candidates.js?v=1.7.0-four-session-integration";
import { trimQuestionRectAtFooter } from "./page-geometry.js?v=1.7.0-four-session-integration";
import { createPdfiumRenderer } from "./pdfium-renderer.js?v=1.7.0-four-session-integration";

const PDFJS_MODULE_URL = new URL("../../vendor/pdfjs/pdf.mjs", import.meta.url); const PDFJS_WORKER_URL = new URL("../../vendor/pdfjs/pdf.worker.mjs", import.meta.url);
const DEFAULT_RENDER_PIXELS = 48_000_000; const DEFAULT_RENDER_DIMENSION = 16_384;
const DEFAULT_CACHE_BYTES = 64_000_000;

export function pdfOpenDiagnostic(error) {
  const message = error instanceof Error && error.message ? error.message : "PDF 문서를 열 수 없습니다.";
  return Object.freeze({ code: "PDF_OPEN_FAILED", message: message.slice(0, 2000), stage: "open", recoverable: true });
}

function resourceDirectory(relativePath) {
  const url = new URL(relativePath, import.meta.url);
  return globalThis.process?.versions?.node ? decodeURIComponent(url.pathname) : url.href;
}

function pageWordRecords(pdfjs, content, viewport) {
  const words = [];
  for (const item of content.items) {
    if (typeof item.str !== "string" || !item.transform) continue;
    const segments = [...item.str.matchAll(/\S+/gu)];
    if (segments.length === 0) continue;
    const transform = pdfjs.Util.transform(viewport.transform, item.transform);
    const itemHeight = Math.max(Math.abs(transform[3]), Number(item.height) || 0, 1);
    const itemWidth = Math.max(Number(item.width) || 0, 1);
    for (const segment of segments) {
      const startRatio = segment.index / item.str.length;
      const widthRatio = segment[0].length / item.str.length;
      const rect = [
        Math.max(0, transform[4] + itemWidth * startRatio) / viewport.width,
        Math.max(0, transform[5] - itemHeight) / viewport.height,
        Math.min(itemWidth * widthRatio, viewport.width) / viewport.width,
        Math.min(itemHeight, viewport.height) / viewport.height,
      ];
      const [x, y, width, height] = rect;
      if (x + width <= 1 && y + height <= 1) words.push({ text: segment[0], rect });
    }
  }
  return words;
}

export function detectPageItems(page) {
  const marginX = 8 / page.widthPoints;
  const marginY = 8 / page.heightPoints;
  const columnTolerance = 30 / page.widthPoints;
  const minHeight = 60 / page.heightPoints;
  const bottom = 1 - 30 / page.heightPoints;
  const numbered = page.words
    .map((word) => ({ match: /^(\d{1,2})\.$/u.exec(word.text), x: word.rect[0], y: word.rect[1] }))
    .filter((mark) => mark.match)
    .map((mark) => ({ number: Number(mark.match[1]), x: mark.x, y: mark.y }));
  const pageText = String(page.text ?? "").normalize("NFKC");
  const hasQuestionPrompt = /[?？]|옳은|고른|것은|구하(?:시오|라)|계산하(?:시오|라)|쓰시오|말하시오|서술하시오|다음\s*중/u.test(pageText);
  const hasAnswerKeyEvidence = /답안|(?:^|\s)답(?=\s|$)/u.test(pageText);
  const hasQuestionEvidence = !pageText.trim() || hasQuestionPrompt || numbered.length >= 3
    || page.words.some((word) => /^[①②③④⑤]$/u.test(word.text));
  if ((hasAnswerKeyEvidence && !hasQuestionPrompt) || !hasQuestionEvidence) return Object.freeze([]);
  const uniqueNumbers = new Map();
  for (const mark of numbered.sort((left, right) => left.x - right.x)) {
    if (!uniqueNumbers.has(mark.number)) uniqueNumbers.set(mark.number, mark);
  }
  const marks = [...uniqueNumbers.values()];
  if (marks.length === 0) return Object.freeze([]);

  const groups = [];
  for (const mark of [...marks].sort((left, right) => left.x - right.x)) {
    const group = groups.at(-1);
    if (!group || mark.x - group.at(-1).x > columnTolerance) groups.push([mark]);
    else group.push(mark);
  }
  const starts = groups.map((group) => Math.min(...group.map((mark) => mark.x)));
  const aligned = marks.map((mark) => {
    let column = 0;
    for (let index = starts.length - 1; index >= 0; index -= 1) {
      if (mark.x >= starts[index] - columnTolerance / 2) { column = index; break; }
    }
    return { ...mark, column };
  }).filter((mark) => Math.abs(mark.x - starts[mark.column]) <= columnTolerance / 2);

  const items = [];
  for (let column = 0; column < starts.length; column += 1) {
    const columnMarks = aligned.filter((mark) => mark.column === column).sort((left, right) => left.y - right.y);
    const right = column + 1 < starts.length ? starts[column + 1] - marginX : 1 - marginX;
    for (let index = 0; index < columnMarks.length; index += 1) {
      const mark = columnMarks[index];
      const y = Math.max(0, mark.y - marginY);
      const nextY = columnMarks[index + 1]?.y;
      const itemBottom = Math.min(1, nextY === undefined ? bottom : nextY - marginY);
      if (itemBottom - y < minHeight) continue;
      const rect = trimQuestionRectAtFooter(
        [Math.max(0, starts[column] - marginX), y, right - Math.max(0, starts[column] - marginX), itemBottom - y],
        page.words,
      );
      const source = createCropSource({ documentId: page.documentId, pageNumber: page.pageNumber, rect, fullPageFallback: false });
      items.push(createItemRecord({
        id: `${page.documentId}:p${page.pageNumber}:q${mark.number}`, itemNumber: mark.number,
        label: `${mark.number}`, confidence: 1, source,
      }));
    }
  }
  return Object.freeze(items.sort((left, right) => left.rect[0] - right.rect[0] || left.rect[1] - right.rect[1]));
}

function inputBytes(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data.slice(0));
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  throw new TypeError("PDF data must be an ArrayBuffer or Uint8Array view");
}

async function pngBytes(canvas) {
  if (typeof canvas.encode === "function") return new Uint8Array(await canvas.encode("png"));
  if (typeof canvas.toBlob !== "function") throw new TypeError("Canvas must support encode or toBlob");
  const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("PNG encoding failed")), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

// PNG를 뽑은 큰 캔버스는 바로 놓아 준다 — 크기를 0으로 하면 브라우저가 화소 버퍼(가로×세로×4바이트)를 GC를 기다리지 않고 돌려준다.
// 크기를 못 바꾸는 캔버스(Node 검사용 등)는 그대로 둔다.
function releaseCanvas(canvas) {
  try { canvas.width = 0; canvas.height = 0; } catch { }
}

function copyRenderResult(result) {
  return createRenderResult({ ...result, bytes: result.bytes.slice() });
}

export function createPdfRuntime(options = {}) {
  const canvasFactory = options.canvasFactory ?? {
    create(width, height) {
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      return canvas;
    },
  };
  const maxRenderPixels = options.maxRenderPixels ?? DEFAULT_RENDER_PIXELS;
  const maxRenderDimension = options.maxRenderDimension ?? DEFAULT_RENDER_DIMENSION;
  const maxCacheBytes = options.maxCacheBytes ?? DEFAULT_CACHE_BYTES;
  const maxOpenDocuments = options.maxOpenDocuments ?? 4;
  const opened = new Map();
  const generations = new Map();
  const renders = new Map();
  const inFlightRenders = new Map();
  let renderCacheBytes = 0;
  let pdfjsPromise;
  // 12-07(1.7.3): 설치판은 쪽 그리기를 PDFium 일꾼에 맡긴다(options.pdfiumRender). 글자·그림 상자·쪽 크기는 pdf.js 그대로.
  // PDFium이 실패하면 그 문서는 pdf.js로 그린다.
  const pdfium = options.pdfiumRender && typeof Worker === "function" && typeof OffscreenCanvas === "function" ? createPdfiumRenderer() : null;
  function pdfiumOpen(documentId, data) {
    if (!pdfium?.available || data === undefined) return null;
    let bytes; try { bytes = inputBytes(data).buffer; } catch { return null; }
    return pdfium.open(documentId, bytes).then(() => true, () => false);
  }

  async function pdfjs() {
    if (!pdfjsPromise) {
      pdfjsPromise = import(PDFJS_MODULE_URL.href).then((module) => {
        module.GlobalWorkerOptions.workerSrc = options.workerSrc ?? PDFJS_WORKER_URL.href;
        return module;
      });
    }
    return pdfjsPromise;
  }

  // 12-01: pdf.js 일꾼(Worker) 하나를 열려 있는 문서들이 함께 쓴다 — 전에는 문서마다 일꾼을 새로 띄웠다(문서 4개 = 일꾼 4개, 띄울 때마다 일꾼 코드를 다시 읽음).
  // getDocument에 worker를 건네면 pdf.js는 그 일꾼을 문서와 함께 없애지 않는다. 쓰는 문서가 하나도 없게 되면(모두 닫힘·캐시 비우기) 여기서 없앤다.
  // PDFWorker를 만들 수 없으면(옛 pdf.js 등) 예전처럼 문서마다 pdf.js가 알아서 띄운다.
  let sharedWorker = null, sharedWorkerUsers = 0;
  const taskWorkers = new WeakMap();
  function loadingTask(module, params) {
    let worker = null;
    try {
      if (typeof module.PDFWorker === "function") {
        if (!sharedWorker || sharedWorker.destroyed) { sharedWorker = new module.PDFWorker(); sharedWorkerUsers = 0; }
        worker = sharedWorker;
      }
    } catch { worker = null; }
    let task;
    try { task = module.getDocument(worker ? { ...params, worker } : params); }
    catch (error) { if (worker && sharedWorkerUsers === 0 && sharedWorker === worker) { sharedWorker = null; try { worker.destroy(); } catch { } } throw error; }
    if (worker) { sharedWorkerUsers += 1; taskWorkers.set(task, worker); }
    return task;
  }
  async function destroyTask(task) {
    try { await task.destroy(); }
    finally {
      const worker = taskWorkers.get(task);
      if (worker) {
        taskWorkers.delete(task);
        if (sharedWorker === worker && (sharedWorkerUsers -= 1) <= 0) { sharedWorker = null; sharedWorkerUsers = 0; try { worker.destroy(); } catch { } }
      }
    }
  }

  function getOpened(documentId) {
    const value = opened.get(documentId);
    if (!value) throw new RangeError(`PDF document is not open: ${documentId}`);
    opened.delete(documentId); opened.set(documentId, value);
    return value;
  }

  function removeCachedDocument(documentId) {
    for (const [key, value] of renders) {
      if (!key.startsWith(`${documentId}:`)) continue;
      renders.delete(key); renderCacheBytes -= value.bytes.byteLength;
    }
  }

  async function closeDocument(documentId) {
    generations.set(documentId, (generations.get(documentId) ?? 0) + 1);
    const value = opened.get(documentId);
    if (!value) return false;
    opened.delete(documentId); removeCachedDocument(documentId);
    if (value.pdfiumReady) void pdfium?.close(documentId);
    await destroyTask(value.task);
    return true;
  }

  async function openDocument(input) {
    if (!input || (input.data === undefined) === (input.url === undefined)) throw new TypeError("Provide exactly one PDF data or url source");
    if (input.signal?.aborted) throw input.signal.reason ?? new DOMException("Aborted", "AbortError");
    const generation = (generations.get(input.id) ?? 0) + 1;
    generations.set(input.id, generation);
    const module = await pdfjs();
    const pdfiumReady = pdfiumOpen(input.id, input.data);
    const task = loadingTask(module, {
      ...(input.data === undefined ? { url: input.url } : { data: inputBytes(input.data) }),
      cMapUrl: options.cMapUrl ?? resourceDirectory("../../vendor/pdfjs/cmaps/"), cMapPacked: true,
      standardFontDataUrl: options.standardFontDataUrl ?? resourceDirectory("../../vendor/pdfjs/standard_fonts/"),
      wasmUrl: options.wasmUrl ?? resourceDirectory("../../vendor/pdfjs/wasm/"),
      isEvalSupported: false, useWorkerFetch: false,
    });
    const abort = () => void destroyTask(task).catch(() => {});
    let previous;
    input.signal?.addEventListener("abort", abort, { once: true });
    try {
      const pdf = await task.promise;
      if (generations.get(input.id) !== generation) throw new DOMException("PDF open was superseded", "AbortError");
      previous = opened.get(input.id) ?? null;
      const metadataRecord = Object.freeze({
        id: input.id, title: input.title, source: input.source, pageCount: pdf.numPages,
        status: "unindexed", pages: Object.freeze([]),
      });
      opened.set(input.id, { pdf, record: metadataRecord, task, pdfiumReady });
      await input.onMetadata?.(metadataRecord);
      const pages = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        if (input.signal?.aborted) throw input.signal.reason ?? new DOMException("Aborted", "AbortError");
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const content = await readPageTextContent(page, { disableNormalization: false });
        const words = pageWordRecords(module, content, viewport);
        const base = { documentId: input.id, pageNumber, widthPoints: viewport.width, heightPoints: viewport.height, rotation: viewport.rotation, text: content.items.map((item) => item.str ?? "").join(" "), words };
        pages.push(createPageRecord({ ...base, items: detectPageItems(base) }));
        page.cleanup();
        if (pageNumber % 4 === 0 && pageNumber < pdf.numPages) {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
      const record = createDocumentRecord({
        id: input.id, title: input.title, source: input.source, pageCount: pdf.numPages,
        status: pages.some((page) => page.text.trim()) ? "indexed" : "image-only", pages,
      });
      if (generations.get(record.id) !== generation) throw new DOMException("PDF open was superseded", "AbortError");
      opened.set(record.id, { pdf, record, task, pdfiumReady });
      removeCachedDocument(record.id);
      if (previous && previous.task !== task) await destroyTask(previous.task);
      while (opened.size > maxOpenDocuments) await closeDocument(opened.keys().next().value);
      return record;
    } catch (error) {
      if (pdfiumReady) void pdfium?.close(input.id);
      const current = opened.get(input.id);
      if (current?.task === task) {
        opened.delete(input.id);
        if (previous) opened.set(input.id, previous);
      }
      await destroyTask(task);
      throw error;
    } finally {
      input.signal?.removeEventListener("abort", abort);
    }
  }

  async function openDocumentResource(input, record) {
    if (!input || (input.data === undefined) === (input.url === undefined)) throw new TypeError("Provide exactly one PDF data or url source");
    if (!record || record.id !== input.id || !Array.isArray(record.pages)) throw new TypeError("A matching persisted PDF record is required");
    if (input.signal?.aborted) throw input.signal.reason ?? new DOMException("Aborted", "AbortError");
    const generation = (generations.get(input.id) ?? 0) + 1;
    generations.set(input.id, generation);
    const module = await pdfjs();
    const pdfiumReady = pdfiumOpen(input.id, input.data);
    const task = loadingTask(module, {
      ...(input.data === undefined ? { url: input.url } : { data: inputBytes(input.data) }),
      cMapUrl: options.cMapUrl ?? resourceDirectory("../../vendor/pdfjs/cmaps/"), cMapPacked: true,
      standardFontDataUrl: options.standardFontDataUrl ?? resourceDirectory("../../vendor/pdfjs/standard_fonts/"),
      wasmUrl: options.wasmUrl ?? resourceDirectory("../../vendor/pdfjs/wasm/"),
      isEvalSupported: false, useWorkerFetch: false,
    });
    const abort = () => void destroyTask(task).catch(() => {});
    input.signal?.addEventListener("abort", abort, { once: true });
    try {
      const pdf = await task.promise;
      if (pdf.numPages !== record.pageCount) throw new Error("Persisted PDF page count does not match the source resource");
      if (generations.get(record.id) !== generation) throw new DOMException("PDF open was superseded", "AbortError");
      const previous = opened.get(record.id);
      opened.set(record.id, { pdf, record, task, pdfiumReady });
      removeCachedDocument(record.id);
      if (previous) await destroyTask(previous.task);
      while (opened.size > maxOpenDocuments) await closeDocument(opened.keys().next().value);
      return record;
    } catch (error) {
      await destroyTask(task);
      throw error;
    } finally {
      input.signal?.removeEventListener("abort", abort);
    }
  }

  async function ensurePageRecord(documentId, pageNumber) {
    const value = getOpened(documentId);
    const existing = value.record.pages.find(page => page.pageNumber === pageNumber);
    if (existing) return existing;
    const page = await value.pdf.getPage(pageNumber);
    try {
      const viewport = page.getViewport({ scale: 1 });
      const content = await readPageTextContent(page, { disableNormalization: false });
      const base = { documentId, pageNumber, widthPoints: viewport.width, heightPoints: viewport.height,
        rotation: viewport.rotation, text: content.items.map(item => item.str ?? "").join(" "),
        words: pageWordRecords(await pdfjs(), content, viewport) };
      const record = createPageRecord({ ...base, items: detectPageItems(base) });
      value.record = Object.freeze({ ...value.record, pages: Object.freeze([...value.record.pages, record]) });
      return record;
    } finally { page.cleanup(); }
  }

  async function render(source, dpi, signal, targetPixelWidth) {
    const parsedSource = createCropSource(source);
    const key = `${parsedSource.documentId}:${parsedSource.pageNumber}:${parsedSource.rect.join(",")}:${dpi}:${targetPixelWidth ?? ""}`;
    const cached = renders.get(key);
    if (cached) { renders.delete(key); renders.set(key, cached); return copyRenderResult(cached); }
    if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
    const existing = inFlightRenders.get(key);
    if (existing) {
      const result = await new Promise((resolve, reject) => {
        const onAbort = () => reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
        signal?.addEventListener("abort", onAbort, { once: true });
        existing.then(
          (val) => { signal?.removeEventListener("abort", onAbort); resolve(val); },
          (err) => { signal?.removeEventListener("abort", onAbort); reject(err); },
        );
      });
      return copyRenderResult(result);
    }
    const work = renderUncached(parsedSource, key, dpi, signal, targetPixelWidth);
    inFlightRenders.set(key, work);
    try {
      return await work;
    } finally {
      if (inFlightRenders.get(key) === work) inFlightRenders.delete(key);
    }
  }

  async function renderUncached(parsedSource, key, dpi, signal, targetPixelWidth) {
    const { pdf, pdfiumReady } = getOpened(parsedSource.documentId);
    const page = await pdf.getPage(parsedSource.pageNumber);
    // 12-01: 쪽을 받아 오는 사이에 취소됐으면 그리지 않는다 — 전에는 취소된 렌더도 캔버스를 만들고 그리기를 시작했다.
    if (signal?.aborted) { page.cleanup(); throw signal.reason ?? new DOMException("Aborted", "AbortError"); }
    const [x, y, widthRatio, heightRatio] = parsedSource.rect;
    if (Number.isFinite(targetPixelWidth) && targetPixelWidth > 0) {
      const base = page.getViewport({ scale: 1 });
      const cropWidth = base.width * widthRatio;
      const cropHeight = base.height * heightRatio;
      const budgetScale = Math.min((maxRenderDimension - 1) / cropWidth, (maxRenderDimension - 1) / cropHeight,
        Math.sqrt(maxRenderPixels / ((cropWidth + 1) * (cropHeight + 1))));
      dpi = Math.max(1, Math.min(Math.ceil(Math.max(dpi, 72 * targetPixelWidth / cropWidth)), Math.floor(72 * budgetScale)));
    }
    const viewport = page.getViewport({ scale: dpi / 72 });
    const width = Math.max(1, Math.ceil(viewport.width * widthRatio));
    const height = Math.max(1, Math.ceil(viewport.height * heightRatio));
    if (width > maxRenderDimension || height > maxRenderDimension || width * height > maxRenderPixels) {
      page.cleanup();
      throw new RangeError(`PDF render exceeds pixel budget (${width}x${height})`);
    }
    // 12-07: PDFium으로 그릴 수 있으면 그쪽(일꾼에서 PNG까지). 크기·자르는 자리는 위 pdf.js 계산을 그대로 써서 결과 크기가 같다.
    if (pdfiumReady && await pdfiumReady) {
      try {
        const bytes = await pdfium.render({ doc: parsedSource.documentId, page: parsedSource.pageNumber, width, height,
          fullWidth: Math.max(1, Math.round(viewport.width)), fullHeight: Math.max(1, Math.round(viewport.height)),
          offsetX: Math.round(viewport.width * x), offsetY: Math.round(viewport.height * y), rotate: 0 });
        page.cleanup();
        if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
        const result = createRenderResult({ bytes, width, height, dpi, source: parsedSource });
        if (result.bytes.byteLength <= maxCacheBytes) {
          while (renderCacheBytes + result.bytes.byteLength > maxCacheBytes && renders.size) {
            const oldest = renders.keys().next().value;
            renderCacheBytes -= renders.get(oldest).bytes.byteLength; renders.delete(oldest);
          }
          renders.set(key, copyRenderResult(result)); renderCacheBytes += result.bytes.byteLength;
        }
        return result;
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        console.warn("[5E] PDFium 쪽 그리기 실패 — pdf.js로 그립니다", error);
      }
    }
    const canvas = canvasFactory.create(width, height);
    const context = canvas.getContext("2d");
    const task = page.render({ canvasContext: context, viewport, transform: [1, 0, 0, 1, -viewport.width * x, -viewport.height * y], background: "#ffffff" });
    const cancel = () => task.cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      await task.promise;
      const bytes = await pngBytes(canvas);
      releaseCanvas(canvas);
      const result = createRenderResult({ bytes, width, height, dpi, source: parsedSource });
      if (result.bytes.byteLength <= maxCacheBytes) {
        while (renderCacheBytes + result.bytes.byteLength > maxCacheBytes && renders.size) {
          const oldest = renders.keys().next().value;
          renderCacheBytes -= renders.get(oldest).bytes.byteLength; renders.delete(oldest);
        }
        renders.set(key, copyRenderResult(result)); renderCacheBytes += result.bytes.byteLength;
      }
      return result;
    } finally {
      signal?.removeEventListener("abort", cancel); page.cleanup();
      releaseCanvas(canvas);// 취소·실패로 PNG를 못 뽑은 캔버스도 놓는다(위에서 이미 놓았으면 아무 일 없음)
    }
  }

  return Object.freeze({
    openDocument, openDocumentResource, ensurePageRecord, closeDocument,
    getDocument(documentId) { return opened.get(documentId)?.record ?? null; },
    async detectFigureCandidates(input) {
      const value = getOpened(input.documentId); const pageRecord = await ensurePageRecord(input.documentId, input.pageNumber);
      if (!pageRecord) throw new RangeError(`PDF page is unavailable: ${input.pageNumber}`);
      // 같은 쪽의 다음 문항에는 PDF 명령 목록을 다시 읽지 않는다. 열린 원문당 최근 한 쪽만 유지한다.
      if (value.graphicPage?.number !== input.pageNumber) {
        const page = await value.pdf.getPage(input.pageNumber);
        try {
          const marks = await collectPageGraphicMarks({ pdfjs: await pdfjs(), page });
          value.graphicPage = { number: input.pageNumber, marks };
        } finally { page.cleanup(); }
      }
      return detectGraphics({ item: input.item, marks: value.graphicPage.marks, words: pageRecord.words,
        pageWidthPoints: pageRecord.widthPoints, pageHeightPoints: pageRecord.heightPoints });
    },
    renderPage(input) { return render({ documentId: input.documentId, pageNumber: input.pageNumber, rect: [0, 0, 1, 1], fullPageFallback: true }, Math.max(36, input.dpi ?? 110), input.signal); },
    renderCrop(input) { return render(input.source, Math.max(36, input.dpi ?? 300), input.signal, input.targetPixelWidth); },
    async clearCache() {
      renders.clear(); renderCacheBytes = 0;
      const ids = [...opened.keys()];
      for (const id of ids) await closeDocument(id);
      generations.clear();
    },
  });
}
