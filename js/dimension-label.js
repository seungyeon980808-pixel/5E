import { UNIT } from './mark-typography.js?v=1.7.0-four-session-integration';
/* Dimension-v2 labels: detached, origin-centred SVG, all metrics in mm. */
import { measureFormula, renderFormula } from './formula.js?v=1.7.0-four-session-integration';
import { toFormulaSource } from './eq/label-grammar.js?v=1.7.0-four-session-integration';
import { EQUATION_FONT_FAMILY, TEXT_FONT_FAMILY } from './state.js?v=1.7.0-four-session-integration';

const NS = 'http://www.w3.org/2000/svg';
const KO = /[가-힣ᄀ-ᇿ㄰-㆏]/;
const group = () => document.createElementNS(NS, 'g');

// Balanced groups keep scripts/fractions together; incomplete formatting stays
// visible while the user types, rather than swallowing the rest of the label.
function closingBrace(s, start) {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{') depth++;
    if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

function runs(s, mode = 'auto', depth = 0, hwp = false) {
  if (depth > 16) return [{ text: s, mode }];
  const out = [];
  const put = (text, kind) => {
    if (!text) return;
    if (out.at(-1)?.mode === kind) out.at(-1).text += text;
    else out.push({ text, mode: kind });
  };
  for (let i = 0; i < s.length;) {
    const directive = /^\{(정자|기울임|한글):/.exec(s.slice(i));
    const end = s[i] === '{' ? closingBrace(s, i) : -1;
    if (directive && end >= 0) {
      out.push(...runs(s.slice(i + directive[0].length, end),
        { 정자: 'upright', 기울임: 'italic', 한글: 'ko' }[directive[1]], depth + 1, hwp));
      i = end + 1;
    } else if (end >= 0) {
      put(s.slice(i, end + 1), mode); i = end + 1;
    } else if (KO.test(s[i]) && mode !== 'ko') {
      let j = i + 1;
      while (j < s.length && (KO.test(s[j]) || /\s/.test(s[j]))) j++;
      put(s.slice(i, j), 'ko'); i = j;
    } else {
      // A unit after a number/space or inside parentheses is upright. A lone
      // m remains a variable; explicit user formatting always takes precedence.
      const word = /^[A-Za-zΩ°]+[²³]?/.exec(s.slice(i));
      if (mode === 'auto' && word && UNIT.test(word[0]) &&
          i > 0 && !(hwp && word[0] === 'm' && /\d/.test(s[i-1])) && /(?:\d\s*|\(\s*)$/.test(s.slice(0, i))) {
        put(word[0], 'upright'); i += word[0].length;
      } else { put(s[i], mode); i++; }
    }
  }
  return out;
}

/** Return {el: SVG g, w: mm, h: mm}; input objects are never mutated.
 * text overrides dimensionLabel (including an intentional empty string).
 * The dimension renderer owns dimMeasure, placement and rotation.
 */
export function dimensionLabel(obj = {}, text = obj.dimensionLabel ?? 'L') {
  const el = group();
  const size = Number(obj.dimensionLabelSize);
  const F = Number.isFinite(size) && size > 0 ? size : 3.4;
  const weight = obj.fontWeight || 'normal';
  const color = obj.color || obj.stroke || '#0d1117';
  let spaceContext;
  let w = 0, ascent = 0, descent = 0;
  for (const run of runs(String(text ?? ''), 'auto', 0, obj.markFont === 'hwp')) {
    const family = obj.fontFamily || (run.mode === 'ko' ? TEXT_FONT_FAMILY : EQUATION_FONT_FAMILY);
    const upright = run.mode === 'upright' || run.mode === 'ko';
    const style = upright ? 'normal' : 'italic';
    // Preserve spaces at style boundaries; formula layout trims trailing spaces.
    const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text);
    const space = value => {
      if (!value) return;
      spaceContext ||= document.createElement('canvas').getContext('2d');
      spaceContext.font = `${style} ${weight} ${F}px ${family}`;
      w += spaceContext.measureText(value).width;
    };
    space(lead);
    if (!core) continue;
    // Slash shorthand is a stacked fraction in math runs, but stays a slash
    // in explicitly upright units such as {정자:m/s}.
    const source = toFormulaSource(upright ? core : core.replace(/\//g, ' over ')).source;
    const hint = { family, weight, style, forceUpright: upright, markFont: obj.markFont };
    const m = measureFormula(source, F, hint);
    const child = renderFormula({ source, x: w, y: -m.ascent, fontSize: F,
      fontFamily: family, fontWeight: weight, fontStyle: style,
      forceUpright: upright, markFont: obj.markFont, halo: false });
    child.querySelectorAll('rect[fill="transparent"]').forEach(n => n.remove());
    child.querySelectorAll('text, tspan, line, path').forEach(n => {
      if (n.hasAttribute('fill') && n.getAttribute('fill') !== 'none') n.setAttribute('fill', color);
      if (n.hasAttribute('stroke') && n.getAttribute('stroke') !== 'none') n.setAttribute('stroke', color);
    });
    el.appendChild(child);
    w += m.w;
    ascent = Math.max(ascent, m.ascent);
    descent = Math.max(descent, m.descent);
    space(tail);
  }
  const h = ascent + descent;
  const content = group();
  while (el.firstChild) content.appendChild(el.firstChild);
  content.setAttribute('transform', `translate(${-w / 2} ${(ascent - descent) / 2})`);
  el.appendChild(content);
  return { el, w, h };
}
