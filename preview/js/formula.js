/* ===== FORMULA (brace-syntax math rendering) =====
 *
 * A `formula` object is one atomic drawing object whose `source` is a small,
 * LaTeX-like, BRACE-based string (parentheses are LITERAL text — physics
 * formulas use them constantly, so commands never consume `()`):
 *
 *   frac{T_0}{4}      vertical fraction
 *   vec{F}            arrow over a symbol
 *   sqrt{2}           square root with a radical + vinculum
 *   T_0   v^2         subscript / superscript (attach to the preceding atom)
 *   lambda  pi  ...   Greek by NAME → glyph (also: paste a glyph directly)
 *
 * Examples: `F = ma`, `v^2 = v_0^2 + 2a(x - x_0)`, `T = 2pi sqrt{frac{l}{g}}`.
 *
 * DESIGN GUARANTEE — EXPORT CONSISTENCY: layout uses canvas measureText (sync,
 * no live DOM) and emits ONLY static SVG (<text>/<line>/<path>) with absolute
 * coordinates. So the SAME renderObject() output is what the editor shows AND
 * what SVG/PNG export serializes — pixel-identical, no getBBox dependency.
 *
 * Nesting IS supported (frac inside sqrt, etc.) via plain recursion; a depth cap
 * keeps a pathological string from running away. Parsing is wrapped so a bad
 * source degrades to literal text rather than blanking the canvas.
 */

import { markGlyph, uprightUnits } from "./mark-typography.js?v=1.7.0-four-session-integration";

import {
  DEFAULT_TEXT_FONT,
  DEFAULT_TEXT_SIZE_MM,
  resolveTextFontStyle,
  resolveTextLetterSpacing,
  isEquationFontFamily,
} from "./state.js?v=1.7.0-four-session-integration";
import { needsGrammar, toFormulaSource, SLOT } from "./eq/label-grammar.js?v=1.7.0-four-session-integration";

// 11-29: 못 읽은 낱말 형광펜 색(물 빠진 색). 입력칸·미리보기·알림 줄이 같은 순서로 쓴다.
export const MARK_COLORS = ["#ecd68f", "#e9b7cb", "#b9d4a6", "#b3c8e3", "#d0c0e6"];
// 11-29: 한글 수식 낱말(over·root·sup·deg…)이 섞인 원문은 그리기 전에 묶음 문법으로 바꾼다.
function prepSource(source) { const s = String(source ?? ""); return needsGrammar(s) ? toFormulaSource(s).source : s; }

const SVG_NS = "http://www.w3.org/2000/svg";
// Glyph + rule ink. Mirrors renderText(), which always paints #0d1117 (text has
// no stroke-color control); formulas follow the same single ink convention.
const INK = "#0d1117";
const MAX_DEPTH = 8; // recursion guard for nested frac/sqrt/vec
const SCRIPT_ROLES = new Set(["text", "name", "quantity", "chemical", "unit", "number", "symbol"]);

/* ----- Greek names → glyphs (whole-word match only; unknown words pass through) ----- */
const GREEK = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ",
  lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", omicron: "ο", pi: "π", rho: "ρ",
  sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ",
  psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
};

/* ===== PARSER (recursive descent over the brace grammar) ===== */
// AST node shapes:
//   { type:"row", items:[...] }
//   { type:"text", value:"…" }
//   { type:"frac", num:<node>, den:<node> }
//   { type:"vec",  body:<node> }
//   { type:"sqrt", body:<node> }
//   { type:"script", base:<node>, sub:<node|null>, sup:<node|null> }
// 표준 수식 함수명(LaTeX \sin 등) — 백슬래시로 입력하면 정자(로만)로 렌더, 변수와 구분.
const FUNCTION_NAMES = new Set([
  "sin", "cos", "tan", "sec", "csc", "cot",
  "sinh", "cosh", "tanh", "coth",
  "arcsin", "arccos", "arctan",
  "log", "ln", "lg", "exp", "lim", "max", "min", "sup", "inf",
  "det", "dim", "ker", "deg", "gcd", "arg", "mod",
]);

const BARE_FUNCTIONS = new Set(["sin", "cos", "tan", "log", "ln", "lim"]);
// 기호 명령(LaTeX \pm 등) — 백슬래시로 입력하면 해당 글리프로. 팔레트 버튼도 이걸 넣는다.
const SYMBOLS = {
  pm: "±", mp: "∓", times: "×", cdot: "·", div: "÷", ast: "∗",
  to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔",
  Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔",
  leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠",
  approx: "≈", equiv: "≡", propto: "∝", sim: "∼",
  infty: "∞", partial: "∂", nabla: "∇", cdots: "⋯", ldots: "…",
  angle: "∠", perp: "⊥", parallel: "∥", circ: "∘", pm2: "±",
  // 11-29: 가역 반응·각도·짝 없는 괄호 글자
  rightleftharpoons: "⇌", degree: "°", therefore: "∴", because: "∵", hbar: "ħ", prime: "′", lbrace: "{", rbrace: "}",
};

