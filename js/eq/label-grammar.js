// 11-29: 라벨 수식 문법 — 한글 수식(a over b, root 3 of x, x sup 2 …)과 LaTeX(\frac, \sqrt[3]{x} …)을 섞어 써도
// formula.js가 그리는 묶음 문법(frac{a}{b}·sqrt[3]{x}·bar{v}·rm{m/s}·x^{2}, 기호는 유니코드 글자)으로 바꾼다.
// 역슬래시는 빼도 된다(frac{a}{b} = \frac{a}{b}). 못 읽은 낱말(sqr→sqrt 같은 것)과 짝 없는 괄호는 issues로 돌려준다.
// over의 분자는 앞쪽 연산 기호(= + − × …)까지, 분모는 뒤 한 덩어리(1 over 2 mv^2 → ½mv², root 3 v over 2 → √3v/2).
import { GREEK as HWP_GREEK } from './hwp-latex.js?v=1.7.0-four-session-integration';

const GREEK = {};
for (const name of HWP_GREEK) {
  const lower = name.toLowerCase();
  const glyph = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ',
    iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ',
    varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω' }[lower];
  if (!glyph) continue;
  GREEK[lower] = glyph;
  // 대문자 이름(Delta·DELTA)이면 대문자 글자. 두 글자 대문자(PI·MU)는 변수 이름일 수 있어 뺀다.
  if (name !== lower) GREEK[name] = glyph.toUpperCase();
  if (lower.length >= 3 && !lower.startsWith('var')) GREEK[lower.toUpperCase()] = glyph.toUpperCase();
}

// 역슬래시 없이 써도 기호가 되는 낱말(짧아서 변수·단위와 헷갈리는 to·pm·le·ne·in은 역슬래시 있을 때만)
const BARE_SYMBOL = {
  times: '×', TIMES: '×', cdot: '·', div: '÷', leq: '≤', geq: '≥', neq: '≠', LEQ: '≤', GEQ: '≥', NEQ: '≠',
  approx: '≈', APPROX: '≈', propto: '∝', equiv: '≡', inf: '∞', INF: '∞', infty: '∞', partial: '∂', nabla: '∇',
  cdots: '⋯', ldots: '…', angle: '∠', perp: '⊥', parallel: '∥', therefore: '∴', because: '∵',
  deg: '°', DEG: '°', degree: '°', rightarrow: '→', leftarrow: '←', rarrow: '→', larrow: '←', leftrightarrow: '↔', lrarrow: '↔',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', RARROW: '⇒', LARROW: '⇐', rightleftharpoons: '⇌', rlarrow: '⇌', hbar: 'ħ',
  roman1: 'Ⅰ', roman2: 'Ⅱ', roman3: 'Ⅲ', roman4: 'Ⅳ',
};
const CMD_SYMBOL = {
  ...BARE_SYMBOL, pm: '±', mp: '∓', to: '→', le: '≤', ge: '≥', ne: '≠', sim: '∼', ast: '∗', circ: '∘', in: '∈',
  lbrace: '{', rbrace: '}', prime: '′', AA: 'Å', dots: '…', mid: '|', gets: '←', implies: '⟹', iff: '⟺',
};
const FUNCS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh', 'tanh', 'arcsin', 'arccos', 'arctan',
  'log', 'ln', 'exp', 'lim', 'max', 'min', 'det']);
const ACCENT = { vec: 'vec', bar: 'bar', overline: 'bar', hat: 'hat', dot: 'dot', ddot: 'ddot' }; // 1.7.3: 모자·점 더함
const UPRIGHT = new Set(['rm', 'RM', 'mathrm', 'text', 'textrm', 'mbox', 'operatorname']);
const DROP = new Set(['left', 'right', 'LEFT', 'RIGHT', 'displaystyle', 'textstyle', 'it', 'IT', 'mathit', 'limits', 'big', 'Big']);
const OPS = [['<=>', '⇌'], ['<->', '↔'], ['+-', '±'], ['-+', '∓'], ['<=', '≤'], ['>=', '≥'], ['!=', '≠'], ['->', '→'], ['<-', '←'], ['=>', '⇒'], ['==', '≡']];
const OP_GLYPHS = new Set(['=', '+', '−', '-', '×', '·', '÷', '±', '∓', '≤', '≥', '≠', '≈', '<', '>', '→', '←', '↔', '⇒', '⇔', '⇌', '≡', '∝', '∼', ',', ':']);
export const SLOT = '▢';

