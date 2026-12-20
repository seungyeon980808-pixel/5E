// 도판의 이탤릭 변수와 첨자는 단어 OCR에서 구두점으로 읽히기 쉽다.
// 기기에 설치된 수학·본문 글꼴의 획과 비교하고, 모양이 불분명하면 OCR 결과를 유지한다.
const N = 24;
let templates;
function normalized(ctx, x, y, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const dst = canvas.getContext('2d');
  dst.imageSmoothingQuality = 'high';
  dst.drawImage(ctx.canvas, x, y, w, h, 0, 0, N, N);
  const rgba = dst.getImageData(0, 0, N, N).data;
  return Float32Array.from({ length: N * N }, (_, i) => ((1 - rgba[4 * i] / 255) * rgba[4 * i + 3]) / 255);
}
function buildTemplates() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }),
    list = [];
  for (const family of ['"Times New Roman",serif', 'Arial,sans-serif']) {
    for (const style of ['normal', 'italic']) {
      ctx.font = style + ' 78px ' + family;
      for (const char of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzαβγδεθλμρφωπ+') {
        ctx.clearRect(0, 0, 128, 128);
        ctx.fillText(char, 20, 96);
        const m = ctx.measureText(char),
          w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
          h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        if (w <= 0 || h <= 0) continue;
        list.push({
          char,
          ratio: w / h,
          bits: normalized(ctx, 20 - m.actualBoundingBoxLeft, 96 - m.actualBoundingBoxAscent, w, h),
        });
      }
    }
  }
  return list;
}
function identify(ctx, c, digit) {
  const width = c.r - c.l,
    height = c.b - c.t;
  if (height < 7 || width < 3) return null;
  const bits = normalized(ctx, c.l, c.t, width, height);
  let best = null,
    error = digit ? 0.19 : 0.13;
  for (const t of (templates ??= buildTemplates())) {
    if (t.char === '+' || (digit && !/\d/.test(t.char))) continue;
    let d = 0.09 * Math.abs(Math.log((t.ratio * height) / width));
    for (let i = 0; i < bits.length && d < error; i++) d += (t.bits[i] - bits[i]) ** 2 / bits.length;
    if (d < error) {
      best = t.char;
      error = d;
    }
  }
  return best;
}

export function mathGlyphs(ctx, group) {
  const parts = group.parts.slice().sort((a, b) => a.l - b.l);
  if (!parts.length || parts.length > 8 || parts.some((c, i) => i && c.l < parts[i - 1].r - 1)) return;
  const height = Math.max(...parts.map((c) => c.b - c.t));
  let result = '';
  for (const c of parts) {
    const small = c.b - c.t < height * 0.72;
    const char = identify(ctx, c, small);
    if (!char || (small && !result)) return;
    result += (small ? (c.t > group.t + height * 0.28 ? '_' : '^') : '') + char;
  }
  return result;
}

// 작은 글자는 안티앨리어싱 때문에 획이 끊겨도 같은 글자의 투영 영역으로 비교한다.
function matchPrinted(ctx, box, allowed, minimum = 0.57) {
  const w = box.r - box.l,
    h = box.b - box.t;
  if (w < 2 || h < 6) return;
  const bits = normalized(ctx, box.l, box.t, w, h);
  const overlap = (a, b) => {
    let dot = 0,
      left = 0,
      right = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      left += a[i] ** 2;
      right += b[i] ** 2;
    }
    return dot / Math.sqrt(left * right || 1);
  };
  let best = 0,
    char;
  for (const t of (templates ??= buildTemplates())) {
    if (!allowed.test(t.char)) continue;
    const score = overlap(bits, t.bits) - 0.14 * Math.abs(Math.log(w / h / t.ratio));
    if (score > best) {
      best = score;
      char = t.char;
    }
  }
  return best > minimum ? char : null;
}