// 11-14: 수식 간격은 친 띄어쓰기가 아니라 수식 규칙으로 — 함수 이름(sin…) 뒤는 붙여 씀(1.7.3),
// 이항 기호(+ − × = ± · → < > ≤ ≥ ÷) 둘레는 같은 너비(0.22em, 등호·화살표 0.28em). 기호 옆 띄어쓰기는 지운다.
// 맨 앞이나 여는 괄호·다른 기호 바로 뒤의 + −는 부호라 띄우지 않는다. 그 밖의 띄어쓰기(0.5 m 같은 단위 앞)는 그대로.
const BIN_OPS = new Set(["+", "−", "-", "×", "±", "∓", "·", "÷"]);
const REL_OPS = new Set(["=", "≠", "≈", "<", ">", "≤", "≥", "→", "←", "⇒", "∝", "⇌", "⇔", "↔", "≡"]);
function tidySpacing(items) {
  const isSpace = n => n && n.type === "text" && /^\s+$/.test(n.value);
  const opOf = n => n && n.type === "text" && (BIN_OPS.has(n.value) || REL_OPS.has(n.value)) ? n.value : null;
  const out = [];
  for (let k = 0; k < items.length; k++) {
    const n = items[k];
    if (isSpace(n)) {
      const prev = out[out.length - 1], next = items.slice(k + 1).find(x => !isSpace(x));
      if (opOf(next) || next?.cmd || (prev && (prev.type === "func" || prev.opSpaced || prev.cmd))) continue; // 1.7.3: \Delta t·theta t 처럼 명령 뒤 띄어쓰기는 낱말 구분일 뿐(「Δ t」로 벌어지던 것)
      if (prev && isSpace(prev)) continue;
      out.push(n); continue;
    }
    const op = opOf(n);
    if (op) {
      const prev = [...out].reverse().find(x => !isSpace(x));
      while (out.length && isSpace(out[out.length - 1])) out.pop();
      const last = !items.slice(k + 1).some(x => !isSpace(x));
      // 1.7.3: 묶음의 맨 끝 + − 는 이온 전하(SO₄²⁻의 「2−」) — 빼기처럼 띄우지 않는다.
      const unary = BIN_OPS.has(op) && (op === "+" || op === "−" || op === "-") && (last || !prev || opOf(prev) || prev.opSpaced || (prev.type === "text" && /^[([{,]$/.test(prev.value)));
      const node = op === "-" ? { ...n, value: "−" } : n;
      if (unary) { out.push(node); continue; }
      const em = REL_OPS.has(op) ? 0.28 : 0.22;
      // 기울임 보정: 기울어진 문자(θ·t·v…)는 끝이 오른쪽으로 삐져나와 뒤 기호에 붙어 보인다 — 그만큼 왼쪽을 더 띄운다.
      const tail = prev && (prev.type === "text" ? prev.value : prev.type === "script" && prev.base?.type === "text" && !prev.sub && !prev.sup ? prev.base.value : "");
      const lean = typeof tail === "string" && /[A-Za-zα-ω]$/.test(tail) ? Math.max(0.09, italicCorrection(tail.slice(-1))) : prev?.type === "script" ? 0.06 : 0;
      out.push({ type: "space", em: em + lean }, node, { type: "space", em, opSpaced: true });
      continue;
    }
    if (n.type === "func") { out.push(n); continue; } // 1.7.3(11-29 사용자): sin·cos 뒤는 붙여 쓴다(sinθ) — 전에는 0.12em 띄워 「sin θ」로 보였다
    out.push(n);
  }
  while (out.length && isSpace(out[out.length - 1])) out.pop();
  return out;
}

function parseFormula(src) {
  const s = String(src == null ? "" : src);
  let i = 0;
  const groupRanges = new WeakMap();

  const isLetter = (c) => c >= "a" && c <= "z" || c >= "A" && c <= "Z";
  const isDigit = (c) => c >= "0" && c <= "9";

  function readWord() { let j = i; while (j < s.length && isLetter(s[j])) j++; const w = s.slice(i, j); i = j; return w; }
  function readNumber() { let j = i; while (j < s.length && (isDigit(s[j]) || s[j] === ".")) j++; const w = s.slice(i, j); i = j; return w; }
  function skipSpaces() { while (i < s.length && s[i] === " ") i++; }

  function parseGroup(depth) {
    // Caller guarantees s[i] === "{".
    i++; // consume "{"
    const start = i;
    const node = parseSeq(depth + 1, true);
    const end = i;
    const closed = s[i] === "}";
    if (closed) i++; // consume matching "}" (tolerate a missing one)
    groupRanges.set(node, closed && end > start ? { start, end } : null);
    return node;
  }

  function parseSeq(depth, inGroup) {
    const items = [];
    let guard = 0;
    while (i < s.length) {
      if (inGroup && s[i] === "}") break;
      const before = i;
      const atom = parseAtomWithScripts(depth);
      if (atom) items.push(atom);
      if (i === before) i++;          // never stall
      if (++guard > 100000) break;    // hard safety
    }
    return { type: "row", items: tidySpacing(items) };
  }

  function parseScriptUnit(depth) {
    if (s[i] === "{") {
      const node = parseGroup(depth);
      return { node, range: groupRanges.get(node) };
    }
    const start = i;
    const c = s[i];
    if (c === undefined) return { node: { type: "row", items: [] }, range: null };
    let node;
    if (isLetter(c)) { const w = readWord(); node = { type: "text", value: GREEK[w] || w }; }
    else if (isDigit(c)) node = { type: "text", value: readNumber() };
    else { i++; node = { type: "text", value: c }; }
    // A malformed delimiter or half of a surrogate pair may still render via
    // the tolerant legacy parser; it must never receive an inferred style.
    const valid = c !== "}" && c !== "_" && c !== "^" && !/[\uD800-\uDFFF]/.test(c);
    return { node, range: valid ? { start, end: i } : null };
  }

  function parseAtom(depth) {
    const c = s[i];
    if (c === undefined) return null;
    if (c === "{") return parseGroup(depth);
    if (c === "\\") { i++; return commandAtom(readWord(), depth, true); }  // 백슬래시 명령(\sin \theta \frac)
    if (isLetter(c)) return commandAtom(readWord(), depth, false);         // bare word(하위호환: theta·frac 등)
    if (isDigit(c)) return { type: "text", value: readNumber() };
    // 11-14: 𝜃 같은 BMP 밖 글자(두 칸)와 뒤따르는 결합 문자(위 점·화살 등)는 한 글자로 — 반으로 쪼개져 깨지던 것.
    const cp = s.codePointAt(i);
    let glyph = String.fromCodePoint(cp); i += glyph.length;
    while (i < s.length && /[\u0300-\u036f\u20d0-\u20ff\ufe0e\ufe0f]/.test(s[i])) glyph += s[i++];
    return { type: "text", value: glyph }; // space, operators, parens, unicode glyph
  }

  // 명령/단어 하나를 원자로 변환. isCommand = 백슬래시로 시작했는지.
  function commandAtom(w, depth, isCommand) {
    // 11-29: n제곱근 sqrt[3]{x}(전에는 글자로 나왔다)
    if (depth < MAX_DEPTH && w === "sqrt" && s[i] === "[") {
      const close = s.indexOf("]", i);
      if (close > i && s[close + 1] === "{") {
        const index = parseFormula(s.slice(i + 1, close)); i = close + 1;
        return { type: "sqrt", index, body: parseGroup(depth) };
      }
    }
    // 11-29: 평균 막대(bar·overline)·바로 선 글씨(rm)·형광펜(\mark{k}{…}, 미리보기 전용)
    if (depth < MAX_DEPTH && s[i] === "{" && (w === "bar" || w === "overline")) return { type: "bar", body: parseGroup(depth) };
    // 1.7.3: 모자(단위 벡터 x̂)·점(시간 미분 ẋ, ẍ)
    if (depth < MAX_DEPTH && s[i] === "{" && (w === "hat" || w === "dot" || w === "ddot")) return { type: "accent", kind: w, body: parseGroup(depth) };
    if (depth < MAX_DEPTH && s[i] === "{" && (w === "rm" || w === "mathrm" || (isCommand && (w === "text" || w === "textrm")))) return { type: "rm", body: parseGroup(depth) };
    if (isCommand && w === "mark" && s[i] === "{") {
      const k = parseGroup(depth); const body = s[i] === "{" ? parseGroup(depth) : { type: "row", items: [] };
      return { type: "mark", k: Number(k.items?.[0]?.value) || 0, body };
    }
    // 구조 명령(분수·벡터·루트) — bare·백슬래시 모두 허용(하위호환)
    if (depth < MAX_DEPTH && s[i] === "{" && (w === "frac" || w === "vec" || w === "sqrt")) {
      if (w === "frac") {
        const num = parseGroup(depth);
        skipSpaces();
        const den = s[i] === "{" ? parseGroup(depth) : { type: "row", items: [] };
        return { type: "frac", num, den };
      }
      if (w === "vec") return { type: "vec", body: parseGroup(depth) };
      return { type: "sqrt", body: parseGroup(depth) };
    }
    // 함수명·기호는 백슬래시로 입력했을 때만 특수 처리 — bare "sin"은 이탤릭 리터럴
    if (isCommand) {
      if (w === "quad" || w === "qquad") {
        skipSpaces(); // 명령 뒤 공백은 구분자이며 별도 글자 간격으로 더하지 않는다.
        return { type: "space", em: w === "qquad" ? 2 : 1 };
      }
      if (FUNCTION_NAMES.has(w)) return { type: "func", value: w };        // \sin \cos… → 정자(로만)
      if (SYMBOLS[w] != null) return { type: "text", value: SYMBOLS[w], cmd: true };   // \pm \times \to …
    }
    // 그리스문자 치환(bare·백슬래시 모두) 또는 리터럴 텍스트
    // 1.7.3: 한글 수식처럼 백슬래시 없이 친 sin·cos·tan·log·ln·lim도 함수 이름(정자, 뒤 붙여 씀)으로.
    if (BARE_FUNCTIONS.has(w)) return { type: "func", value: w };
    return GREEK[w] ? { type: "text", value: GREEK[w], cmd: true } : { type: "text", value: w };
  }

  function parseAtomWithScripts(depth) {
    const base = parseAtom(depth);
    if (!base) return null;
    let sub = null, sup = null;
    let subRange = null, supRange = null;
    while (s[i] === "_" || s[i] === "^") {
      const kind = s[i]; i++;
      const unit = parseScriptUnit(depth);
      if (kind === "_") {
        if (!sub) { sub = unit.node; subRange = unit.range; }
      } else if (!sup) { sup = unit.node; supRange = unit.range; }
    }
    return (sub || sup) ? { type: "script", base, sub, sup, subRange, supRange } : base;
  }

  return parseSeq(0, false);
}

// Ranges refer to canonical UTF-16 source, excluding the marker and enclosing
// braces. Matching a parsed node prevents offsets in stale/edited metadata from
// applying a style to an unrelated glyph or only part of a script.
function visitScripts(node, visit) {
  if (!node) return;
  if (node.type === "script") {
    visit(node);
    visitScripts(node.base, visit);
    visitScripts(node.sub, visit);
    visitScripts(node.sup, visit);
  } else if (node.type === "row") node.items.forEach(child => visitScripts(child, visit));
  else if (node.type === "frac") { visitScripts(node.num, visit); visitScripts(node.den, visit); }
  else if (["vec", "sqrt", "bar", "accent", "rm", "mark"].includes(node.type)) visitScripts(node.body, visit);
}

function scriptSpans(tree) {
  const spans = [];
  visitScripts(tree, node => {
    for (const kind of ["sub", "sup"]) {
      if (node[`${kind}Range`]) spans.push({ ...node[`${kind}Range`], kind });
    }
  });
  return spans.sort((a, b) => a.start - b.start || a.end - b.end);
}

export function getFormulaScriptSpans(source) {
  const value = String(source == null ? "" : source);
  return scriptSpans(parseFormula(value)).map(span => ({ ...span, text: value.slice(span.start, span.end) }));
}

function validScriptStyles(tree, styles) {
  if (!Array.isArray(styles) || styles.length > 64) return [];
  const spans = scriptSpans(tree);
  const selections = new Map();
  for (const style of styles) {
    if (!style || !Number.isInteger(style.start) || !Number.isInteger(style.end) ||
      !SCRIPT_ROLES.has(style.role) || !spans.some(span => span.start === style.start && span.end === style.end && span.kind === style.kind)) continue;
    const key = `${style.kind}:${style.start}:${style.end}`;
    const previous = selections.get(key);
    // Reject conflicting duplicates instead of relying on their order.
    selections.set(key, previous === null || (previous && previous.role !== style.role)
      ? null : { start: style.start, end: style.end, kind: style.kind, role: style.role });
  }
  return [...selections.values()].filter(Boolean).sort((a, b) => a.start - b.start || a.end - b.end);
}

export function normalizeFormulaScriptStyles(source, styles) {
  return validScriptStyles(parseFormula(source), styles);
}

function styledFormulaTree(source, styles) {
  const tree = parseFormula(source);
  const selected = validScriptStyles(tree, styles);
  if (selected.length) visitScripts(tree, node => {
    for (const kind of ["sub", "sup"]) {
      const range = node[`${kind}Range`];
      const match = range && selected.find(style => style.kind === kind && style.start === range.start && style.end === range.end);
      if (match) node[`${kind}Role`] = match.role;
    }
  });
  return tree;
}

/* ===== MEASUREMENT (offline canvas; linear in font-size so px ≡ world-mm units) ===== */
let _measureCanvas = null;
function _ctx() {
  if (!_measureCanvas) _measureCanvas = document.createElement("canvas");
  return _measureCanvas.getContext("2d");
}
// 수식 글꼴 이탤릭에서 기울이는 것은 문자(영문·그리스 소문자)뿐 — 숫자·+·−·×·=·괄호·한글 등은 정자(upright)로(11-14 사용자:
// 「플러스나 곱하기는 기울임이 들어가면 안 된다」). draw/advance가 동일 분할을 써야 첨자·본문 폭이 어긋나지 않는다(정렬 보증).
// [{text, style}] 반환: 문자 런=italic, 나머지=normal. 분리 불필요 시 null.
const ITALIC_CHAR = /[A-Za-zα-ωϑϕϵ\u{1D400}-\u{1D7FF}]/u;
function numberStyleRuns(str, font) {
  if (!(font.style === "italic" && isEquationFontFamily(font.family))) return null;
  const chars = Array.from(str);
  if (chars.every(ch => ITALIC_CHAR.test(ch))) return null;
  const runs = [];
  for (const ch of chars) {
    const style = ITALIC_CHAR.test(ch) ? "italic" : "normal";
    if (runs.length && runs[runs.length - 1].style === style) runs[runs.length - 1].text += ch;
    else runs.push({ text: ch, style });
  }
  return runs;
}

function advance(str, F, font) {
  if (!str) return 0;
  const c = _ctx();
  const runs = numberStyleRuns(str, font);
  if (runs) {
    let w = 0;
    for (const r of runs) {
      c.font = `${r.style} ${font.weight || "normal"} ${F}px ${font.family}`;
      w += c.measureText(r.text).width;
    }
    return w;
  }
  c.font = `${font.style || "normal"} ${font.weight || "normal"} ${F}px ${font.family}`;
  return c.measureText(str).width;
}

/* ===== LAYOUT (box model; each node → {w, ascent, descent, draw(g, x, baseY)}) =====
 * ascent  = height above the baseline; descent = depth below it.
 * draw()  = append static SVG to <g>, left edge at x, baseline at baseY. */
const ASC = 0.74;   // text cap/ascender as a fraction of font-size
const DESC = 0.24;  // text descender as a fraction of font-size

function el(tag) { return document.createElementNS(SVG_NS, tag); }

function layoutText(value, F, font) {
  if (font.markFont === "hwp" && value) {
    const glyphs = Array.from(value, char => ({ char, mapped: markGlyph(char, font) }));
    if (!glyphs.some(g => g.mapped)) return layoutText(value, F, { ...font, markFont: undefined });
    const parts = glyphs.map(({ char, mapped }) => {
      if (!mapped) return layoutText(char, F, { ...font, markFont: undefined });
      const c = _ctx();
      c.font = `${mapped.style} ${font.weight || "normal"} ${F}px "${mapped.family}"`;
      return { w: c.measureText(mapped.text).width, ascent: F * ASC, descent: F * DESC,
        draw(g, x, y) {
          const t = el("text");
          for (const [k, v] of Object.entries({ x, y, "font-size": F,
            "font-family": mapped.family, "font-style": mapped.style,
            "font-weight": font.weight || "normal", fill: INK, "text-anchor": "start" })) t.setAttribute(k, v);
          t.setAttribute("aria-label", char);
          t.setAttribute("data-mark-style", mapped.logicalStyle);
          t.textContent = mapped.text;
          g.appendChild(t);
        } };
    });
    return { w: parts.reduce((sum, p) => sum + p.w, 0), ascent: F * ASC, descent: F * DESC,
      draw(g, x, y) { for (const p of parts) { p.draw(g, x, y); x += p.w; } } };
  }
  return {
    w: advance(value, F, font),
    ascent: F * ASC,
    descent: F * DESC,
    draw(g, x, baseY) {
      if (!value) return;
      const t = el("text");
      t.setAttribute("x", x);
      t.setAttribute("y", baseY);
      t.setAttribute("font-size", F);
      t.setAttribute("font-family", font.family);
      if (font.weight && font.weight !== "normal") t.setAttribute("font-weight", font.weight);
      t.setAttribute("font-style", font.forceUpright ? "normal" : resolveTextFontStyle({ fontFamily: font.family, fontStyle: font.style }));
      const letterSpacing = resolveTextLetterSpacing({ fontFamily: font.family });
      if (letterSpacing) t.setAttribute("letter-spacing", letterSpacing);
      t.setAttribute("fill", INK);
      t.setAttribute("text-anchor", "start");
      const runs = numberStyleRuns(value, font);
      if (runs) {
        for (const r of runs) {
          if (r.style === "normal") {
            const ts = el("tspan");
            ts.setAttribute("font-style", "normal");
            ts.textContent = r.text;
            t.appendChild(ts);
          } else {
            t.appendChild(document.createTextNode(r.text));
          }
        }
      } else {
        t.textContent = value;
      }
      g.appendChild(t);
    },
  };
}

// 함수명(sin·cos…)은 정자(로만)로 렌더 — 수식 글꼴이 이탤릭이어도 정체 유지(LaTeX \operatorname).
function layoutFunc(value, F, font) {
  if (font.markFont === "hwp") return layoutText(value, F, { ...font, style: "normal", forceUpright: true });
  const c = _ctx();
  c.font = `normal ${font.weight || "normal"} ${F}px ${font.family}`;
  const w = c.measureText(value).width;
  return {
    w, ascent: F * ASC, descent: F * DESC,
    draw(g, x, baseY) {
      const t = el("text");
      t.setAttribute("x", x);
      t.setAttribute("y", baseY);
      t.setAttribute("font-size", F);
      t.setAttribute("font-family", font.family);
      t.setAttribute("font-style", "normal");
      if (font.weight && font.weight !== "normal") t.setAttribute("font-weight", font.weight);
      const ls = resolveTextLetterSpacing({ fontFamily: font.family });
      if (ls) t.setAttribute("letter-spacing", ls);
      t.setAttribute("fill", INK);
      t.setAttribute("text-anchor", "start");
      t.textContent = value;
      g.appendChild(t);
    },
  };
}

function layoutRow(node, F, font) {
  const kids = node.items.map((n) => layout(n, F, font));
  let w = 0, ascent = F * ASC, descent = F * DESC;
  for (const k of kids) { w += k.w; if (k.ascent > ascent) ascent = k.ascent; if (k.descent > descent) descent = k.descent; }
  return {
    w, ascent, descent,
    draw(g, x, baseY) { let cx = x; for (const k of kids) { k.draw(g, cx, baseY); cx += k.w; } },
  };
}

// 기울임 보정값(em, 11-14): 기울어진 글자 꼭대기가 오른쪽으로 나오는 만큼. 대문자·f·v처럼 위가 넓은 글자는 크게, x·c·a는 거의 없다.
const ITALIC_CORRECTION = { I: 0.16, V: 0.16, W: 0.15, Y: 0.16, T: 0.14, F: 0.14, P: 0.12, U: 0.12, X: 0.1, H: 0.1, N: 0.1, M: 0.1, K: 0.1, f: 0.12, v: 0.05, y: 0.05, r: 0.05, q: 0.04, j: 0.06, l: 0.04, d: 0.04 };
function italicCorrection(ch) { return ITALIC_CORRECTION[ch] ?? (/[A-Z]/.test(ch) ? 0.08 : 0.02); }
function layoutScript(node, F, font) {
  const base = layout(node.base, F, font);
  const sf = F * 0.66;
  const scriptFont = kind => node[`${kind}Role`] ? {
    ...font, style: node[`${kind}Role`] === "quantity" ? "italic" : "normal",
    forceUpright: node[`${kind}Role`] !== "quantity",
  } : font;
  const sub = node.sub ? layout(node.sub, sf, scriptFont("sub")) : null;
  const sup = node.sup ? layout(node.sup, sf, scriptFont("sup")) : null;
  // 기울임 보정(11-14): 기울어진 문자(I·f·V…) 위첨자는 글자 꼭대기가 오른쪽으로 나와 겹친다 — 위첨자만 그만큼 오른쪽으로.
  const last = node.base?.type === "text" ? String(node.base.value || "").slice(-1) : "";
  const leans = /[A-Za-zα-ω]/.test(last) && font.style === "italic" && !font.forceUpright;
  const supShift = sup && leans ? F * italicCorrection(last) : 0;
  const scriptW = Math.max(sub ? sub.w : 0, sup ? sup.w + supShift : 0);
  const pre = node.base?.type === "row" && !node.base.items?.length;
  const w = base.w + scriptW + F * (pre ? 0.02 : 0.04);
  const supDrop = F * 0.42; // sup baseline raised this far above the main baseline
  const subDrop = F * 0.20; // sub baseline lowered this far below it
  let ascent = base.ascent, descent = base.descent;
  if (sup) ascent = Math.max(ascent, supDrop + sup.ascent);
  if (sub) descent = Math.max(descent, subDrop + sub.descent);
  return {
    w, ascent, descent,
    draw(g, x, baseY) {
      base.draw(g, x, baseY);
      const sx = x + base.w + F * 0.02;
      // 1.7.3: 빈 밑글자 첨자({}^{235}_{92}U) = 좌측 첨자(질량수·원자 번호) — 원소 기호 쪽(오른쪽)으로 맞춘다.
      if (pre) { if (sup) sup.draw(g, sx + scriptW - sup.w, baseY - supDrop); if (sub) sub.draw(g, sx + scriptW - sub.w, baseY + subDrop); return; }
      if (sup) sup.draw(g, sx + supShift, baseY - supDrop);
      if (sub) sub.draw(g, sx, baseY + subDrop);
    },
  };
}

function rule(g, x1, y1, x2, y2, F) {
  const ln = el("line");
  ln.setAttribute("x1", x1); ln.setAttribute("y1", y1);
  ln.setAttribute("x2", x2); ln.setAttribute("y2", y2);
  ln.setAttribute("stroke", INK);
  ln.setAttribute("stroke-width", Math.max(F * 0.035, 0.08));
  ln.setAttribute("stroke-linecap", "round");
  g.appendChild(ln);
}

function layoutFrac(node, F, font) {
  const partF = F * 0.88;
  const num = layout(node.num, partF, font);
  const den = layout(node.den, partF, font);
  const pad = F * 0.05;   // 분수 좌우 여백(작게 — 뒤 글자와 너무 벌어지지 않게)
  const inner = Math.max(num.w, den.w);
  const w = inner + 2 * pad;
  const axis = F * 0.22;  // fraction bar sits this far above the baseline
  const gap = F * 0.08;   // compact clearance for small diagram labels
  const barRel = -axis;
  const numBaseRel = barRel - gap - num.descent;
  const denBaseRel = barRel + gap + den.ascent;
  const ascent = num.ascent - numBaseRel;       // distance from baseline up to num top
  const descent = denBaseRel + den.descent;     // distance from baseline down to den bottom
  return {
    w, ascent, descent,
    draw(g, x, baseY) {
      rule(g, x + pad * 0.45, baseY + barRel, x + w - pad * 0.45, baseY + barRel, F);
      num.draw(g, x + pad + (inner - num.w) / 2, baseY + numBaseRel);
      den.draw(g, x + pad + (inner - den.w) / 2, baseY + denBaseRel);
    },
  };
}

function layoutVec(node, F, font) {
  const body = layout(node.body, F, font);
  const minBodyW = Math.max(body.w, F * 0.18);
  const overhang = Math.min(F * 0.05, Math.max(minBodyW * 0.05, F * 0.015));
  const w = Math.max(minBodyW + overhang * 2, F * 0.32);
  const gap = F * 0.14;
  const stroke = Math.max(F * 0.055, 0.08);
  const head = Math.max(F * 0.085, stroke * 1.8);
  const arrowRel = -(body.ascent + gap + head * 0.55 + stroke * 0.5);
  const ascent = body.ascent + gap + head * 1.1 + stroke;
  return {
    w, ascent, descent: body.descent,
    draw(g, x, baseY) {
      body.draw(g, x + (w - body.w) / 2, baseY);
      const y = baseY + arrowRel;
      const bodyCenter = x + w / 2;
      const arrowLen = Math.min(Math.max(body.w, F * 0.24) * 1.04, w);
      const start = bodyCenter - arrowLen / 2;
      const end = bodyCenter + arrowLen / 2;
      const p = el("path");
      p.setAttribute("d",
        `M ${start} ${y} L ${end} ${y} ` +
        `M ${end - head} ${y - head * 0.55} L ${end} ${y} L ${end - head} ${y + head * 0.55}`);
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", INK);
      p.setAttribute("stroke-width", stroke);
      p.setAttribute("stroke-linecap", "round");
      p.setAttribute("stroke-linejoin", "round");
      g.appendChild(p);
    },
  };
}

function layoutSqrt(node, F, font) {
  if (node.index) return layoutRoot(node, F, font);
  const body = layout(node.body, F, font);
  const lead = F * 0.55;       // width of the radical "√" zone before the content
  const topGap = F * 0.12;     // clearance between content top and the vinculum
  const tail = F * 0.06;       // small overhang past the content
  const w = lead + body.w + tail + F * 0.04;
  const vincRel = -(body.ascent + topGap);
  const ascent = body.ascent + topGap + F * 0.06;
  const descent = Math.max(body.descent, F * 0.12);
  return {
    w, ascent, descent,
    draw(g, x, baseY) {
      body.draw(g, x + lead, baseY);
      const yTop = baseY + vincRel;
      const yBottom = baseY + Math.min(descent, F * 0.2);
      const yMid = baseY - body.ascent * 0.35;
      const p = el("path");
      p.setAttribute("d",
        `M ${x} ${yMid} ` +
        `L ${x + lead * 0.35} ${yBottom} ` +
        `L ${x + lead * 0.72} ${yTop} ` +
        `L ${x + lead + body.w + tail} ${yTop}`);
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", INK);
      p.setAttribute("stroke-width", F * 0.06);
      p.setAttribute("stroke-linecap", "round");
      p.setAttribute("stroke-linejoin", "round");
      g.appendChild(p);
    },
  };
}

// 11-29: n제곱근 — 작은 지수를 루트 기호 왼쪽 위에 얹는다.
function layoutRoot(node, F, font) {
  const plain = layoutSqrt({ type: "sqrt", body: node.body }, F, font);
  const idx = layout(node.index, F * 0.55, font);
  const shift = Math.max(0, idx.w - F * 0.3);
  return {
    w: plain.w + shift, ascent: Math.max(plain.ascent, F * 0.3 + idx.ascent + idx.descent), descent: plain.descent,
    draw(g, x, baseY) { idx.draw(g, x, baseY - F * 0.3 - idx.descent); plain.draw(g, x + shift, baseY); },
  };
}

// 1.7.3: 모자 x̂ · 점 ẋ · 두 점 ẍ — 글자 위 가운데(기울임이면 그만큼 오른쪽).
function layoutAccent(node, F, font) {
  const body = layout(node.body, F, font);
  const gap = F * 0.08, h = F * 0.14, w = Math.max(body.w, F * 0.3);
  return {
    w, ascent: body.ascent + gap + h, descent: body.descent,
    draw(g, x, baseY) {
      body.draw(g, x + (w - body.w) / 2, baseY);
      const lean = font.style === "italic" && !font.forceUpright ? F * 0.1 : 0;
      const cx = x + w / 2 + lean, top = baseY - body.ascent - gap;
      if (node.kind === "hat") { rule(g, cx - F * 0.13, top, cx, top - h, F); rule(g, cx, top - h, cx + F * 0.13, top, F); return; }
      const dots = node.kind === "ddot" ? [cx - F * 0.09, cx + F * 0.09] : [cx];
      for (const dx of dots) { const c = el("circle"); c.setAttribute("cx", dx); c.setAttribute("cy", top - h * 0.45); c.setAttribute("r", Math.max(F * 0.045, 0.1)); c.setAttribute("fill", INK); g.appendChild(c); }
    },
  };
}

// 11-29: 위 막대(평균 x̄)
function layoutBar(node, F, font) {
  const body = layout(node.body, F, font);
  const gap = F * 0.1, w = Math.max(body.w, F * 0.3);
  return {
    w, ascent: body.ascent + gap + F * 0.06, descent: body.descent,
    draw(g, x, baseY) {
      body.draw(g, x + (w - body.w) / 2, baseY);
      const lean = font.style === "italic" && !font.forceUpright ? F * 0.08 : 0;
      rule(g, x + F * 0.02 + lean, baseY - body.ascent - gap, x + w - F * 0.02 + lean, baseY - body.ascent - gap, F);
    },
  };
}

// 11-29: 빈칸 틀(▢) — 파란 점선 네모. 형광펜 — 글자 뒤에 물 빠진 색 네모.
function layoutSlot(F) {
  const w = F * 0.62, h = F * 0.72;
  return {
    w: w + F * 0.08, ascent: F * ASC, descent: F * DESC,
    draw(g, x, baseY) {
      const r = el("rect");
      r.setAttribute("x", x + F * 0.04); r.setAttribute("y", baseY - h * 0.92); r.setAttribute("width", w); r.setAttribute("height", h);
      r.setAttribute("rx", F * 0.06); r.setAttribute("fill", "rgba(77,108,150,0.08)"); r.setAttribute("stroke", "#4d6c96");
      r.setAttribute("stroke-width", F * 0.04); r.setAttribute("stroke-dasharray", `${F * 0.1} ${F * 0.07}`); r.setAttribute("data-formula-slot", "");
      g.appendChild(r);
    },
  };
}
function layoutMark(node, F, font) {
  const body = layout(node.body, F, font);
  const pad = F * 0.06;
  return {
    w: body.w + pad * 2, ascent: body.ascent, descent: body.descent,
    draw(g, x, baseY) {
      const r = el("rect");
      r.setAttribute("x", x); r.setAttribute("y", baseY - body.ascent); r.setAttribute("width", body.w + pad * 2); r.setAttribute("height", body.ascent + body.descent);
      r.setAttribute("rx", F * 0.06); r.setAttribute("fill", MARK_COLORS[node.k % MARK_COLORS.length]); r.setAttribute("data-formula-mark", String(node.k));
      g.appendChild(r);
      body.draw(g, x + pad, baseY);
    },
  };
}

function layout(node, F, font) {
  switch (node && node.type) {
    case "row": return layoutRow(node, F, font);
    case "text": return node.value === SLOT ? layoutSlot(F) : layoutText(node.value, F, font);
    case "bar": return layoutBar(node, F, font);
    case "accent": return layoutAccent(node, F, font);
    case "rm": return layout(node.body, F, { ...font, style: "normal", forceUpright: true });
    case "mark": return layoutMark(node, F, font);
    case "space": return { w: F * node.em, ascent: 0, descent: 0, draw() {} };
    case "func": return layoutFunc(node.value, F, font);
    case "script": return layoutScript(node, F, font);
    case "frac": return layoutFrac(node, F, font);
    case "vec": return layoutVec(node, F, font);
    case "sqrt": return layoutSqrt(node, F, font);
    default: return layoutText("", F, font);
  }
}

function fontOf(obj) {
  return {
    markFont: obj.markFont,
    family: obj.fontFamily || DEFAULT_TEXT_FONT,
    weight: obj.fontWeight || "normal",
    style: obj.forceUpright ? "normal" : resolveTextFontStyle(obj),
    forceUpright: obj.forceUpright === true,
  };
}

/* ----- measureFormula: bbox of a source at a given size (stored as obj.w/obj.h) ----- */
export function measureFormula(source, fontSize, fontHint) {
  const F = fontSize || DEFAULT_TEXT_SIZE_MM;
  const font = fontHint || { family: DEFAULT_TEXT_FONT, weight: "normal", style: "normal" };
  let L;
  try { L = layout(styledFormulaTree(font.markFont === 'hwp' ? uprightUnits(prepSource(source)) : prepSource(source), fontHint?.scriptStyles), F, font); }
  catch (_) { L = layoutText(String(source || ""), F, font); }
  return { w: L.w, ascent: L.ascent, descent: L.descent, h: L.ascent + L.descent };
}

/* ----- renderFormula: the projection used by BOTH the editor canvas and export ----- */
export function renderFormula(obj) {
  const F = obj.fontSize || DEFAULT_TEXT_SIZE_MM;
  const font = fontOf(obj);
  const g = el("g");
  if (obj.id) g.dataset.id = obj.id;

  let L;
  try { L = layout(styledFormulaTree(font.markFont === "hwp" ? uprightUnits(prepSource(obj.source)) : prepSource(obj.source), obj.scriptStyles), F, font); }
  catch (_) { L = layoutText(String(obj.source || ""), F, font); }

  const left = obj.x;
  const top = obj.y;                 // top-left anchor, matching text (hanging)
  const baseY = top + L.ascent;
  const W = Math.max(L.w, F * 0.2);
  const H = Math.max(L.ascent + L.descent, F * 0.2);

  // Transparent body rect: makes the WHOLE box a click/drag target (gaps between
  // glyphs included), mirroring how axes/circuit use a transparent hit body.
  const hit = el("rect");
  hit.setAttribute("x", left);
  hit.setAttribute("y", top);
  hit.setAttribute("width", W);
  hit.setAttribute("height", H);
  hit.setAttribute("fill", "transparent");
  g.appendChild(hit);

  L.draw(g, left, baseY);

  // 흰 테두리(halo) — 텍스트 객체와 동일한 기본 켜짐 정책(renderText 참조). 수식도
  // 선 위에 얹히는 라벨로 쓰이므로 글리프(<text>)에만 적용한다(분수선 등 선은 제외).
  if (obj.halo !== false && !obj.noHalo) {
    const hw = F * 0.16;
    g.querySelectorAll("text").forEach((t) => {
      t.setAttribute("paint-order", "stroke");
      t.setAttribute("stroke", "white");
      t.setAttribute("stroke-width", hw);
      t.setAttribute("stroke-linejoin", "round");
    });
  }

  if (obj.rotation) {
    g.setAttribute("transform", `rotate(${obj.rotation} ${left + W / 2} ${top + H / 2})`);
  }
  return g;
}

export { parseFormula, fontOf };
