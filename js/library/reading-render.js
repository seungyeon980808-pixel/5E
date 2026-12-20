// PDF 조각의 렌더·복사 데이터와 검색어 강조 좌표를 분리한다. OCR은 수행하지 않는다.
const WORDS_TIMEOUT_MS = 1500;
const normalizedText = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/gu, "");

function validRect(rect) {
  return Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite)
    && rect[0] >= 0 && rect[1] >= 0 && rect[2] > 0 && rect[3] > 0
    && rect[0] + rect[2] <= 1 + 1e-9 && rect[1] + rect[3] <= 1 + 1e-9;
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
}

async function decodeImage(asset) {
  if (asset.bytes instanceof Uint8Array && typeof createImageBitmap === "function") {
    return createImageBitmap(new Blob([asset.bytes], { type: "image/png" }));
  }
  const ownedUrl = asset.bytes instanceof Uint8Array
    ? URL.createObjectURL(new Blob([asset.bytes], { type: "image/png" })) : null;
  try {
    const image = new Image();
    image.src = ownedUrl || asset.dataUrl;
    await image.decode();
    return image;
  } finally {
    if (ownedUrl) URL.revokeObjectURL(ownedUrl);
  }
}

function dataUrlFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// 페이지 단독 강조도 원본 단어 좌표와 같은 0~1 규격으로 반환한다.
export function pageReadingMarks(pageWords, query) {
  const needle = normalizedText(query);
  if (!needle || !Array.isArray(pageWords)) return [];
  let text = "";
  const spans = [];
  for (const word of pageWords) {
    if (!Array.isArray(word) || typeof word[0] !== "string") continue;
    const token = normalizedText(word[0]);
    const start = text.length;
    text += token;
    spans.push({ start, end: text.length, rect: word.slice(1) });
  }
  const hits = [];
  for (let start = text.indexOf(needle); start !== -1; start = text.indexOf(needle, start + 1)) {
    hits.push([start, start + needle.length]);
  }
  if (!hits.length && /\s/u.test(query.trim())) {
    const terms = [...new Set(query.trim().split(/\s+/u))];
    return [...new Map(terms.flatMap(term => pageReadingMarks(pageWords,term)).map(rect => [rect.join(","),rect])).values()];
  }
  // 한 단어에 여러 번 맞아도 단어 상자는 한 번만 반환한다.
  let hit = 0;
  return spans.filter(span => {
    while (hit < hits.length && hits[hit][1] <= span.start) hit += 1;
    return span.end > span.start && hit < hits.length && hits[hit][0] < span.end && validRect(span.rect);
  }).map(span => span.rect);
}

