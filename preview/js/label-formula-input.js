// 11-29: 라벨 수식 입력기 — 캔버스 글자 입력 창(T), 그림 위 두 번 눌러 고치기, AI 결과 라벨, 5E_hwp 라벨, (나중에) 그래프 축 이름이
// 같은 입력기를 쓴다. 한글 수식(a over b)과 LaTeX(\frac{a}{b})를 섞어 써도 된다(js/eq/label-grammar.js).
//   attachFormulaInput(field, { mode:'full'|'compact', ... }) → 입력칸 아래에 읽음 표시·못 읽은 낱말 알림·기호 단추를 붙인다.
//   - 틀 단추(분수·루트…)는 빈칸(▢)을 넣고 Tab / ⇧Tab으로 빈칸을 오간다. 글자를 고른 채 누르면 그 글자가 틀에 들어간다.
//   - 못 읽은 낱말·짝 없는 괄호는 입력칸(뒤 거울 층)과 미리보기 둘 다 같은 형광펜 색으로 칠한다.
//   - 단축키 글자는 ⌘을 누르고 있거나 설정 「단축키 늘 보이기」(localStorage '5e.ui.showShortcuts' = '1')일 때만 보인다.
import { toFormulaSource, isFormulaInput, SLOT } from './eq/label-grammar.js?v=1.7.0-four-session-integration';
import { measureFormula, renderFormula, MARK_COLORS } from './formula.js?v=1.7.0-four-session-integration';
import { installShortcutHints } from './shortcut-hints.js?v=1.7.0-four-session-integration';
import { resolveTextFontStyle } from './state.js?v=1.7.0-four-session-integration';
import { fillHtmlTextWithRomanRuns } from './text-rendering.js?v=1.7.0-four-session-integration';

export { toFormulaSource, isFormulaInput, SLOT, MARK_COLORS };

const CSS_HREF = '/preview/css/label-formula-input.css?v=1.7.3-1129';
function ensureStyle(doc = document) {
  if (doc.querySelector('link[data-lfi-style]')) return;
  const link = doc.createElement('link');
  link.rel = 'stylesheet'; link.href = CSS_HREF; link.dataset.lfiStyle = '';
  doc.head.appendChild(link);
}