// 고쳐 줄 수 있는 수식 낱말(비슷한 글자를 찾아 「바꾸기」를 권한다). 네 글자 이상만 — 짧은 낱말은 변수와 헷갈린다.
const SUGGEST = ['sqrt', 'frac', 'root', 'over', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'theta', 'lambda', 'omega', 'sigma',
  'times', 'cdot', 'overline', 'mathrm', 'infty', 'approx', 'leq', 'geq', 'neq', 'Delta', 'Omega', 'Sigma', 'Theta', 'Lambda',
  'rightarrow', 'leftarrow', 'rightleftharpoons', 'partial', 'nabla', 'therefore'];

function known(word, backslash) {
  if (GREEK[word] || FUNCS.has(word) || ACCENT[word] || UPRIGHT.has(word) || DROP.has(word)) return true;
  if (/^(frac|dfrac|tfrac|sqrt|SQRT|root|ROOT|over|OVER|of|OF|sup|SUP|sub|SUB|mark)$/.test(word)) return true;
  return backslash ? CMD_SYMBOL[word] != null : BARE_SYMBOL[word] != null;
}
// 한 글자 넣기·빼기·바꾸기·이웃 바꾸기(다메라우) 거리 ≤ 1
function near(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diff = [...a].map((c, i) => c !== b[i] ? i : -1).filter(i => i >= 0);
    return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]);
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
}
export function suggestWord(word) {
  if (!/^[A-Za-z]{3,}$/.test(word)) return null;
  const hit = SUGGEST.find(k => k.length >= 4 && near(word, k)) || SUGGEST.find(k => k.length >= 4 && near(word.toLowerCase(), k.toLowerCase()));
  return hit || null;
}

function tokenize(src) {
  const out = []; let i = 0;
  while (i < src.length) {
    const c = src[i], start = i;
    if (/\s/.test(c)) { while (i < src.length && /\s/.test(src[i])) i++; out.push({ t: 'ws', start, end: i }); continue; }
    if (c === '\\') {
      if (/[A-Za-z]/.test(src[i + 1] || '')) { i++; while (i < src.length && /[A-Za-z]/.test(src[i])) i++; out.push({ t: 'cmd', v: src.slice(start + 1, i), start, end: i }); }
      else { i += 2; out.push({ t: 'esc', v: src[start + 1] || '', start, end: i }); }
      continue;
    }
    if (c === '"') { const j = src.indexOf('"', i + 1); i = j < 0 ? src.length : j + 1; out.push({ t: 'quote', v: src.slice(start + 1, j < 0 ? src.length : j), start, end: i }); continue; }
    const op = OPS.find(([o]) => src.startsWith(o, i));
    if (op) { i += op[0].length; out.push({ t: 'op', v: op[1], start, end: i }); continue; }
    if (/[A-Za-z]/.test(c)) { while (i < src.length && /[A-Za-z]/.test(src[i])) i++; out.push({ t: 'word', v: src.slice(start, i), start, end: i }); continue; }
    if (/[0-9]/.test(c)) { while (i < src.length && /[0-9.]/.test(src[i])) i++; out.push({ t: 'num', v: src.slice(start, i), start, end: i }); continue; }
    if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(c)) { while (i < src.length && /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(src[i])) i++; out.push({ t: 'hangul', v: src.slice(start, i), start, end: i }); continue; }
    const cp = String.fromCodePoint(src.codePointAt(i)); i += cp.length;
    out.push({ t: 'ch', v: cp, start, end: i });
  }
  return out;
}

