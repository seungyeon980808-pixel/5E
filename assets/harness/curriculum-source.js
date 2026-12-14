// 2022/2015 개정 과학과 교육과정 고시 원문 PDF 페이지 이미지 연결.
// 1) 공개 공식 PDF 또는 이 기기에 저장된 공식 PDF를 우선 자동 연결한다.
// 2) 자동 연결이 안 되면 보조로 직접 PDF를 선택할 수 있고, 한 번 선택하면 같은 개정 연도에 재사용한다.
// 3) 원문 텍스트로 가짜 이미지를 합성하지 않는다. 실제 PDF 텍스트에서 성취기준 코드가 확인된 페이지만 렌더링한다.
const compact = value => String(value).normalize('NFKC').replace(/\s+/g, '');
const DB_NAME = 'fivee-curriculum-pdfs';
const STORE_NAME = 'pdfs';
const memCache = new Map();

export const OFFICIAL_CURRICULUM_SOURCES = Object.freeze({
  '2022': Object.freeze({
    key: '2022',
    label: '교육부 고시 제2022-33호 [별책 9] 과학과 교육과정',
    fileName: '2022-개정-과학과-교육과정-별책9.pdf',
    officialPageUrl: 'https://ncic.go.kr/inv/org/list.do',
    pdfUrls: Object.freeze([
      new URL('./data/2022-science.pdf', import.meta.url).href,
    ]),
  }),
  '2015': Object.freeze({
    key: '2015',
    label: '교육부 고시 제2015-74호 [별책 9] 과학과 교육과정',
    fileName: '2015-개정-과학과-교육과정-별책9.pdf',
    officialPageUrl: 'https://ncic.go.kr/inv/org/list.do',
    pdfUrls: Object.freeze([
      new URL('./data/2015-science.pdf', import.meta.url).href,
    ]),
  }),
});

export function normalizeEditionKey(edition) {
  const s = String(edition || '');
  if (s.includes('2015')) return '2015';
  if (s.includes('2022')) return '2022';
  return '2022';
}

function isPdfBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 5) return false;
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d; // %PDF-
}

function openCacheDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME, { keyPath: 'edition' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readCachedPdf(editionKey) {
  if (memCache.has(editionKey)) return memCache.get(editionKey);
  const db = await openCacheDb();
  if (!db) return null;
  try {
    const entry = await new Promise(resolve => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(editionKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (entry?.bytes) {
      const bytes = entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes);
      if (isPdfBytes(bytes)) {
        const record = { edition: editionKey, name: entry.name || OFFICIAL_CURRICULUM_SOURCES[editionKey]?.fileName || `${editionKey}.pdf`, source: entry.source || 'saved', bytes };
        memCache.set(editionKey, record);
        return record;
      }
    }
  } catch { /* ignore cache read failures */ } finally {
    try { db.close(); } catch {}
  }
  return null;
}

async function saveCachedPdf(editionKey, { name, bytes, source }) {
  const copy = new Uint8Array(bytes);
  const record = { edition: editionKey, name, source, bytes: copy, savedAt: Date.now() };
  memCache.set(editionKey, record);
  const db = await openCacheDb();
  if (!db) return;
  try {
    await new Promise(resolve => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ edition: editionKey, name, source, bytes: copy.buffer.slice(0), savedAt: record.savedAt });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch { /* ignore quota or private-mode errors */ } finally {
    try { db.close(); } catch {}
  }
}

export async function clearCachedCurriculumPdf(edition) {
  const editionKey = normalizeEditionKey(edition);
  memCache.delete(editionKey);
  const db = await openCacheDb();
  if (!db) return;
  try {
    await new Promise(resolve => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(editionKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch { /* ignore */ } finally {
    try { db.close(); } catch {}
  }
}

function candidateOfficialUrls(editionKey, overrideUrls) {
  const list = [];
  if (Array.isArray(overrideUrls)) list.push(...overrideUrls);
  else if (typeof overrideUrls === 'string' && overrideUrls) list.push(overrideUrls);
  const globalOverride = globalThis.__curriculumPdfSources?.[editionKey];
  if (Array.isArray(globalOverride)) list.push(...globalOverride);
  else if (typeof globalOverride === 'string' && globalOverride) list.push(globalOverride);
  const meta = OFFICIAL_CURRICULUM_SOURCES[editionKey];
  if (meta?.pdfUrls) list.push(...meta.pdfUrls);
  return [...new Set(list.filter(Boolean))];
}

async function fetchOfficialPdf(editionKey, { signal, sourceUrls } = {}) {
  const meta = OFFICIAL_CURRICULUM_SOURCES[editionKey];
  for (const url of candidateOfficialUrls(editionKey, sourceUrls)) {
    signal?.throwIfAborted();
    try {
      const res = await fetch(url, { credentials: 'omit', signal });
      if (!res.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      signal?.throwIfAborted();
      if (!isPdfBytes(bytes)) continue;
      return { name: meta?.fileName || `${editionKey}-science.pdf`, bytes, source: 'official' };
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return null;
}

export async function findCodePages(pdf, code, { signal, onProgress } = {}) {
  const needle = compact(code).replace(/^\[|\]$/g, '');
  if (!needle) throw new Error('성취기준 코드가 없습니다.');
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    signal?.throwIfAborted(); onProgress?.(n, pdf.numPages);
    const page = await pdf.getPage(n), text = compact((await page.getTextContent()).items.map(item => item.str || '').join(''));
    if (text.includes('[' + needle + ']')) pages.push(n);
  }
  signal?.throwIfAborted(); return pages;
}

async function loadPdfDocument(bytes, signal) {
  const pdfjs = await import('../../vendor/pdfjs/pdf.mjs'); signal?.throwIfAborted();
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.mjs', import.meta.url).href;
  // Pass a copy because pdf.js transfers the underlying ArrayBuffer to its worker.
  const data = new Uint8Array(bytes);
  const task = pdfjs.getDocument({
    data,
    cMapUrl: new URL('../../vendor/pdfjs/cmaps/', import.meta.url).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('../../vendor/pdfjs/standard_fonts/', import.meta.url).href,
    wasmUrl: new URL('../../vendor/pdfjs/wasm/', import.meta.url).href,
  });
  const loaded = await task.promise;
  signal?.throwIfAborted();
  return { task, pdf: loaded, pdfjs };
}

// 12-14: 성취기준 전체 형광펜. 쪽 글자 조각(strings)에서 [코드]부터 그 문장 끝(「다.」 또는 다음 [코드] 앞)까지를
// 조각별 글자 범위 [{index, from, to}]로 돌려준다(첫 번째로 나온 곳만). 없으면 [].
export function standardRanges(strings, code) {
  const needle = '[' + compact(code).replace(/^\[|\]$/g, '') + ']';
  let joined = '';
  const map = [];
  (strings || []).forEach((str, index) => {
    const raw = String(str || '');
    for (let k = 0; k < raw.length; k++) {
      const part = raw[k].normalize('NFKC').replace(/\s+/g, '');
      for (const ch of part) { joined += ch; map.push([index, k]); }
    }
  });
  const start = joined.indexOf(needle);
  if (start < 0) return [];
  const body = start + needle.length;
  const nextCode = joined.slice(body).search(/\[[^\]]{3,20}\]/);
  const stop = nextCode < 0 ? joined.length : body + nextCode;
  const period = joined.indexOf('다.', body);
  const end = period >= 0 && period < stop && period - body < 400 ? period + 2 : Math.min(stop, body + 200);
  const out = [];
  for (let n = start; n < end; n++) {
    const [index, k] = map[n];
    const last = out[out.length - 1];
    if (last && last.index === index) last.to = k + 1;
    else out.push({ index, from: k, to: k + 1 });
  }
  return out;
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function iconButton(text, label) {
  const b = el('button', 'btn cite-cur-icon', text);
  b.type = 'button'; b.setAttribute('aria-label', label); b.title = label;
  return b;
}

export function openCurriculumSource({ code, edition, sourceUrls } = {}) {
  const editionKey = normalizeEditionKey(edition);
  const meta = OFFICIAL_CURRICULUM_SOURCES[editionKey];
  const dialog = document.createElement('dialog');
  dialog.className = 'cite-image cite-curriculum';
  dialog.setAttribute('aria-label', `${edition} 교육과정 원문 PDF`);

  const head = el('div', 'cite-cur-head');
  const title = el('h3', '', `${edition} 교육과정 · `);
  title.append(el('code', 'cite-cur-code', code));
  const close = el('button', 'btn', '닫기');
  close.type = 'button'; close.onclick = () => dialog.close();
  head.append(title, close);

  // 쪽 이동 · 배율 · 형광펜 · 일치 쪽 · 파일 관리(접힘) — 시안 「‹ 142쪽 › 100% ▾ 형광펜 ⋯」
  const bar = el('div', 'cite-cur-bar');
  bar.hidden = true;
  const prevPage = iconButton('‹', '이전 쪽'), nextPage = iconButton('›', '다음 쪽');
  const pageInput = el('input', 'cite-cur-page-no');
  pageInput.type = 'number'; pageInput.min = '1'; pageInput.inputMode = 'numeric';
  pageInput.setAttribute('aria-label', '쪽 번호');
  const pageTotal = el('span', 'cite-cur-total', '');
  const pageGroup = el('div', 'cite-cur-group');
  pageGroup.append(prevPage, pageInput, pageTotal, nextPage);

  const zoom = el('select', 'cite-cur-zoom');
  zoom.setAttribute('aria-label', '배율');
  zoom.append(new Option('폭 맞춤', 'fit'), ...ZOOMS.map(z => new Option(Math.round(z * 100) + '%', String(z))));

  const marker = el('button', 'btn cite-cur-marker', '형광펜');
  marker.type = 'button'; marker.setAttribute('aria-pressed', 'true');

  const matchGroup = el('div', 'cite-cur-group cite-cur-match');
  const prev = iconButton('⌃', '이전 일치 페이지'), next = iconButton('⌄', '다음 일치 페이지');
  const matchLabel = el('span', 'cite-cur-match-no', '');
  matchGroup.append(matchLabel, prev, next);

  const files = el('details', 'cite-cur-files');
  const filesSummary = el('summary', 'btn cite-cur-icon', '⋯');
  filesSummary.setAttribute('aria-label', '파일 관리'); filesSummary.title = '파일 관리';
  const filesBody = el('div', 'cite-cur-files-body');
  const metaLine = el('p', 'cite-cur-meta', meta ? `${meta.label} · ` : '');
  if (meta?.officialPageUrl) {
    const link = el('a', '', '국가교육과정정보센터 공식 자료실');
    link.href = meta.officialPageUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
    metaLine.append(link);
  }
  const label = el('label', 'cite-cur-file', `${edition} 원문 PDF 직접 선택(보조 · 한 번 선택하면 재사용) `);
  const input = el('input');
  input.type = 'file'; input.accept = '.pdf,application/pdf';
  input.setAttribute('aria-label', `${edition} 교육과정 PDF 선택`);
  label.append(input);
  const clearCacheBtn = el('button', 'btn', '저장된 PDF 해제');
  clearCacheBtn.type = 'button'; clearCacheBtn.hidden = true;
  filesBody.append(metaLine, label, clearCacheBtn);
  files.append(filesSummary, filesBody);
  bar.append(pageGroup, zoom, marker, matchGroup);
  const tools = el('div', 'cite-cur-tools');
  tools.append(bar, files);

  const status = el('p', 'cite-cur-status', '공식 원문 PDF를 확인하는 중…');
  status.setAttribute('role', 'status');

  const stage = el('div', 'cite-cur-stage');
  const sheet = el('div', 'cite-cur-sheet');
  const canvas = document.createElement('canvas');
  canvas.hidden = true;
  canvas.style.display = 'none';
  canvas.setAttribute('aria-label', '원문 PDF 페이지');
  const marks = el('div', 'cite-cur-marks');
  sheet.append(canvas, marks);
  stage.append(sheet);
  stage.hidden = true;

  dialog.append(head, tools, status, stage);
  document.body.append(dialog);
  dialog.showModal();
  // 파일 관리는 접어 둔다. 자동 연결이 안 되거나 코드를 못 찾았을 때만 펼친다.

  let controller, task, renderTask, pages = [], pdf, pdfjsLib, currentName = '', renderSerial = 0, pageNo = 1, zoomMode = 'fit', markOn = true;
  const nav = { set hidden(v) { bar.hidden = v; stage.hidden = v; } };
  const clear = () => {
    controller?.abort();
    renderTask?.cancel();
    if (task) { void task.destroy().catch(() => {}); task = null; }
    canvas.hidden = true; canvas.style.display = 'none'; marks.replaceChildren(); nav.hidden = true; renderSerial++;
  };
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (zoomMode === 'fit' && pdf && !stage.hidden) { clearTimeout(resize.t); resize.t = setTimeout(() => void show({ keepScroll: true }), 120); }
  }) : null;
  resize?.observe(stage);
  dialog.addEventListener('close', () => { clear(); resize?.disconnect(); dialog.remove(); }, { once: true });

  function goTo(n) {
    if (!pdf) return;
    const target = Math.min(pdf.numPages, Math.max(1, Math.round(Number(n) || pageNo)));
    pageInput.value = String(target);
    if (target === pageNo && !canvas.hidden) return;
    pageNo = target; void show();
  }

  async function show({ keepScroll = false } = {}) {
    const serial = ++renderSerial; renderTask?.cancel();
    const index = pages.indexOf(pageNo);
    prevPage.disabled = pageNo <= 1; nextPage.disabled = pageNo >= pdf.numPages;
    pageInput.value = String(pageNo); pageInput.max = String(pdf.numPages); pageTotal.textContent = `/ ${pdf.numPages}쪽`;
    prev.disabled = !pages.some(p => p < pageNo); next.disabled = !pages.some(p => p > pageNo);
    matchLabel.textContent = index >= 0 ? `일치 ${index + 1}/${pages.length}` : `일치 ${pages.length}쪽`;
    status.textContent = index >= 0 ? `${currentName} · ${pageNo}쪽 · 일치 ${index + 1}/${pages.length}` : `${currentName} · ${pageNo}쪽`;
    try {
      const page = await pdf.getPage(pageNo); if (serial !== renderSerial) return;
      const base = page.getViewport({ scale: 1 });
      stage.hidden = false; // 폭 맞춤은 보이는 칸의 실제 폭으로 잰다
      const width = Math.max(200, stage.clientWidth - 2);
      const cssScale = zoomMode === 'fit' ? width / base.width : Number(zoomMode);
      // 선명도: 화면 배율(레티나)만큼 더 크게 그리고 CSS로 줄인다. 너무 큰 캔버스는 막는다.
      const dpr = Math.min(3, Math.max(1, globalThis.devicePixelRatio || 1));
      const renderScale = Math.min(cssScale * dpr, 4096 / base.width);
      const viewport = page.getViewport({ scale: renderScale });
      const off = document.createElement('canvas');
      off.width = Math.ceil(viewport.width); off.height = Math.ceil(viewport.height);
      renderTask = page.render({ canvasContext: off.getContext('2d'), viewport, background: '#fff' });
      await renderTask.promise;
      if (serial !== renderSerial) return;
      const ranges = index >= 0 ? await highlightRects(page, base) : [];
      if (serial !== renderSerial) return;
      canvas.width = off.width; canvas.height = off.height;
      canvas.getContext('2d').drawImage(off, 0, 0);
      sheet.style.width = Math.round(base.width * cssScale) + 'px';
      sheet.style.height = Math.round(base.height * cssScale) + 'px';
      canvas.style.width = '100%'; canvas.style.height = '100%';
      marks.replaceChildren(...ranges.map(r => {
        const m = el('span', 'cite-cur-mark');
        m.style.left = (r.left / base.width * 100) + '%'; m.style.top = (r.top / base.height * 100) + '%';
        m.style.width = (r.width / base.width * 100) + '%'; m.style.height = (r.height / base.height * 100) + '%';
        return m;
      }));
      marks.hidden = !markOn;
      canvas.hidden = false; canvas.style.display = 'block'; nav.hidden = false;
      if (!keepScroll) centerOn(ranges, base, cssScale);
    } catch {
      if (serial === renderSerial && !controller?.signal.aborted) {
        status.textContent = 'PDF 페이지를 표시하지 못했습니다. 다른 원문 PDF를 선택해 주세요.';
      }
    }
  }
  // 형광펜 칸: 쪽 좌표(배율 1, 위가 0)의 사각형들
  async function highlightRects(page, base) {
    try {
      const items = (await page.getTextContent()).items;
      const ranges = standardRanges(items.map(it => it.str || ''), code);
      return ranges.map(({ index, from, to }) => {
        const it = items[index], len = Math.max(1, (it.str || '').length);
        const tx = pdfjsLib.Util.transform(base.transform, it.transform);
        const h = Math.hypot(tx[2], tx[3]) || 10;
        const w = (it.width || 0) * base.scale;
        return { left: tx[4] + w * from / len - 1, top: tx[5] - h * 1.05, width: w * (to - from) / len + 2, height: h * 1.3 };
      }).filter(r => r.width > 0);
    } catch { return []; }
  }
  // 형광펜 칸이 보는 칸 한가운데 오게 옮긴다. 없으면 쪽 맨 위.
  function centerOn(rects, base, cssScale) {
    if (!rects.length) { stage.scrollTop = 0; stage.scrollLeft = 0; return; }
    const top = Math.min(...rects.map(r => r.top)), bottom = Math.max(...rects.map(r => r.top + r.height));
    const left = Math.min(...rects.map(r => r.left)), right = Math.max(...rects.map(r => r.left + r.width));
    stage.scrollTop = Math.max(0, (top + bottom) / 2 * cssScale - stage.clientHeight / 2);
    stage.scrollLeft = Math.max(0, (left + right) / 2 * cssScale - stage.clientWidth / 2);
  }

  async function openBytes({ name, bytes, source, persist = false }, current) {
    currentName = name;
    status.textContent = `${name} · PDF를 읽는 중…`;
    const loaded = await loadPdfDocument(bytes, current.signal);
    task = loaded.task; pdf = loaded.pdf; pdfjsLib = loaded.pdfjs;
    // 동봉 원문은 색인으로 후보를 좁히고 실제 쪽에서 코드를 재확인한다.
    pages = [];
    if (source === 'official') {
      try {
        const map = await fetch(new URL('./data/science-pages.json', import.meta.url),{signal:current.signal}).then(r=>r.json());
        const key = compact(code).replace(/^\[|\]$/g,'');
        for (const n of map[editionKey]?.[key] || []) {
          current.signal.throwIfAborted();
          const page = await pdf.getPage(n);
          const text = compact((await page.getTextContent()).items.map(x=>x.str||'').join(''));
          if(text.includes('['+key+']')) pages.push(n);
        }
      } catch { current.signal.throwIfAborted(); }
    }
    if (!pages.length) pages = await findCodePages(pdf, code, {
      signal: current.signal,
      onProgress: (n, total) => { status.textContent = `${name} · 코드 찾는 중 ${n}/${total}쪽`; },
    });
    if (!pages.length) {
      status.textContent = `${name}에서 ${code}를 찾지 못했습니다. 다른 개정 연도이거나 텍스트가 없는 스캔 PDF일 수 있습니다. 원문 이미지는 표시하지 않습니다.`;
      files.open = true;
      return false;
    }
    if (persist) await saveCachedPdf(editionKey, { name, bytes, source });
    clearCacheBtn.hidden = false;
    files.open = false;
    pageNo = pages[0];
    await show();
    return true;
  }

  prev.onclick = () => { const p = pages.filter(n => n < pageNo).pop(); if (p) goTo(p); };
  next.onclick = () => { const p = pages.find(n => n > pageNo); if (p) goTo(p); };
  prevPage.onclick = () => goTo(pageNo - 1);
  nextPage.onclick = () => goTo(pageNo + 1);
  pageInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); goTo(pageInput.value); }
  });
  pageInput.addEventListener('change', () => goTo(pageInput.value));
  zoom.onchange = () => { zoomMode = zoom.value; void show(); };
  marker.onclick = () => {
    markOn = !markOn; marker.setAttribute('aria-pressed', String(markOn)); marks.hidden = !markOn;
  };
  // 방향키: 글자 칸·고르기 칸 밖에서 ←/→(PageUp/PageDown)로 쪽을 넘긴다.
  dialog.addEventListener('keydown', e => {
    if (!pdf || bar.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest?.('input,select,textarea,summary')) return;
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goTo(pageNo - 1); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); goTo(pageNo + 1); }
  });
  clearCacheBtn.onclick = async () => {
    clear();
    await clearCachedCurriculumPdf(editionKey);
    clearCacheBtn.hidden = true; files.open = true;
    status.textContent = '저장된 원문 PDF 연결을 해제했습니다. 파일 관리에서 다시 선택하거나 창을 다시 열면 공식 자료를 확인합니다.';
  };

  input.onchange = async () => {
    clear();
    const file = input.files?.[0];
    if (!file) return;
    controller = new AbortController(); const current = controller;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer()); current.signal.throwIfAborted();
      if (!isPdfBytes(bytes)) {
        status.textContent = 'PDF 파일 형식이 아닙니다. 암호가 없고 텍스트를 포함한 원문 PDF를 선택해 주세요.';
        return;
      }
      await openBytes({ name: file.name, bytes, source: 'selected', persist: true }, current);
    } catch {
      if (!current.signal.aborted) {
        status.textContent = 'PDF를 읽지 못했습니다. 암호가 없고 텍스트를 포함한 원문 PDF를 선택해 주세요.';
      }
    }
  };

  // 자동 연결: 1) 저장된 PDF 재사용 → 2) 공개 공식 PDF 자동 내려받기 → 3) 보조 직접 선택 안내
  void (async () => {
    controller = new AbortController(); const current = controller;
    try {
      const cached = await readCachedPdf(editionKey);
      current.signal.throwIfAborted();
      if (cached) {
        clearCacheBtn.hidden = false;
        await openBytes({ name: cached.name, bytes: cached.bytes, source: cached.source, persist: false }, current);
        return;
      }
      status.textContent = `${edition} 공개 공식 원문 PDF를 불러오는 중…`;
      const official = await fetchOfficialPdf(editionKey, { signal: current.signal, sourceUrls });
      current.signal.throwIfAborted();
      if (official) {
        await openBytes({ name: official.name, bytes: official.bytes, source: 'official', persist: true }, current);
        return;
      }
      files.open = true;
      status.textContent = `${edition} 공개 공식 원문 PDF에 자동 연결하지 못했습니다. 위 파일 관리의 공식 자료실에서 내려받은 원문 PDF를 한 번만 선택하면 이 기기에서 계속 재사용합니다. (선택 파일은 서버에 올리지 않습니다.)`;
    } catch {
      if (!current.signal.aborted) {
        files.open = true;
        status.textContent = `${edition} 공개 공식 원문 PDF를 불러오지 못했습니다. 위 파일 관리에서 원문 PDF를 직접 선택하면 이 기기에서 재사용합니다.`;
      }
    }
  })();

  return dialog;
}