async function readingMarks({ parts, assets, layout, width, height, query, words, options }) {
  const needle = normalizedText(query);
  if (!needle || typeof words !== "function") return [];
  let timer;
  try {
    const timeout = Number.isFinite(options.readingMarksTimeoutMs) && options.readingMarksTimeoutMs > 0
      ? options.readingMarksTimeoutMs : WORDS_TIMEOUT_MS;
    const pages = await Promise.race([
      Promise.resolve().then(() => words()),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), timeout); }),
    ]);
    if (!Array.isArray(pages)) return [];
    const marks = [];
    for (let index = 0; index < parts.length; index += 1) {
      const pageIndex = parts[index].pageNumber - 1;
      const rect = assets[index].source?.rect ?? parts[index].rect;
      if (!validRect(rect)) continue;
      const [x, y, w, h] = rect;
      const box = layout[index];
      for (const [wx, wy, ww, wh] of pageReadingMarks(pages[pageIndex], query)) {
        const left = Math.max(x, wx), top = Math.max(y, wy);
        const right = Math.min(x + w, wx + ww), bottom = Math.min(y + h, wy + wh);
        if (right <= left || bottom <= top) continue;
        const mx = Math.max(0, Math.min(1, (left - x) / w * box.width / width));
        const my = Math.max(0, Math.min(1, (box.y + (top - y) / h * box.height) / height));
        marks.push([mx, my,
          Math.min(1 - mx, (right - left) / w * box.width / width),
          Math.min(1 - my, (bottom - top) / h * box.height / height)]);
      }
    }
    return marks;
  } catch {
    // 단어 조회·해석 실패는 렌더 및 고해상도 복사를 막지 않는다.
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * render(part)는 호출자가 options를 적용한 기존 materializers.pdf 반환값을 준다.
 * parts.rect 및 words()의 [text,x,y,w,h]는 모두 페이지 기준 0~1 좌표(왼쪽 위 원점).
 * words()는 문서 전체 페이지순 단어 배열이며 pageNumber - 1로 접근한다.
 * 합성은 원래 픽셀 크기로 왼쪽 정렬하며, 남는 폭은 흰색으로 채운다.
 * readingMarks는 합성 이미지 기준 0~1 좌표이고 PNG에는 그리지 않는다.
 */
export async function renderReading({ result, parts, options = {}, render, query = "", words }) {
  if (!Array.isArray(parts) || !parts.length || parts.some(part => !validRect(part?.rect))) {
    throw new TypeError("읽기 영역에는 0~1 정규화 좌표가 필요합니다.");
  }
  if (typeof render !== "function") throw new TypeError("PDF 렌더 함수가 필요합니다.");
  // 미리보기에서는 좌표 요청과 PDF 렌더를 겹치고, 좌표가 늦어져도 완성된 PNG를 먼저 반환한다.
  const defer = options.deferReadingMarks && normalizedText(query) && typeof words === "function";
  const wordTask = defer ? Promise.resolve().then(words).catch(() => []) : null;
  const assets = [];
  async function annotations(layout, width, height) {
    const task = readingMarks({parts, assets, layout, width, height, query,
      words: defer ? () => wordTask : words, options});
    return defer ? {pendingReadingMarks: task} : {readingMarks: await task};
  }
  for (const part of parts) {
    throwIfAborted(options.signal);
    assets.push(await render(part));
  }
  throwIfAborted(options.signal);
  if (parts.length === 1) {
    const marks = await annotations([{ y: 0, width: 1, height: 1 }],1,1);
    throwIfAborted(options.signal);
    return { ...assets[0], ...marks };
  }

  const images = [];
  const canvas = document.createElement("canvas");
  try {
    const layout = [];
    let width = 0, height = 0;
    for (const asset of assets) {
      throwIfAborted(options.signal);
      const image = await decodeImage(asset);
      images.push(image);
      const w = image.naturalWidth ?? image.width, h = image.naturalHeight ?? image.height;
      if (!(w > 0 && h > 0)) throw new Error("PDF 이미지 크기를 확인할 수 없습니다.");
      layout.push({ y: height, width: w, height: h });
      width = Math.max(width, w);
      height += h;
    }
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("읽기 이미지를 합성할 수 없습니다.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    images.forEach((image, index) => context.drawImage(image, 0, layout[index].y));
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value
      ? resolve(value) : reject(new Error("읽기 PNG를 만들 수 없습니다.")), "image/png"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dataUrl = await dataUrlFromBlob(blob);
    const marks = await annotations(layout,width,height);
    throwIfAborted(options.signal);
    return { ...assets[0], bytes, dataUrl, width, height, result: result ?? assets[0].result, ...marks };
  } finally {
    images.forEach(image => image.close?.());
    canvas.width = 0;
    canvas.height = 0;
  }
}

// 검색 카드만 일치한 단의 해당 줄로 이동한다. 원문 미리보기와 복사 범위는 유지한다.
export function matchedThumbnailPart(parts, pages, query, sizes) {
  const terms = query.trim().split(/\s+/u).filter(Boolean);
  const needles = terms.length > 1 ? [query,...terms] : terms;
  for (const needle of needles) {
    for (const part of parts) {
      const [x,y,w,h] = part.rect;
      const words = pages[part.pageNumber-1]?.filter(([,a,b,c,d]) =>
        a+c/2 >= x && a+c/2 <= x+w && b+d/2 >= y && b+d/2 <= y+h);
      const hit = pageReadingMarks(words,needle)[0];
      if (!hit) continue;
      const page = sizes.find(p => p.pageNumber === part.pageNumber);
      const ratio = page?.widthPoints / page?.heightPoints || 0.707;
      const visible = Math.min(h,w * ratio * 0.74);
      const top = Math.max(y,Math.min(y+h-visible,hit[1]-visible*0.3));
      return {...part,rect:[x,top,w,y+h-top]};
    }
  }
  return null;
}