/**
 * raw → { source, issues }.
 * issues: [{ kind:'word'|'cmd'|'open'|'close', start, end, word, suggest }]
 * opts.marks: true면 문제 낱말을 \mark{k}{…}로 감싼다(미리보기 형광펜). opts.ignore: 건너뛸 issue 열쇠 Set.
 */
export function toFormulaSource(raw, opts = {}) {
  const src = String(raw ?? '');
  const T = tokenize(src);
  const issues = [];
  let p = 0;
  // 짝 맞추기(미리): 짝 없는 { } 위치를 먼저 찾는다
  const unmatched = new Set();
  { const stack = []; T.forEach((t, k) => { if (t.t === 'ch' && t.v === '{') stack.push(k); else if (t.t === 'ch' && t.v === '}') { if (stack.length) stack.pop(); else unmatched.add(k); } }); stack.forEach(k => unmatched.add(k)); }
  const ignore = opts.ignore || new Set();
  const issueKey = (kind, t) => kind === 'word' || kind === 'cmd' ? `${kind}:${t.v}` : `${kind}:${t.start}`;
  function flag(kind, t, extra = {}) {
    const key = issueKey(kind, t);
    if (ignore.has(key)) return null;
    const issue = { kind, start: t.start, end: t.end, word: t.v, key, ...extra };
    issues.push(issue);
    return issues.length - 1;
  }
  const mark = (k, body) => k == null || !opts.marks ? body : `\\mark{${k}}{${body}}`;

  const peekSkip = () => { let q = p; while (T[q] && T[q].t === 'ws') q++; return T[q]; };
  const skipWs = () => { let had = false; while (T[p] && T[p].t === 'ws') { p++; had = true; } return had; };
  const isClose = (t) => t && t.t === 'ch' && t.v === '}' && !unmatched.has(T.indexOf(t));
  const strip = (x) => /^\{[\s\S]*\}$/.test(x) && balanced(x.slice(1, -1)) ? x.slice(1, -1) : x;
  const wrap = (x) => '{' + strip(x) + '}';

  // 묶음 하나: { … } 또는 낱말·숫자·글자 하나(+첨자)
  function arg(withScripts = true) {
    skipWs();
    const a = atom();
    if (!a) return '';
    return withScripts ? scripts(a).s : a.s;
  }
  // 루트·벡터 뒤 띄어쓰기 없는 한 덩어리(sqrt 2gh = √(2gh), 한글 수식처럼). 묶음·기호면 하나만.
  function bundle() {
    skipWs();
    const first = T[p];
    const plain = (t) => t && (t.t === 'num' || (t.t === 'word' && !/^(of|OF|over|OVER|sup|SUP|sub|SUB)$/.test(t.v) && !FUNCS.has(t.v)));
    if (!plain(first) || !plain(T[p + 1])) return arg(false);
    let out = '';
    while (plain(T[p])) { const a = atom(); if (!a) break; out = join([out, scripts(a).s]); }
    return out;
  }
  function group() {
    // T[p]는 짝 있는 '{'
    p++;
    const inner = seq(true);
    if (isClose(T[p])) p++;
    return { s: '{' + inner + '}', kind: 'group' };
  }
  function bracket() {
    // sqrt[ n ] — ']'까지
    p++;
    const save = [];
    while (T[p] && !(T[p].t === 'ch' && T[p].v === ']')) save.push(T[p++]);
    if (T[p]) p++;
    return toFormulaSource(save.map(t => src.slice(t.start, t.end)).join(''), { ...opts, marks: false }).source;
  }
  function atom() {
    const t = T[p];
    if (!t) return null;
    if (t.t === 'ch' && t.v === '{') {
      if (unmatched.has(p)) { p++; return { s: mark(flag('open', t), '\\lbrace{}'), kind: 'text' }; }
      return group();
    }
    if (t.t === 'ch' && t.v === '}') { p++; return { s: mark(flag('close', t), '\\rbrace{}'), kind: 'text' }; }
    if (t.t === 'num') { p++; return { s: t.v, kind: 'text', single: false }; }
    if (t.t === 'hangul') { p++; return { s: t.v, kind: 'text' }; }
    if (t.t === 'quote') { p++; return { s: '\\rm{' + t.v + '}', kind: 'struct' }; }
    if (t.t === 'op') { p++; return { s: t.v, kind: 'op' }; }
    if (t.t === 'esc') {
      p++;
      if (t.v === '{') return { s: '\\lbrace{}', kind: 'text' };
      if (t.v === '}') return { s: '\\rbrace{}', kind: 'text' };
      if (t.v === ',' || t.v === ';' || t.v === ':' || t.v === ' ' || t.v === '!') return { s: ' ', kind: 'space' };
      if (t.v === '\\') return { s: '', kind: 'space' };
      return { s: t.v, kind: 'text' };
    }
    if (t.t === 'ch') {
      p++;
      if (t.v === '~' || t.v === '`') return { s: ' ', kind: 'space' };
      if (t.v === '-') return { s: '−', kind: 'op' };
      if (t.v === SLOT) return { s: SLOT, kind: 'text' };
      return { s: t.v, kind: OP_GLYPHS.has(t.v) ? 'op' : 'text' };
    }
    if (t.t === 'word' || t.t === 'cmd') return word(t);
    p++;
    return null;
  }
  function word(t) {
    const w = t.v, cmd = t.t === 'cmd';
    p++;
    if (/^(frac|dfrac|tfrac)$/.test(w)) {
      skipWs();
      const a = T[p] && T[p].t === 'ch' && T[p].v === '{' && !unmatched.has(p) ? group().s : arg(false);
      skipWs();
      const b = T[p] && T[p].t === 'ch' && T[p].v === '{' && !unmatched.has(p) ? group().s : arg(false);
      return { s: '\\frac' + wrap(a) + wrap(b), kind: 'struct' };
    }
    if (w === 'sqrt' || w === 'SQRT') {
      skipWs();
      if (T[p] && T[p].t === 'ch' && T[p].v === '[') { const n = bracket(); return { s: '\\sqrt[' + n + ']' + wrap(arg(false)), kind: 'struct' }; }
      return { s: '\\sqrt' + wrap(bundle()), kind: 'struct' };
    }
    if (w === 'root' || w === 'ROOT') {
      // 한글 수식 root n of x(n제곱근). of가 없으면 루트 하나(root 3 = √3, LaTeX처럼 root{3}).
      skipWs();
      if (T[p] && T[p].t === 'ch' && T[p].v === '[') { const n = bracket(); return { s: '\\sqrt[' + n + ']' + wrap(arg(false)), kind: 'struct' }; }
      const n = bundle();
      const nx = peekSkip();
      if (nx && nx.t === 'word' && /^(of|OF)$/.test(nx.v)) {
        skipWs(); p++;
        const body = wrap(bundle());
        return { s: strip(n) === '2' ? '\\sqrt' + body : '\\sqrt[' + strip(n) + ']' + body, kind: 'struct' }; // root 2 of x = √x
      }
      return { s: '\\sqrt' + wrap(n), kind: 'struct' };
    }
    if (ACCENT[w]) return { s: '\\' + ACCENT[w] + wrap(bundle()), kind: 'struct' };
    if (UPRIGHT.has(w)) {
      skipWs();
      if (T[p] && T[p].t === 'ch' && T[p].v === '{' && !unmatched.has(p)) return { s: '\\rm' + group().s, kind: 'struct' };
      // rm m/s — 띄어쓰기 전까지 붙은 글자를 바로 선 글씨로
      let body = '';
      while (T[p] && T[p].t !== 'ws' && !(T[p].t === 'ch' && /[{}]/.test(T[p].v))) { body += src.slice(T[p].start, T[p].end); p++; }
      return { s: '\\rm{' + body + '}', kind: 'struct' };
    }
    if (w === 'mark' && cmd) return { s: '', kind: 'space' };
    // roman1~4 → Ⅰ~Ⅳ(예전 글 상자 말)
    if (w === 'roman' && T[p] && T[p].t === 'num' && T[p].start === t.end && /^[1-4]$/.test(T[p].v)) { p++; return { s: 'ⅠⅡⅢⅣ'[Number(T[p - 1].v) - 1], kind: 'text' }; }
    if (DROP.has(w)) return { s: '', kind: 'space' };
    // \\quad·\\qquad 간격과 formula.js가 아는 함수 이름(\\coth \\gcd …)은 그대로 넘긴다
    if (cmd && (w === 'quad' || w === 'qquad')) { skipWs(); return { s: '\\' + w, kind: 'space' }; }
    if (cmd && /^(coth|lg|sup|inf|dim|ker|gcd|arg|mod|deg)$/.test(w)) return { s: '\\' + w, kind: 'func' };
    if (FUNCS.has(w)) return { s: '\\' + w, kind: 'func' };
    if (GREEK[w]) return { s: GREEK[w], kind: 'text', single: true };
    const sym = cmd ? CMD_SYMBOL[w] : BARE_SYMBOL[w];
    if (sym != null) {
      if ((sym === '{' || sym === '}') && T[p]?.v === '{' && T[p + 1]?.v === '}') p += 2; // \\lbrace{} 다시 읽기
      if (sym === '{' || sym === '}') return { s: sym === '{' ? '\\lbrace{}' : '\\rbrace{}', kind: 'text' };
      if (sym === '°') return { s: sym, kind: 'struct' };
      return { s: sym, kind: OP_GLYPHS.has(sym) ? 'op' : 'text' };
    }
    if (/^(of|OF|over|OVER|sup|SUP|sub|SUB)$/.test(w)) return { s: w, kind: 'text' }; // 놓인 자리가 이상하면 글자 그대로
    // 모르는 낱말 — 비슷한 수식 낱말이 있으면 알린다. 미리보기에서도 빼지 않고 그대로 그린다.
    const suggest = cmd ? (suggestWord(w) || null) : suggestWord(w);
    if (cmd || suggest) {
      const k = flag(cmd ? 'cmd' : 'word', t, { suggest });
      return { s: mark(k, w), kind: 'text', single: w.length === 1 };
    }
    return { s: w, kind: 'text', single: w.length === 1 };
  }
  function scriptArg() {
    skipWs();
    const t = T[p];
    if (t && t.t === 'ch' && t.v === '-' && T[p + 1] && T[p + 1].t === 'num') { p += 2; return '−' + T[p - 1].v; }
    const a = atom();
    return a ? a.s : '';
  }
  function scripts(base) {
    let s = base.s, scripted = false;
    for (;;) {
      const save = p;
      skipWs();
      const t = T[p];
      let kind = null;
      if (t && t.t === 'ch' && (t.v === '^' || t.v === '_')) kind = t.v;
      else if (t && t.t === 'word' && /^(sup|SUP)$/.test(t.v)) kind = '^';
      else if (t && t.t === 'word' && /^(sub|SUB)$/.test(t.v)) kind = '_';
      if (!kind) { p = save; break; }
      p++;
      const a = scriptArg();
      // 30^\circ · 30^{\circ} → 30°
      if (kind === '^' && /^\{?(∘|°)\}?$/.test(a)) { s += '°'; continue; }
      s += kind + scriptWrap(a);
      scripted = true;
    }
    return { ...base, s, kind: scripted && base.kind === 'text' ? 'text' : base.kind };
  }
  // 한 줄(또는 묶음 안). over는 앞 연산 기호까지를 분자로.
  function seq(inGroup) {
    const items = [];
    let pendingWs = false;
    while (p < T.length) {
      const t = T[p];
      if (t.t === 'ws') { p++; pendingWs = true; continue; }
      if (inGroup && isClose(t)) break;
      if (t.t === 'word' && /^(over|OVER)$/.test(t.v)) {
        p++;
        let k = items.length;
        while (k > 0 && items[k - 1].kind !== 'op') k--;
        const num = items.splice(k).map(x => x.s).join('');
        const den = arg(true);
        items.push({ s: '\\frac' + wrap(num) + wrap(den), kind: 'struct' });
        pendingWs = false;
        continue;
      }
      const before = p;
      const a = atom();
      if (p === before) p++;
      if (!a) continue;
      const item = scripts(a);
      const prev = items[items.length - 1];
      // 띄어쓰기는 낱말·숫자 사이에서만 남긴다(0.5 m). 글자 하나끼리(m v)·구조 옆은 붙인다(한글 수식처럼).
      if (pendingWs && prev && prev.kind === 'text' && item.kind === 'text' && !(prev.single && item.single)) items.push({ s: ' ', kind: 'space' });
      items.push(item);
      pendingWs = false;
    }
    return join(items.map(x => x.s));
  }
  const source = seq(false);
  return { source, issues };
}