export function printedLabel(ctx, g, ocr) {
  const sorted = g.parts.slice().sort((a, b) => a.l - b.l);
  const height = g.b - g.t;
  const last = sorted.at(-1);
  const korean = ocr.match(/^[가-힣]+/);
  if (korean) {
    const gap = last.l - Math.max(...sorted.slice(0, -1).map((c) => c.r));
    if (sorted.length > 1 && gap >= height * 0.26 && last.b - last.t > height * 0.72) {
      const suffix = matchPrinted(ctx, last, /^[A-Z0-9]$/);
      if (suffix && /^[A-Z]$/.test(suffix)) return korean[0] + ' ' + suffix;
    }
    return ocr;
  }
  if (sorted.length > 10 || !sorted.length) return ocr;
  const sub = sorted.filter((c) => c.t > g.t + 0.42 * height && c.b > g.b - 0.32 * height);
  const tail = sub.length && sub.length < sorted.length && sub.every((c) => c.l >= g.l + 0.45 * (g.r - g.l));
  const body = tail ? sorted.filter((c) => !sub.includes(c)) : sorted;
  if (body.some((c, i) => i && c.l < body[i - 1].r - 1)) return ocr;
  if (tail) {
    const digit = matchPrinted(
      ctx,
      { l: Math.min(...sub.map((c) => c.l)), r: g.r, t: Math.min(...sub.map((c) => c.t)), b: g.b },
      /\d/,
    );
    if (!digit) return ocr;
    const letters = body.map((c, i) => matchPrinted(ctx, c, i === body.length - 1 ? /[A-Za-zα-ω]/ : /[0-9]/));
    if (letters.every(Boolean)) {
      if (ocr[0] === letters[0].toUpperCase()) letters[0] = ocr[0];
      return letters.join('') + '_' + digit;
    }
  }
  if (/^[a-zA-Z0-9α-ω]+$/.test(ocr) && ocr.length === body.length) {
    const letters = body.map((c) => matchPrinted(ctx, c, /[a-zA-Z0-9α-ω]/));
    if (letters.every(Boolean)) {
      if (letters[0] === 'B' && ocr[0] === '8') return 'B' + ocr.slice(1);
      if (
        /^\d+[a-zA-Z]+$/.test(letters.join('')) &&
        ocr.slice(1).toLowerCase() === letters.slice(1).join('').toLowerCase()
      )
        return letters[0] + ocr.slice(1);
      if (letters.length === 1 && /^[α-ω]$/.test(letters[0])) return letters[0];
    }
  }
  return ocr;
}

// 한글 사이의 독립된 영문 기호만 획으로 다시 확인한다. 나머지 낱말과 공백을 보존한다.
function mixedCaption(ctx, parts, height, raw) {
  const tokens = raw.trim().split(/\s+/);
  const slots = tokens.flatMap((s, i) => (/^[A-Z0-9^]$/.test(s) ? [i] : []));
  if (!slots.length) return;
  const symbols = parts.filter(
    (c) =>
      c.b - c.t >= height * 0.7 &&
      c.r - c.l > height * 0.32 &&
      parts.every((p) => p === c || Math.max(p.l - c.r, c.l - p.r) > height * 0.18),
  );
  if (symbols.length !== slots.length) return;
  for (const [i, slot] of slots.entries()) {
    const char = matchPrinted(ctx, symbols[i], /[A-Z0-9]/, 0.82);
    if (!char) return;
    tokens[slot] = char;
  }
  return tokens.join(' ');
}

// 이탤릭 v는 위가 열려 있고 아래에서 양쪽 획이 만난다. ρ나 D는 위쪽이 닫혀 있다.
function openBowl(ctx, c) {
  const ratio = (c.r - c.l) / (c.b - c.t);
  if (ratio < 0.74 || ratio > 1.12) return false;
  const bits = normalized(ctx, c.l, c.t, c.r - c.l, c.b - c.t);
  const dark = (x, y) => bits[y * N + x] > 0.32;
  const any = (x0, x1, y0, y1) => {
    for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) if (dark(x, y)) return true;
    return false;
  };
  return !any(12, 16, 0, 13) && any(0, 11, 6, 12) && any(17, 24, 6, 12) && any(8, 15, 20, 24);
}

