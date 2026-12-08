// Text-font fractions have a drawn rule, not an equation-font fraction glyph.
// A rule and two tightly stacked, centred rows are required; ordinary prose is untouched.
const right = item => item.x + item.width;
// 끝 띄어쓰기를 뺀 오른쪽 끝(「A 」처럼 띄어쓰기가 붙은 조각은 가운데 맞춤을 잘못 잰다, 12-07 2023 수능 생명과학Ⅱ 11번).
const inkRight = item => { const chars = [...item.value], kept = [...item.value.trimEnd()].length; return chars.length && kept ? item.x + item.width * kept / chars.length : right(item); };
// 12-07(2027 9월 화학Ⅰ 17번 「X_mY_4의 분자량 / X_2Y_4Z_2의 분자량」): 작은 수식 글자는 줄 기준선보다 낮으면 아래 첨자, 높으면 위 첨자.
function rowScript(items, base = null, big = 0) {
  let script = '', text = '', previous;
  const normDigits = s => s.replace(/[\uFF10-\uFF19]/gu, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  const flush = () => { if (text) { const t = normDigits(text.trim()); script += /^[0-9.]+$/u.test(t) ? t : `\\text{${text.trim()}}`; } text = ''; };
  for (const item of [...items].sort((a, b) => a.x - b.x)) {
    const gap = previous && item.x - right(previous) > Math.max(1.5, item.height * .2);
    const small = big && item.height < big * .8 && base !== null && Math.abs(item.y - base) > 1;
    if (item.math && small) { flush(); script += `${item.y < base ? '_' : '^'}{${item.value.trim()}}`; }
    else if (item.math) { flush(); script += item.value.trim(); }
    else text += `${gap && text && !/\s$/u.test(text) && !/^\s/u.test(item.value) ? ' ' : ''}${item.value}`;
    previous = item;
  }
  flush();
  return script;
}

export function ruledTextFractions(items, primitives, pageHeight) {
  items = [...items]; // 선 끝에서 조각을 나누므로 받은 배열은 건드리지 않는다
  const used = new Set(), fractions = [];
  for (const rule of primitives.filter(p => p.type === 'line' && p.orient === 'h' && !p.dash && p.width <= 1)) {
    const [left, top, end] = rule.box, width = end - left;
    // 12-07: 한 자리 분수(1/4)의 선은 15pt보다 짧다(2023 9월 생명과학Ⅰ 16번 14.5pt) — 짧은 선도 받는다. 위·아래 줄이 가운데 맞춤이어야 하는 조건은 그대로.
    if (width < 5 || width > 500) continue;
    // Grid borders separate rows, not numerators and denominators.
    if (primitives.some(p => p.type === 'line' && p.orient === 'v'
      && (Math.abs(p.box[0] - left) < 1 || Math.abs(p.box[0] - end) < 1)
      && p.box[1] <= top + 1 && p.box[3] >= top - 1)) continue;
    const y = pageHeight - top;
    // 12-07(2023 6월 생명과학Ⅱ 12번): 분자가 옆 글과 한 조각(「＝2」)이면 선 안에 들지 않아 분수를 못 찾았다. 선 끝에 걸친 조각을 선 끝에서 나눈다(글자 수 비례).
    for (const item of [...items]) {
      if (used.has(item) || item.math || !item.value.trim() || !(item.height > 0) || Math.abs(item.y - y) >= item.height * 1.5) continue;
      const chars = [...item.value];
      if (chars.length < 2) continue;
      const each = item.width / chars.length;
      for (const edge of [left, end]) {
        if (!(item.x < edge - each * .4 && right(item) > edge + each * .4)) continue;
        let k = Math.round((edge - item.x) / each);
        while (k > 0 && k < chars.length && /\s/u.test(chars[k])) k++; // 「, G」: 띄어쓰기는 앞 조각에
        if (k <= 0 || k >= chars.length) continue;
        // 12-08: 한글 낱말 중간을 선 끝으로 자르면 밑줄 아래 일반 본문(「습지의 토양」 → 「습」「지의 토」「양」)이 분모로 잡힌다.
        if (/[가-힣]/u.test(chars[k - 1]) && /[가-힣]/u.test(chars[k])) continue;
        const raw = [...(item.raw ?? item.value)], sameRaw = raw.length === chars.length;
        const head = { ...item, value: chars.slice(0, k).join(''), raw: sameRaw ? raw.slice(0, k).join('') : item.raw, width: each * k };
        const tail = { ...item, x: item.x + each * k, value: chars.slice(k).join(''), raw: sameRaw ? raw.slice(k).join('') : '', width: item.width - each * k };
        items.splice(items.indexOf(item), 1, head, tail);
        break;
      }
    }
    // 띠 높이는 그 자리에서 가장 큰 글자 기준(작은 첨자도 제 줄 띠에 들게).
    const inside = item => !used.has(item) && item.value.trim() && item.x >= left - 2 && inkRight(item) <= end + 2 && item.height > 0;
    const big = Math.max(0, ...items.filter(item => inside(item) && Math.abs(item.y - y) < item.height * 1.5).map(item => item.height));
    const reach = item => Math.max(item.height, big);
    const nearby = items.filter(item => inside(item) && Math.abs(item.y - y) < reach(item) * 1.5);
    const upper = nearby.filter(item => item.y - y >= 1 && item.y - y <= reach(item) * .6);
    const lower = nearby.filter(item => y - item.y >= item.height * .65 && y - item.y <= reach(item) * 1.15);
    // 12-08: 밑줄(U+0332)이 붙은 줄이나 마침표로 끝나는 문장은 밑줄이지 분자가 아니다.
    if (upper.some(item => /\u0332/u.test(item.value)) || lower.some(item => /\u0332/u.test(item.value))) continue;
    // 숫자·영문만인 분수(「확률은 1/4이다」)도 그은 선이 있으면 분수다 — 예전에는 건너뛰어 분자·분모 글자가 문항에서 사라졌다(12-07, 생명과학Ⅰ 16문항).
    const plain = item => item.math || /^[0-9\uFF10-\uFF19A-Za-z.\s+＋\-−\u3260-\u327f]+$/u.test(item.value);
    if (!upper.length || !lower.length || ![...upper, ...lower].some(item => /[가-힣]/u.test(item.value))
      && ![...upper, ...lower].every(plain)) continue;
    if (/[.!?]\s*$/u.test([...upper].sort((a, b) => a.x - b.x).map(item => item.value).join(''))) continue;
    const height = Math.max(...upper.map(item => item.height), ...lower.map(item => item.height));
    const baseline = row => Math.max(...row.filter(item => item.height >= height * .8).map(item => item.y));
    const u = baseline(upper), l = baseline(lower), separation = u - l;
    const centred = row => Math.abs((Math.min(...row.map(item => item.x)) + Math.max(...row.map(inkRight))) / 2
      - (left + end) / 2) <= Math.max(2, width * .08);
    if (!Number.isFinite(separation) || separation < height * 1.05 || separation > height * 1.5
      || !centred(upper) || !centred(lower)
      || upper.some(item => Math.abs(item.y - u) > (item.height < height * .8 ? item.height * .6 : 2))
      || lower.some(item => Math.abs(item.y - l) > (item.height < height * .8 ? item.height * .6 : 2))
      || [...upper, ...lower].some(item => /[{}"\\]/u.test(item.math ? '' : item.value))) continue;
    const parts = [...upper, ...lower];
    parts.forEach(item => used.add(item));
    fractions.push({ ...upper[0], x: left, y: (u + l) / 2, width, height,
      raw: parts.map(item => item.raw).join(''), math: true, recovered: true,
      value: `\\frac{${rowScript(upper, u, height)}}{${rowScript(lower, l, height)}}` });
  }
  return [...items.filter(item => !used.has(item)), ...fractions];
}