// 명령 뒤에 글자가 바로 오면 한 칸(\\sin x) — 붙으면 \\sinx 한 낱말이 된다.
function join(parts) {
  let s = '';
  for (const x of parts) { if (!x) continue; if (/\\[A-Za-z]+$/.test(s) && /^[A-Za-z]/.test(x)) s += ' '; s += x; }
  return s;
}
// 첨자: 숫자는 {2}로 묶고(예전과 같게), 낱말 하나는 그대로(m_C), 그 밖은 묶는다.
function scriptWrap(a) {
  if (/^[A-Za-z]+$/.test(a)) return a;
  if (/^−?[0-9.]+$/.test(a)) return '{' + a + '}';
  return /^\{[\s\S]*\}$/.test(a) && balanced(a.slice(1, -1)) ? a : '{' + a + '}';
}
function balanced(s) { let d = 0; for (const c of s) { if (c === '{') d++; else if (c === '}') { d--; if (d < 0) return false; } } return d === 0; }

// 수식으로 읽을 글인지 — 역슬래시 명령, 첨자, 묶음, 수식 낱말, 기호 글자(+- -> <= …)가 있으면.
const FORMULA_WORD = /(^|[^A-Za-z])(frac|dfrac|sqrt|SQRT|root|ROOT|over|OVER|sup|SUP|sub|SUB|vec|bar|overline|rm|mathrm|deg|DEG|times|cdot|leq|geq|neq|LEQ|GEQ|NEQ|infty|approx|rightleftharpoons|alpha|beta|gamma|delta|epsilon|theta|lambda|omega|sigma|phi|rho|tau|Delta|Omega|Sigma|Theta|Lambda|Phi|DELTA|OMEGA|THETA|LAMBDA)(?![A-Za-z])/;
export function isFormulaInput(raw) {
  const s = String(raw ?? '');
  if (!s.trim() || /\n/.test(s)) return false;
  return /\\[A-Za-z]/.test(s) || /[_^{}]/.test(s) || FORMULA_WORD.test(s) || /<=>|\+-|->|<-|<=|>=|!=/.test(s) || s.includes(SLOT);
}

// 이미 묶음 문법인지(다시 바꿀 필요 없는지). formula.js가 그리기 전에 한글 수식 낱말이 있으면 바꾼다.
const HWP_ONLY = /(^|[^A-Za-z\\])(over|OVER|sup|SUP|sub|SUB|root|ROOT|of|deg|DEG|RM|LEFT|RIGHT|rightleftharpoons|circ|overline|mathrm|text|dfrac|tfrac)(?![A-Za-z])|(^|[^A-Za-z\\])(rm|bar|vec|hat|dot|ddot)\s+\S|sqrt\s+[^\s{[]|<=>|<=|>=|!=|\+-|->|<-|"/;
export function needsGrammar(source) { return HWP_ONLY.test(String(source ?? '')); }