// 1.7.3(시안 7): 틀 22개 — 한글 이름 대신 들어갈 모양(□ = 채울 칸)으로 보이고, 이름은 마우스를 올리면.
const B = '<i class="lfi-bx"></i>', b = '<i class="lfi-bx s"></i>';
const TEMPLATES = [
  { id: 'frac', glyph: 'a/b', label: '분수', name: '분수 틀', title: '분수 (a over b)', icon: `<span class="lfi-fr"><span>${b}</span><span>${b}</span></span>` },
  { id: 'sqrt', glyph: '√', label: '루트', name: '루트 틀', title: '루트 (sqrt x)', icon: `√<span class="lfi-ov">${B}</span>` },
  { id: 'nroot', glyph: 'ⁿ√', label: 'n제곱근', name: 'n제곱근 틀', title: 'n제곱근 (root n of x)', icon: `<sup class="lfi-n">n</sup>√<span class="lfi-ov">${B}</span>` },
  { id: 'sup', glyph: 'x²', label: '위', name: '위첨자 틀', title: '위첨자 (x^2)', icon: `${B}<sup>${b}</sup>` },
  { id: 'sub', glyph: 'x₁', label: '아래', name: '아래첨자 틀', title: '아래첨자 (v_0)', icon: `${B}<sub>${b}</sub>` },
  { id: 'subsup', glyph: 'x₁²', label: '위·아래', name: '위·아래 첨자 틀', title: '위·아래 첨자 (x_1^2)', icon: `${B}<span class="lfi-ss"><sup>${b}</sup><sub>${b}</sub></span>` },
  { id: 'pre', glyph: '²³⁵₉₂U', label: '좌측 첨자', name: '좌측 첨자 틀', title: '좌측 첨자 — 질량수·원자 번호 ({}^{235}_{92}U)', icon: `<span class="lfi-ss r"><sup>${b}</sup><sub>${b}</sub></span>${B}` },
  { id: 'vec', glyph: 'v→', label: '벡터', name: '벡터 틀', title: '벡터 (vec F)', icon: `<span class="lfi-acc">→</span>${B}` },
  { id: 'bar', glyph: 'x‾', label: '평균', name: '평균 틀', title: '평균 막대 (bar v)', icon: `<span class="lfi-acc">‾</span>${B}` },
  { id: 'overline', glyph: 'AB‾', label: '선분', name: '선분 틀', title: '선분 (overline AB)', icon: `<span class="lfi-ovw">${B}${B}</span>` },
  { id: 'hat', glyph: 'x̂', label: '모자', name: '모자 틀', title: '모자 — 단위 벡터 (hat x)', icon: `<span class="lfi-acc">^</span>${B}` },
  { id: 'dot', glyph: 'ẋ', label: '점', name: '점 틀', title: '점 — 시간 미분 (dot x)', icon: `<span class="lfi-acc">˙</span>${B}` },
  { id: 'abs', glyph: '|x|', label: '절댓값', name: '절댓값 틀', title: '절댓값·크기 (|F|)', icon: `|${B}|` },
  { id: 'delta', glyph: 'Δx', label: '변화량', name: '변화량 틀', title: '변화량 (Delta t)', icon: `Δ${B}` },
  { id: 'func', glyph: 'sin', label: '함수', name: '함수 틀', title: '함수 이름 — 바로 선 글씨 (sin x)', icon: `<span class="lfi-rm">sin</span>${B}` },
  { id: 'rm', glyph: 'Ab', label: '바로 선 글씨', name: '바로 선 글씨 틀', title: '바로 선 글씨 — 단위·이름 (rm {m/s})', icon: `<span class="lfi-rm">Ab</span>` },
  { id: 'sum', glyph: 'Σ', label: '합', name: '합 틀', title: '합 (Σ_i^n)', icon: `Σ<span class="lfi-ss"><sup>${b}</sup><sub>${b}</sub></span>` },
  { id: 'int', glyph: '∫', label: '적분', name: '적분 틀', title: '적분 (∫_a^b)', icon: `∫<span class="lfi-ss"><sup>${b}</sup><sub>${b}</sub></span>` },
  { id: 'lim', glyph: 'lim', label: '극한', name: '극한 틀', title: '극한 (lim_{x→a})', icon: `<span class="lfi-rm">lim</span><sub>${b}</sub>` },
  { id: 'chem', glyph: 'H₂O', label: '화학식', name: '화학식 틀', title: '화학식 (rm {H_2 O})', icon: `<span class="lfi-rm">H<sub>2</sub>O</span>` },
  { id: 'ion', glyph: 'Na⁺', label: '이온', name: '이온 틀', title: '이온 (rm {Na}^+ · SO_4^{2-})', icon: `<span class="lfi-rm">Na<sup>+</sup></span>` },
];
// 기호 탭 6개(마지막에 본 탭을 기억).
const SYMBOL_TABS = [
  ['그리스', 'α β γ δ ε ζ η θ ι κ λ μ ν ξ π ρ σ τ υ φ χ ψ ω Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω'],
  ['연산·관계', '+ − × ÷ ± ∓ · ∗ = ≠ ≈ ≒ ≡ ∝ ∼ < > ≤ ≥ ≪ ≫ ∞ ∂ ∇ √ ∑ ∫ ∏'],
  ['화살표', '→ ← ↔ ↑ ↓ ↗ ↘ ↖ ↙ ⇒ ⇐ ⇔ ⇌ ⇄ ⟶ ⟵ ↻ ↺'],
  ['기하·집합', '∠ ⊥ ∥ ∘ △ ▲ □ ■ ○ ● ◇ ∴ ∵ ′ ″ ∈ ∉ ⊂ ⊃ ∪ ∩ ∅'],
  ['단위·과학', '° ℃ ℉ Å Ω μ ‰ % ħ e⁻ ⁺ ⁻ ² ³ ½ ¼ ¾ ㎎ ㎏ ㎖ ㎜ ㎝ ㎞ ㎾ ㎐'],
  ['번호', 'Ⅰ Ⅱ Ⅲ Ⅳ Ⅴ Ⅵ ㉠ ㉡ ㉢ ㉣ ㉤ ㉥ ① ② ③ ④ ⑤ ⑥ Ⓐ Ⓑ Ⓒ (가) (나) (다) (라) (A) (B) (C)'],
].map(([name, list]) => ({ name, list: list.split(' ') }));
const SYMBOL_TAB_KEY = '5e.formula.symbolTab';
const SYMBOLS = ['θ', 'λ', 'Δ', 'μ', 'π', 'ω', '°', '±', '×', '·', '→', '⇌', '≤', '≥'];
const MORE_SYMBOLS = ['α', 'β', 'γ', 'δ', 'ε', 'η', 'κ', 'ρ', 'σ', 'τ', 'φ', 'ψ', 'Γ', 'Λ', 'Σ', 'Φ', 'Ω', '∞', '≈', '∝', '≠', '←', '↔', '⇒', '∴', '′', '∠', '⊥', '∥', 'ħ', '⋯'];
const QUICK = [['frac', 'a/b'], ['sqrt', '√'], ['sup', 'x²'], ['sub', 'x₁'], ['θ'], ['°'], ['→']];
const MEANING = { sqrt: '루트', frac: '분수', root: '루트', over: '분수', overline: '평균 막대', mathrm: '바로 선 글씨', times: '×', cdot: '·', infty: '∞', approx: '≈', leq: '≤', geq: '≥', neq: '≠', rightarrow: '→', leftarrow: '←', rightleftharpoons: '⇌', partial: '∂', nabla: '∇', therefore: '∴', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', omega: 'ω', sigma: 'σ', Delta: 'Δ', Omega: 'Ω', Sigma: 'Σ', Theta: 'Θ', Lambda: 'Λ' };
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 미리보기용 묶음 문법(못 읽은 낱말은 \mark로 감싸 형광펜). ignore = 「그대로 두기」한 것.
export function formulaPreviewSource(raw, ignore) { return toFormulaSource(raw, { marks: true, ignore }).source; }

// 수식 미리보기 SVG 하나(흰 바탕 위, 테두리 없는 글자). 실패하면 null.
export function buildFormulaPreviewSvg(raw, { fontFamily, fontSize = 3.7, italic = false, fontWeight = 'normal', ignore } = {}) {
  try {
    const source = formulaPreviewSource(raw, ignore);
    const m = measureFormula(source, fontSize, { family: fontFamily, weight: fontWeight, style: italic ? 'italic' : 'normal' });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'formula-preview-svg');
    svg.setAttribute('viewBox', `0 0 ${Math.max(m.w, 1)} ${Math.max(m.h, 1)}`);
    svg.appendChild(renderFormula({ x: 0, y: 0, source, fontSize, fontFamily, fontWeight, italic, noHalo: true }));
    return svg;
  } catch { return null; }
}