// OCR과 인쇄체 판독이 불일치할 때, 실제 분리된 글자 수와 위치로 확인할 수 있는 경우만 교체한다.
export function reconcilePrint(ctx, g, raw, text) {
  const parts = g.parts.slice().sort((a, b) => a.l - b.l);
  const height = g.b - g.t;
  if (/[가-힣]/.test(raw) && parts.length >= 3) return mixedCaption(ctx, parts, height, raw) || text;
  if (!parts.length || parts.length > 6) return text;
  const first = parts[0],
    last = parts.at(-1);
  if (/^\d+\s*[a-z]+\/[a-z]+$/i.test(raw)) return raw.replace(/\s/g, '');
  if (/^[A-Za-z][’′']$/.test(raw) && parts.length === 2 && last.b < g.t + height * 0.5) return raw[0] + '′';
  if (parts.length === 1) {
    const char = matchPrinted(ctx, first, /[A-Za-z0-9α-ω]/, 0.77);
    if (char && (/^[0-9|)]{1,3}$/.test(raw.replace(/\s/g, '')) || /^[0-9/]+$/.test(raw))) return char;
    if (/^[ρvV]$/.test(text) && openBowl(ctx, first)) return 'v';
    return text;
  }
  if (parts.length === 2 && last.t > g.t + height * 0.3 && last.b - first.b > height * 0.2 && openBowl(ctx, first)) {
    const sub = matchPrinted(ctx, last, /\d/, 0.82);
    if (sub) return 'v_' + sub;
  }
  // 영문자 아래첨자는 숫자 첨자와 달리 가로 영역이 포개지기도 한다.
  if (
    parts.length === 2 &&
    last.t - first.t > height * 0.36 &&
    last.b - first.b > height * 0.16 &&
    last.l - first.l > height * 0.5 &&
    last.b - last.t < height * 0.65
  ) {
    const body = matchPrinted(ctx, first, /[A-Za-z0-9]/, 0.9);
    const sub = matchPrinted(ctx, last, /[A-Za-z0-9]/, 0.9);
    if (body && sub && /^[A-Z]{2}$/.test(body + sub)) return body + '_' + sub;
  }
  if (parts.some((c, i) => i && c.l < parts[i - 1].r - 1)) {
    // 갈라진 획은 별도 첨자로 붙이지 않는다.
    if (parts.length === 3 && last.l >= parts[1].l && last.r <= parts[1].r + 1 && last.b <= parts[1].b + 1) {
      const a = matchPrinted(ctx, first, /[0-9A-Za-z]/, 0.82);
      const b = matchPrinted(ctx, parts[1], /[0-9A-Za-z]/, 0.82);
      if (a && b && /^\d[a-z]$/.test(a + b)) return a + b;
    }
    return text;
  }
  const chars = parts.map((c) => matchPrinted(ctx, c, /[0-9A-Za-zα-ω+]/, 0.73));
  if (!chars.every(Boolean)) return text;
  const word = chars.join('');
  if (/^\+\d*[A-Za-z]$/.test(word)) return word;
  if (/^\d+[a-z]$/.test(word) && Math.abs(last.b - first.b) < height * 0.14 && last.t - g.t < height * 0.4) return word;
  if (/^[A-Z]{2,}\d$/.test(word) && last.b - first.b > height * 0.18 && last.t - g.t > height * 0.4)
    return word.slice(0, -1) + '_' + word.at(-1);
  return text;
}

// 축 화살표 끝의 작은 이탤릭체는 x와 y 양쪽의 위치와 획이 함께 맞을 때만 보정한다.
export function recoverAxisLetters(ctx, marks, groups, labels) {
  const arrows = marks.filter((m) => m.type === 'vector' || m.type === 'arrow');
  const right = arrows.filter(({ a, b }) => b[0] > a[0] && Math.abs(a[1] - b[1]) < 2);
  const up = arrows.filter(({ a, b }) => b[1] < a[1] && Math.abs(a[0] - b[0]) < 2);
  if (!right.length || !up.length) return;
  const near = (g, arrow, vertical) => {
    const [x, y] = arrow.b,
      h = g.b - g.t;
    if (h < 12 || g.parts.length < 2 || g.parts.length > 5 || g.r - g.l > 1.3 * h) return false;
    return vertical
      ? g.r < x && x - g.r < h && Math.abs(g.t - y) < h * 0.6
      : g.t > y && g.t - y < h && Math.abs(g.r - x) < h * 0.6;
  };
  const present = (g) => labels.find((o) => o.box[0] === g.l && o.box[1] === g.t);
  const xs = groups.filter(
    (g) => right.some((a) => near(g, a, false)) && !present(g) && matchPrinted(ctx, g, /[xy]/, 0.64) === 'x',
  );
  const ys = groups.filter(
    (g) => up.some((a) => near(g, a, true)) && present(g)?.text === '0' && matchPrinted(ctx, g, /[xy]/, 0.47) === 'y',
  );
  if (xs.length !== 1 || ys.length !== 1) return;
  const [x] = xs,
    [y] = ys;
  if (x.l <= y.r || x.t <= y.b) return;
  // y의 아래 꼬리와 열린 윗부분을 확인한다.
  const pixels = normalized(ctx, y.l, y.t, y.r - y.l, y.b - y.t);
  let top = 0,
    tail = 0;
  for (let row = 0; row < 5; row++) {
    for (let col = 10; col < 15; col++) top += pixels[row * N + col];
    for (let col = 1; col < 10; col++) tail += pixels[(N - 1 - row) * N + col];
  }
  if (top > 10 || tail < 6) return;
  present(y).text = 'y';
  labels.push({ type: 'text', text: 'x', box: [x.l, x.t, x.r, x.b] });
}