// 보통 글자 미리보기 안에 형광펜(issues 범위)을 칠한다.
export function fillMarkedPlain(el, raw, issues) {
  el.replaceChildren();
  let at = 0;
  issues.forEach((issue, k) => {
    if (issue.start < at) return;
    el.append(raw.slice(at, issue.start));
    const mark = document.createElement('span');
    mark.className = 'lfi-hl'; mark.style.background = MARK_COLORS[k % MARK_COLORS.length];
    mark.textContent = raw.slice(issue.start, issue.end);
    el.append(mark);
    at = issue.end;
  });
  el.append(raw.slice(at));
}

// 도움말(?) — 7-6의 짧은 표
let helpPop = null;
function closeHelp() { helpPop?.remove(); helpPop = null; document.removeEventListener('pointerdown', helpOutside, true); }
function helpOutside(e) { if (helpPop && !helpPop.contains(e.target) && !e.target.closest?.('[data-lfi-help]')) closeHelp(); }
export function toggleFormulaHelp(anchor) {
  if (helpPop) { closeHelp(); return; }
  ensureStyle();
  const rows = [['a over b', '분수'], ['sqrt x', '루트 · root 3 of x 세제곱근'], ['x^2', '위첨자 · v_0 아래첨자'], ['vec F', '벡터 · bar v 평균'],
    ['{ }', '여러 글자 묶기'], ['rm', '바로 선 글씨(단위)'], ['theta', 'θ · DELTA Δ'], ['deg', '° · +- ± · times ×'], ['->', '→ · <=> ⇌'], ['<=', '≤ · >= ≥'], ['Tab', '틀의 다음 빈칸']];
  const pop = document.createElement('div');
  pop.className = 'lfi-help'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '수식 치는 법');
  pop.innerHTML = `<div class="lfi-help-title">치는 법 — 한글 수식 · LaTeX 둘 다 됩니다</div><table>${rows.map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(v)}</td></tr>`).join('')}</table><div class="lfi-help-foot">LaTeX(<code>\\frac</code>, <code>\\sqrt</code> …)도 그대로 됩니다. 역슬래시(\\)는 빼도 됩니다.</div>`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  const top = Math.min(window.innerHeight - pop.offsetHeight - 8, r.bottom + 6);
  pop.style.top = Math.max(8, top) + 'px';
  pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.left)) + 'px';
  helpPop = pop;
  setTimeout(() => document.addEventListener('pointerdown', helpOutside, true), 0);
}

function button(cls, html, title, onClick) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = cls; b.innerHTML = html;
  if (title) b.title = title;
  // 입력칸 포커스·고른 범위를 뺏지 않는다(그림 위 입력칸은 포커스를 잃으면 반영되어 닫힌다).
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(e); });
  return b;
}

/**
 * field: <textarea>|<input>. opts:
 *  mode 'full'(기호 단추 전체 + 알림 줄) | 'compact'(그림 위 작은 입력기: 미리보기·빠른 단추·바닥 줄)
 *  host: 붙일 자리(기본: 입력칸 바로 뒤). compact는 floating 상자를 host 안에 둔다.
 *  formulaEnabled(): 수식을 읽을지(라벨러 plain 전용이면 false)
 *  preview(): compact 미리보기의 글꼴 {fontFamily, italic, fontWeight}
 *  onOpenFull(): 「⋯ 전체 입력기」
 *  onChange(): 입력기가 글을 바꾼 뒤(input 이벤트도 보낸다)
 *  mirror: 입력칸 뒤 거울 층(형광펜·빈칸) 쓰기(기본 true, compact 그림 위 입력칸은 false)
 */
export function attachFormulaInput(field, opts = {}) {
  ensureStyle(field.ownerDocument);
  installShortcutHints(field.ownerDocument);
  const mode = opts.mode || 'full';
  const formulaEnabled = () => (opts.formulaEnabled ? opts.formulaEnabled() : true);
  const ignore = new Set();
  let session = null; // 틀 빈칸 오가기 {name,total,index,endFromEnd}
  let issues = [];
  const el = {};

  // ── 읽음 표시 줄 ──
  const hint = document.createElement('div');
  hint.className = 'unified-editor-hint lfi-hint';
  el.hint = hint;
  // ── 알림 ──
  const warns = document.createElement('div');
  warns.className = 'lfi-warns';
  el.warns = warns;

  // ── 거울 층(형광펜·빈칸) ──
  let mirror = null;
  if (opts.mirror !== false && field.parentElement) {
    mirror = document.createElement('div');
    mirror.className = 'lfi-mirror'; mirror.setAttribute('aria-hidden', 'true');
    field.parentElement.classList.add('lfi-field-wrap');
    field.before(mirror);
  }

  // ── 기호 단추 ──
  function insertText(text, { select = null } = {}) {
    const start = field.selectionStart ?? field.value.length, end = field.selectionEnd ?? start;
    field.focus({ preventScroll: true });
    field.setRangeText(text, start, end, 'end');
    if (select) field.setSelectionRange(start + select[0], start + select[1]);
    emit();
  }
  function emit() {
    field.dispatchEvent(new Event('input', { bubbles: true }));
    opts.onChange?.();
    refresh();
  }
  function insertTemplate(id) {
    const v = field.value, start = field.selectionStart ?? v.length, end = field.selectionEnd ?? start;
    const sel = v.slice(start, end);
    const before = v.slice(0, start);
    const glue = before && !/\s$/.test(before) ? ' ' : '';
    const fill = sel ? `{${sel}}` : `{${SLOT}}`;
    let text;
    if (id === 'frac') text = `${glue}${fill} over {${SLOT}}`;
    else if (id === 'sqrt') text = `${glue}root ${fill}`;
    else if (id === 'nroot') text = `${glue}root {${SLOT}} of ${fill}`;
    else if (id === 'sup' || id === 'sub') {
      const mark = id === 'sup' ? '^' : '_';
      text = sel ? `{${sel}}${mark}{${SLOT}}` : (before && !/\s$/.test(before) ? `${mark}{${SLOT}}` : `${SLOT}${mark}{${SLOT}}`);
    } else if (id === 'subsup') text = sel ? `{${sel}}_{${SLOT}}^{${SLOT}}` : (before && !/\s$/.test(before) ? `_{${SLOT}}^{${SLOT}}` : `${SLOT}_{${SLOT}}^{${SLOT}}`);
    else if (id === 'pre') text = `${glue}{}^{${SLOT}}_{${SLOT}}${sel ? `{${sel}}` : SLOT}`;
    else if (id === 'abs') text = `${glue}|${sel || SLOT}|`;
    else if (id === 'delta') text = `${glue}Delta ${sel ? `{${sel}}` : SLOT}`;
    else if (id === 'func') text = `${glue}\\sin ${sel ? `{${sel}}` : SLOT}`;
    else if (id === 'rm' || id === 'chem') text = `${glue}rm ${fill}`;
    else if (id === 'ion') text = `${glue}rm {${sel || SLOT}}^{${SLOT}}`;
    else if (id === 'sum') text = `${glue}∑_{${SLOT}}^{${SLOT}} `;
    else if (id === 'int') text = `${glue}∫_{${SLOT}}^{${SLOT}} `;
    else if (id === 'lim') text = `${glue}\\lim_{${SLOT}} `;
    else text = `${glue}${id} ${fill}`;
    const total = (text.match(new RegExp(SLOT, 'g')) || []).length;
    field.focus({ preventScroll: true });
    field.setRangeText(text, start, end, 'end');
    const tpl = TEMPLATES.find(t => t.id === id);
    session = total ? { name: tpl?.name || '틀', total: total + (sel ? 1 : 0), index: sel ? 1 : 0, endFromEnd: field.value.length - (start + text.length) } : null;
    const first = field.value.indexOf(SLOT, start);
    if (first >= 0 && first < start + text.length) { field.setSelectionRange(first, first + 1); if (session) session.index += 1; }
    emit();
  }
  function insertSymbol(sym) { insertText(sym); }

  function moreSymbols(anchor) {
    const old = document.querySelector('.lfi-more');
    if (old) { old.remove(); return; }
    const pop = document.createElement('div');
    pop.className = 'lfi-more';
    MORE_SYMBOLS.forEach(sym => pop.append(button('lfi-btn lfi-sym', esc(sym), `${sym} 넣기`, () => { insertSymbol(sym); pop.remove(); })));
    if (mode === 'compact' && opts.onOpenFull) pop.append(button('lfi-btn lfi-more-full', '전체 입력기…', '큰 입력 창에서 고치기', () => { pop.remove(); opts.onOpenFull(); }));
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth)) + 'px';
    pop.style.top = (r.bottom + 4 + pop.offsetHeight > window.innerHeight ? r.top - pop.offsetHeight - 4 : r.bottom + 4) + 'px';
    const off = (e) => { if (!pop.contains(e.target) && e.target !== anchor) { pop.remove(); document.removeEventListener('pointerdown', off, true); } };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  }

  let palette = null, quick = null, box = null, miniPreview = null, miniTag = null;
  if (mode === 'full') {
    palette = document.createElement('div');
    palette.className = 'unified-formula-panel lfi-palette';
    const r1 = document.createElement('div'); r1.className = 'formula-palette-row lfi-row';
    r1.classList.add('lfi-frames');
    TEMPLATES.forEach(t => r1.append(button('formula-palette-btn lfi-btn lfi-tpl lfi-frame', `<span class="lfi-mi">${t.icon}</span>`, t.title, () => insertTemplate(t.id))));
    // 기호: 탭 6개(그리스·연산·화살표·기하·단위·번호). 마지막에 본 탭을 기억한다.
    const tabs = document.createElement('div'); tabs.className = 'lfi-tabs'; tabs.setAttribute('role', 'tablist');
    const r2 = document.createElement('div'); r2.className = 'formula-palette-row lfi-row lfi-symbols';
    let current = 0; try { current = Math.max(0, Math.min(SYMBOL_TABS.length - 1, Number(localStorage.getItem(SYMBOL_TAB_KEY)) || 0)); } catch {}
    const showTab = k => {
      current = k; try { localStorage.setItem(SYMBOL_TAB_KEY, String(k)); } catch {}
      [...tabs.children].forEach((t, n) => { t.setAttribute('aria-selected', String(n === k)); t.classList.toggle('on', n === k); });
      r2.replaceChildren(...SYMBOL_TABS[k].list.map(sym => button('formula-palette-btn lfi-btn lfi-sym', esc(sym), `${sym} 넣기`, () => insertSymbol(sym))));
    };
    SYMBOL_TABS.forEach((t, k) => { const tb = button('lfi-tab', esc(t.name), `${t.name} 기호`, () => showTab(k)); tb.setAttribute('role', 'tab'); tabs.append(tb); });
    showTab(current);
    palette.append(r1, tabs, r2);
    el.palette = palette;
  } else if (opts.simple) {
    // 1.7.3(시안 7) 간단 편집기: 입력 칸 바로 아래 한 줄 — 가·A·f(x)(한글·영어·수식) · 글자 크기 · ⤢(확대 편집기, ⌘↩).
    // 미리보기는 그림 위 글자가 바로 바뀌는 것으로 대신한다.
    const simple = opts.simple;
    box = document.createElement('div');
    box.className = 'lfi-inline lfi-simple';
    box.addEventListener('mousedown', (e) => { if (e.target !== field) { e.preventDefault(); e.stopPropagation(); } });
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    const bar = document.createElement('div'); bar.className = 'lfi-simple-bar';
    const seg = document.createElement('div'); seg.className = 'lfi-simple-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '글자 종류');
    const kinds = [['ko', '가', '한글'], ['latin', 'A', '영어'], ['formula', '<i>f</i>(<i>x</i>)', '수식']];
    const paintKind = () => seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === simple.getKind?.())));
    for (const [kind, glyph, name] of kinds) {
      const b = button('lfi-simple-kind', glyph, `${name}`, () => { simple.setKind?.(kind); paintKind(); field.focus({ preventScroll: true }); });
      b.dataset.kind = kind; seg.append(b);
    }
    const size = document.createElement('span'); size.className = 'lfi-simple-size';
    const out = document.createElement('output');
    const paintSize = () => { const v = simple.getSize?.(); out.textContent = v ? `${v} pt` : '— pt'; };
    size.append(button('lfi-simple-step', '−', '글자 작게', () => { simple.stepSize?.(-1); paintSize(); field.focus({ preventScroll: true }); }), out,
      button('lfi-simple-step', '＋', '글자 크게', () => { simple.stepSize?.(1); paintSize(); field.focus({ preventScroll: true }); }));
    const open = button('lfi-simple-open', '⤢', '확대 편집기 (⌘↩)', () => opts.onOpenFull?.());
    bar.append(seg, size, open);
    const foot = document.createElement('div'); foot.className = 'lfi-inline-foot';
    foot.innerHTML = '<span>↩ 적용 · Esc 취소 · ⌘↩ 확대 편집기</span>';
    box.append(bar, warns, foot);
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && opts.onOpenFull) { e.preventDefault(); e.stopPropagation(); opts.onOpenFull(); } }, true);
    paintKind(); paintSize();
    el.box = box; el.paintSimple = () => { paintKind(); paintSize(); };
    (opts.host || field.parentElement).appendChild(box);
  } else {
    // 그림 위 작은 입력기: [미리보기] [빠른 단추] [바닥 줄]
    box = document.createElement('div');
    box.className = 'lfi-inline';
    box.addEventListener('mousedown', (e) => { if (e.target !== field) { e.preventDefault(); e.stopPropagation(); } });
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    const pv = document.createElement('div'); pv.className = 'lfi-inline-pv';
    miniPreview = document.createElement('div'); miniPreview.className = 'lfi-inline-pv-body';
    miniTag = document.createElement('span'); miniTag.className = 'lfi-inline-tag';
    pv.append(miniPreview, miniTag);
    quick = document.createElement('div'); quick.className = 'lfi-quick';
    QUICK.forEach(([id, glyph]) => {
      if (glyph) quick.append(button('lfi-btn lfi-tpl', esc(glyph), TEMPLATES.find(t => t.id === id)?.title, () => insertTemplate(id)));
      else quick.append(button('lfi-btn lfi-sym', esc(id), `${id} 넣기`, () => insertSymbol(id)));
    });
    const more = button('lfi-btn lfi-sym lfi-more-btn', '⋯', '기호 더 보기', () => moreSymbols(more));
    quick.append(more);
    const foot = document.createElement('div'); foot.className = 'lfi-inline-foot';
    const keys = document.createElement('span'); keys.innerHTML = '↩ 확인 · Esc 취소';
    foot.append(keys);
    if (opts.onOpenFull) foot.append(button('lfi-link', '⋯ 전체 입력기', '큰 입력 창에서 고치기', () => opts.onOpenFull()));
    box.append(pv, field.isConnected && opts.inputInBox ? field : document.createTextNode(''), quick, warns, foot);
    el.box = box;
    (opts.host || field.parentElement).appendChild(box);
  }

  // ── 고치기 ──
  function applyFix(issue) {
    const v = field.value;
    if (issue.kind === 'word' || issue.kind === 'cmd') {
      const from = issue.kind === 'cmd' ? issue.start + 1 : issue.start;
      field.focus({ preventScroll: true }); field.setRangeText(issue.suggest, from, issue.end, 'end');
    } else if (issue.kind === 'open') {
      field.focus({ preventScroll: true }); field.setRangeText('}', v.length, v.length, 'end');
    } else if (issue.kind === 'close') {
      field.focus({ preventScroll: true }); field.setRangeText('', issue.start, issue.end, 'end');
    }
    emit();
  }
  function renderWarns() {
    warns.replaceChildren();
    warns.hidden = !issues.length;
    issues.forEach((issue, k) => {
      const row = document.createElement('div');
      row.className = 'lfi-warn'; row.dataset.issueKind = issue.kind;
      const sw = document.createElement('span'); sw.className = 'lfi-sw'; sw.textContent = CIRCLED[k] || String(k + 1);
      sw.style.background = MARK_COLORS[k % MARK_COLORS.length];
      const msg = document.createElement('span'); msg.className = 'lfi-msg';
      let fixLabel = null;
      if (issue.kind === 'word' || issue.kind === 'cmd') {
        const shown = issue.kind === 'cmd' ? '\\' + issue.word : issue.word;
        if (issue.suggest) {
          const mean = MEANING[issue.suggest] ? `(${MEANING[issue.suggest]})` : '';
          msg.innerHTML = `「<b>${esc(shown)}</b>」는 수식 낱말이 아니라 글자로 넣었습니다. 혹시 <b>${esc(issue.suggest)}</b>${esc(mean)}인가요?`;
          fixLabel = `${issue.suggest}로 바꾸기`;
        } else msg.innerHTML = `「<b>${esc(shown)}</b>」는 모르는 명령이라 글자로 넣었습니다.`;
      } else if (issue.kind === 'open') {
        msg.innerHTML = '여는 「<b>{</b>」를 닫지 않았습니다. 끝에 「}」를 붙일까요?';
        fixLabel = '「}」 붙이기';
      } else {
        msg.innerHTML = '닫는 「<b>}</b>」의 짝이 없습니다. 지울까요?';
        fixLabel = '「}」 지우기';
      }
      const acts = document.createElement('span'); acts.className = 'lfi-acts';
      if (fixLabel) acts.append(button('lfi-fix', esc(fixLabel), null, () => applyFix(issue)));
      acts.append(button('lfi-keep', '그대로 두기', '알림을 닫고 글자 그대로 둡니다', () => { ignore.add(issue.key); refresh(); }));
      row.append(sw, msg, acts);
      warns.append(row);
    });
  }
  function renderHint(formula) {
    const parts = [];
    if (session) {
      parts.push(`<span>${esc(session.name)} · ${session.total}칸 중 ${Math.min(session.index, session.total)}번째</span>`, '<span class="lfi-dot">·</span>',
        '<span>Tab 다음 칸 · ⇧Tab 앞 칸</span>');
    } else {
      parts.push('<span>한글 수식 · LaTeX 둘 다 됩니다</span>');
      if (issues.length) parts.push('<span class="lfi-dot">·</span>', `<span class="lfi-bad">⚠ ${issues.length}곳</span>`);
      // 1.7.3(11-29 사용자): 「수식으로 읽음」처럼 프로그램이 짐작해 알리지 않는다 — 종류는 가·A·f(x)로 사람이 고른다.
      parts.push('<span class="lfi-dot">·</span>', '<button type="button" class="lfi-q" data-lfi-help><i>?</i>치는 법</button>');
    }
    if (opts.keys) parts.push(`<span class="lfi-keys ui-kbd-hint">${esc(opts.keys)}</span>`);
    hint.innerHTML = parts.join('');
    hint.querySelector('[data-lfi-help]')?.addEventListener('mousedown', (e) => e.preventDefault());
    hint.querySelector('[data-lfi-help]')?.addEventListener('click', (e) => { e.preventDefault(); toggleFormulaHelp(e.currentTarget); });
  }
  function renderMirror() {
    if (!mirror) return;
    const v = field.value;
    const marking = issues.length > 0 || v.includes(SLOT);
    // 입력칸 글자색·바탕은 형광펜 켜기 전 값으로 읽는다(켠 뒤엔 투명).
    field.classList.remove('lfi-marking');
    const ink = getComputedStyle(field).color, paper = getComputedStyle(field).backgroundColor;
    field.classList.toggle('lfi-marking', marking);
    mirror.hidden = !marking;
    if (!marking) { mirror.innerHTML = ''; return; }
    const cs = getComputedStyle(field);
    for (const k of ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right', 'border-top-width', 'border-left-width', 'border-right-width', 'border-bottom-width', 'border-radius', 'text-indent', 'tab-size'])
      mirror.style.setProperty(k, cs.getPropertyValue(k));
    mirror.style.borderStyle = 'solid'; mirror.style.borderColor = 'transparent';
    mirror.style.left = field.offsetLeft + 'px'; mirror.style.top = field.offsetTop + 'px';
    mirror.style.width = field.offsetWidth + 'px'; mirror.style.height = field.offsetHeight + 'px';
    mirror.style.background = paper && paper !== 'rgba(0, 0, 0, 0)' ? paper : '';
    mirror.style.color = ink;
    // 칠할 자리: issues + 빈칸
    const spans = issues.map((it, k) => ({ start: it.start, end: it.end, html: (t) => `<mark style="background:${MARK_COLORS[k % MARK_COLORS.length]}">${esc(t)}</mark>` }));
    for (let i = v.indexOf(SLOT); i >= 0; i = v.indexOf(SLOT, i + 1)) spans.push({ start: i, end: i + 1, html: (t) => `<span class="lfi-slot">${esc(t)}</span>` });
    spans.sort((a, b) => a.start - b.start);
    let out = '', at = 0;
    for (const s of spans) { if (s.start < at) continue; out += esc(v.slice(at, s.start)) + s.html(v.slice(s.start, s.end)); at = s.end; }
    out += esc(v.slice(at)) + '​';
    mirror.innerHTML = `<div class="lfi-mirror-inner">${out}</div>`;
    syncScroll();
  }
  function syncScroll() { if (mirror?.firstChild) mirror.firstChild.style.transform = `translate(${-field.scrollLeft}px, ${-field.scrollTop}px)`; }
  function renderMini(formula) {
    if (!miniPreview) return;
    const raw = field.value;
    miniPreview.replaceChildren();
    miniTag.textContent = issues.length ? `⚠ ${issues.length}곳` : formula ? '✓ 수식' : '';
    miniTag.classList.toggle('bad', issues.length > 0);
    if (!raw.trim()) return;
    const font = opts.preview?.() || {};
    if (formula) {
      const svg = buildFormulaPreviewSvg(raw, { ...font, ignore });
      if (svg) { miniPreview.append(svg); return; }
    }
    const plain = document.createElement('span'); plain.className = 'lfi-inline-plain';
    plain.style.fontFamily = font.fontFamily || '';
    // 12-14: 보통 글 미리보기도 결과(renderText → fillSvgTextWithRomanRuns)와 같은 규칙 — 수식 글꼴이면 문자는 기울임,
    // 숫자는 정자(「2m」). 예전에는 글꼴 이름만 줘 「2m」 전체가 정체로 보였다.
    plain.style.fontStyle = resolveTextFontStyle({ fontFamily: font.fontFamily, italic: font.italic });
    if (font.fontWeight) plain.style.fontWeight = font.fontWeight;
    if (issues.length) fillMarkedPlain(plain, raw, issues); else fillHtmlTextWithRomanRuns(plain, raw);
    miniPreview.append(plain);
  }
  function placeBox() {
    if (!box || !opts.anchor) return;
    const a = opts.anchor(), host = box.offsetParent || box.parentElement;
    if (!a || !host) return;
    const hr = host.getBoundingClientRect();
    // anchor는 입력 칸과 (있으면) 고치는 라벨을 함께 감싼 상자다 — 아래에 자리가 없으면 그 위로, 위에도 없으면 옆으로.
    // 1.7.3(사용자 11-29): 아래가 모자라 위로 올릴 때 라벨을 덮었다.
    const right = (a.right ?? a.left) - hr.left, W = box.offsetWidth, H = box.offsetHeight;
    let left = a.left - hr.left, top = a.bottom - hr.top + 10;
    if (top + H > host.clientHeight - 4) {
      const above = a.top - hr.top - H - 10;
      if (above >= 4) top = above;
      else {
        top = Math.max(4, Math.min(host.clientHeight - H - 4, a.top - hr.top));
        left = right + 10 + W <= host.clientWidth - 4 ? right + 10 : a.left - hr.left - W - 10;
      }
    }
    left = Math.max(4, Math.min(host.clientWidth - W - 4, left));
    box.style.left = left + 'px'; box.style.top = top + 'px';
  }

  function refresh() {
    const raw = field.value;
    const enabled = formulaEnabled();
    const result = enabled ? toFormulaSource(raw, { ignore }) : { issues: [] };
    // 한글 문장(수식 낱말 없음)에는 낱말 알림을 내지 않는다 — 괄호 알림만.
    issues = (result.issues || []).filter(it => it.kind === 'open' || it.kind === 'close' || isFormulaInput(raw) || /^[\x20-\x7e]*$/.test(raw));
    if (session && !raw) session = null;
    const formula = enabled && isFormulaInput(raw);
    renderHint(formula);
    renderWarns();
    renderMirror();
    renderMini(formula);
    placeBox();
    opts.onRefresh?.({ issues, formula });
  }

  // Tab / ⇧Tab: 다음·앞 빈칸. 빈칸이 없으면 틀 밖으로(끝으로).
  function onKey(e) {
    if (e.target !== field || e.key !== 'Tab' || e.isComposing || e.keyCode === 229) {
      if (e.key === 'Escape') { document.querySelector('.lfi-more')?.remove(); closeHelp(); }
      return;
    }
    const v = field.value;
    if (!session && !v.includes(SLOT)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.shiftKey) {
      const i = v.lastIndexOf(SLOT, Math.max(0, (field.selectionStart ?? 0) - 1));
      if (i >= 0) { field.setSelectionRange(i, i + 1); if (session) session.index = Math.max(1, session.index - 1); }
    } else {
      const i = v.indexOf(SLOT, field.selectionEnd ?? 0);
      if (i >= 0) { field.setSelectionRange(i, i + 1); if (session) session.index += 1; }
      else if (session) { const end = Math.max(0, v.length - session.endFromEnd); field.setSelectionRange(end, end); session = null; }
      else { const j = v.indexOf(SLOT); if (j >= 0) field.setSelectionRange(j, j + 1); }
    }
    refresh();
  }
  const keyHost = field.parentElement || field;
  keyHost.addEventListener('keydown', onKey, true);
  const onInput = () => refresh();
  field.addEventListener('input', onInput);
  field.addEventListener('scroll', syncScroll);
  // 글꼴 로딩이나 작업 칸 크기 변경 뒤에도 간단 편집기를 그림 안에 둔다.
  const resize = box && opts.simple && typeof ResizeObserver === 'function' ? new ResizeObserver(placeBox) : null;
  resize?.observe(box);
  if (box?.parentElement) resize?.observe(box.parentElement);
  refresh();

  return {
    el, refresh, insertTemplate, insertSymbol,
    get issues() { return issues; },
    get ignore() { return ignore; },
    previewSource: (raw) => formulaPreviewSource(raw, ignore),
    place: placeBox,
    destroy() {
      keyHost.removeEventListener('keydown', onKey, true);
      field.removeEventListener('input', onInput);
      field.removeEventListener('scroll', syncScroll);
      field.classList.remove('lfi-marking');
      resize?.disconnect();
      mirror?.remove(); box?.remove(); palette?.remove(); hint.remove(); warns.remove();
      document.querySelector('.lfi-more')?.remove(); closeHelp();
    },
  };
}
