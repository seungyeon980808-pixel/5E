// 11-29: 글꼴 — 글자 입력 창의 글꼴 고르기(attachFontPicker)와 설정 「기본 글꼴」 창(openFontDefaults).
// 기본 글꼴은 이 컴퓨터에만 저장한다(localStorage '5e.fontDefaults'). 바꾼 글꼴은 새로 만드는 글자·라벨부터 쓰고, 이미 만든 것은 그대로.
// 이 컴퓨터에 없는 글꼴도 고를 수 있다 — 화면은 비슷한 글꼴로 그리고, 저장·한글 파일에는 원래 이름이 맨 앞에 남는다(fontStackFor).
import { EQUATION_FONT_FAMILY, OBJECT_LABEL_TEXT_FONT_FAMILY, HWP_KOREAN_FONTS } from './state.js?v=1.7.0-four-session-integration';
import { loadSpaceActionStyle, markSpaceAction } from './library/space-action.js?v=1.7.0-four-session-integration';

export const FONT_DEFAULTS_KEY = '5e.fontDefaults';
// 5E 한글 기본 글꼴은 돋움(TEXT_FONT_FAMILY·사용 설명서). 1.7.3 시안 4 인수인계 때 굴림으로 잘못 들어갔던 것을 바로잡음(사용자 11-29).
export const FACTORY_FONT_DEFAULTS = { labelKo: '돋움', labelLatin: 'Latin Modern Roman', formula: 'hwp-eq', graph: '돋움', examBody: 'form' };
const SANS_SUB = '"Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
const SERIF_SUB = '"AppleMyungjo", "Noto Serif KR", "Batang", serif';

function ensureStyle() {
  if (document.querySelector('link[data-lfi-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = '/preview/css/label-formula-input.css?v=1.7.3-1129'; link.dataset.lfiStyle = '';
  document.head.appendChild(link);
}

// 글꼴 이름 → CSS 글꼴 줄. 원래 이름(한글·영문)이 맨 앞, 없을 때 쓸 비슷한 글꼴이 뒤.
export function fontStackFor(name) {
  const known = HWP_KOREAN_FONTS.find(f => f.name === name);
  if (known) return known.css;
  const q = (n) => /^[\w-]+$/.test(n) ? n : `"${String(n).replace(/"/g, '')}"`;
  return `${q(name)}, ${/명조|바탕|Myeong|Batang|serif|Times|Mincho/i.test(name) ? SERIF_SUB : SANS_SUB}`;
}
// CSS 글꼴 줄의 맨 앞 이름(저장된 글꼴의 원래 이름)
export function primaryFontName(css) { return String(css || '').split(',')[0].trim().replace(/^['"]|['"]$/g, ''); }

// 이 컴퓨터에 있는지 — 캔버스로 너비를 재어 기본 글꼴과 다르면 있다고 본다(Safari도 된다).
const availCache = new Map();
let measureCtx = null;
export function isFontAvailable(name) {
  if (availCache.has(name)) return availCache.get(name);
  const known = HWP_KOREAN_FONTS.find(f => f.name === name);
  const names = known ? known.names : [name];
  measureCtx ||= document.createElement('canvas').getContext('2d');
  const sample = '가나다라마바사 AaBbWwIi 0123';
  let ok = false;
  for (const base of ['monospace', 'serif', 'sans-serif']) {
    measureCtx.font = `40px ${base}`; const w0 = measureCtx.measureText(sample).width;
    for (const n of names) { measureCtx.font = `40px "${n}", ${base}`; if (Math.abs(measureCtx.measureText(sample).width - w0) > 0.5) { ok = true; break; } }
    if (ok) break;
  }
  availCache.set(name, ok);
  return ok;
}

// 이 컴퓨터의 글꼴 이름 목록(queryLocalFonts가 되는 곳만 — Chrome·Electron). 안 되면 null.
let localFamilies = null;
export async function loadLocalFamilies() {
  if (localFamilies) return localFamilies;
  if (typeof window.queryLocalFonts !== 'function') return null;
  try {
    const fonts = await window.queryLocalFonts();
    localFamilies = [...new Set(fonts.map(f => f.family))].sort((a, b) => a.localeCompare(b, 'ko'));
    return localFamilies;
  } catch { return null; }
}

export function getFontDefaults() {
  try {
    const saved = JSON.parse(localStorage.getItem(FONT_DEFAULTS_KEY) || 'null');
    return { ...FACTORY_FONT_DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
  } catch { return { ...FACTORY_FONT_DEFAULTS }; }
}
// 일반 영문 이름과 물리량은 같은 모양이라도 기울임·숫자 처리 방식이 다르다.
export function labelLatinStack(defaults = getFontDefaults()) {
  const name = defaults.labelLatin;
  if (!name || name === 'Latin Modern Roman') return OBJECT_LABEL_TEXT_FONT_FAMILY;
  return fontStackFor(name === 'same' ? defaults.labelKo : name);
}
export function hasSavedFontDefaults() { try { return !!localStorage.getItem(FONT_DEFAULTS_KEY); } catch { return false; } }
function saveFontDefaults(value) { try { localStorage.setItem(FONT_DEFAULTS_KEY, JSON.stringify(value)); } catch {} }
// 새 라벨·글자의 글꼴 줄. 저장한 기본 글꼴이 없어도 공장 기본을 돌려준다 — 저장 여부는 hasSavedFontDefaults()로 본다.
// 저장하지 않아도 처음 기본은 돋움(FACTORY_FONT_DEFAULTS) — 사람마다 설정에서 바꾼다.
export function getSavedLabelFont() { return fontStackFor(getFontDefaults().labelKo); }
export function getSavedGraphFont() { return hasSavedFontDefaults() ? fontStackFor(getFontDefaults().graph) : null; }

/* ── 글꼴 고르기: 기존 <select>는 그대로 두고(키보드·검사용), 누르면 찾기 칸이 있는 목록을 띄운다. ── */
let openPop = null;
function closePop() { openPop?.remove(); openPop = null; }
export function attachFontPicker(select, { onPick } = {}) {
  ensureStyle();
  const open = (e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    if (openPop) { closePop(); return; }
    showPicker(select, onPick);
  };
  select.addEventListener('mousedown', open);
  select.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowDown' && e.altKey)) && !openPop) { open(e); }
  });
  return { close: closePop };
}
function choose(select, css, label, onPick) {
  if (![...select.options].some(o => o.value === css)) select.add(new Option(label, css));
  select.value = css;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  onPick?.(css);
}
async function showPicker(select, onPick) {
  const pop = document.createElement('div');
  pop.className = 'fx-pop'; pop.setAttribute('role', 'listbox'); pop.setAttribute('aria-label', '글꼴 고르기');
  pop.addEventListener('mousedown', (e) => e.stopPropagation());
  pop.addEventListener('pointerdown', (e) => e.stopPropagation());
  const search = document.createElement('input');
  search.type = 'search'; search.className = 'fx-search'; search.placeholder = '⌕ 글꼴 찾기'; search.setAttribute('aria-label', '글꼴 찾기');
  const list = document.createElement('div');
  pop.append(search, list);
  document.body.appendChild(pop);
  openPop = pop;
  const r = select.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(window.innerWidth - 308, r.left)) + 'px';
  // 고르는 칸은 가리지 않는다 — 늘 칸 바로 아래에 열고, 넘치면 목록 안에서 굴린다(f1).
  const placeY = () => {
    const room = window.innerHeight - r.bottom - 12;
    const above = room < 240 && r.top > room;
    pop.style.maxHeight = Math.max(160, above ? r.top - 12 : room) + 'px';
    pop.style.top = (above ? Math.max(8, r.top - 4 - pop.offsetHeight) : r.bottom + 4) + 'px';
  };
  const defaults = getFontDefaults();
  const current = select.value;
  let all = null, showAll = false;
  const item = (name, css, { tag = '', missing = false, italic = false } = {}) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'fx-item' + (missing ? ' is-missing' : '') + (css === current ? ' is-current' : '');
    b.setAttribute('role', 'option');
    const n = document.createElement('span'); n.className = 'fx-name'; n.textContent = name; n.style.fontFamily = css; if (italic) n.style.fontStyle = 'italic';
    const side = document.createElement('span');
    if (tag) { const t = document.createElement('span'); t.className = 'fx-tag'; t.textContent = tag; side.append(t); }
    if (missing) { const m = document.createElement('small'); m.textContent = '이 컴퓨터에 없음 · 한글에서는 그대로'; side.append(m); }
    b.append(n, side);
    b.addEventListener('click', () => { closePop(); choose(select, css, name, onPick); select.focus(); });
    return b;
  };
  const cap = (t) => { const c = document.createElement('div'); c.className = 'fx-cap'; c.textContent = t; return c; };
  const render = () => {
    const q = search.value.trim().toLowerCase();
    const hit = (n) => !q || n.toLowerCase().includes(q);
    list.replaceChildren();
    const korean = HWP_KOREAN_FONTS.filter(f => hit(f.name) || f.names.some(hit));
    if (korean.length) {
      list.append(cap('자주 쓰는 한글 글꼴'));
      korean.forEach(f => list.append(item(f.name, f.css, { tag: f.name === defaults.labelKo ? '기본' : '', missing: !isFontAvailable(f.name) })));
    }
    if (hit('한글 수식') || hit('수식')) {
      list.append(document.createElement('hr'), cap('수식'));
      list.append(item('한글 수식', EQUATION_FONT_FAMILY, { tag: defaults.formula === 'hwp-eq' ? '기본' : '', italic: true }));
    }
    list.append(document.createElement('hr'));
    if (showAll || q) {
      // 5E에 있던 글꼴(라벨·명조·고딕 등)도 그대로 고를 수 있게 「모든 글꼴」 맨 앞에 둔다
      const own = [...select.options].filter(o => !HWP_KOREAN_FONTS.some(f => f.css === o.value) && o.value !== EQUATION_FONT_FAMILY && hit(o.textContent));
      if (own.length) { list.append(cap('5E 글꼴')); own.forEach(o => list.append(item(o.textContent, o.value))); }
      if (all) {
        const rest = all.filter(hit).slice(0, 400);
        if (rest.length) { list.append(cap('이 컴퓨터의 글꼴')); rest.forEach(name => list.append(item(name, fontStackFor(name)))); }
        else list.append(Object.assign(document.createElement('div'), { className: 'fx-empty', textContent: '찾는 글꼴이 없습니다.' }));
      } else if (showAll) list.append(Object.assign(document.createElement('div'), { className: 'fx-empty', textContent: '이 브라우저는 글꼴 목록을 알려 주지 않습니다. 이름을 그대로 쳐서 넣을 수 있습니다.' }));
      if (q && !(all || []).some(n => n.toLowerCase() === q) && !HWP_KOREAN_FONTS.some(f => f.name.toLowerCase() === q)) {
        list.append(item(`「${search.value.trim()}」 그대로 쓰기`, fontStackFor(search.value.trim()), { missing: !isFontAvailable(search.value.trim()) }));
      }
    } else {
      const more = document.createElement('button'); more.type = 'button'; more.className = 'fx-item fx-all';
      more.innerHTML = `<span>모든 글꼴 보기…</span><small>${all?.length ? all.length + '개' : ''}</small>`;
      more.addEventListener('click', () => { showAll = true; render(); placeY(); });
      list.append(more);
    }
  };
  search.addEventListener('input', () => { render(); placeY(); });
  search.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); closePop(); select.focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); list.querySelector('.fx-item:not(.fx-all)')?.click(); }
  });
  render(); placeY();
  search.focus();
  const off = (e) => { if (openPop === pop && !pop.contains(e.target) && e.target !== select) { closePop(); document.removeEventListener('pointerdown', off, true); } };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  // 글꼴 목록은 고르는 손짓(누르기) 안에서만 물을 수 있다.
  all = await loadLocalFamilies();
  if (openPop !== pop) return;
  if (all?.length) search.placeholder = `⌕ 글꼴 찾기 (이 컴퓨터에 있는 글꼴 ${all.length}개)`;
  render(); placeY();
}

/* ── 설정 「기본 글꼴」 창 ── */
const ROWS = [
  { key: 'labelKo', title: '라벨 · 한글', sub: '그림 라벨·지시선 라벨', sample: '물체 A' },
  { key: 'labelLatin', title: '라벨 · 영문·숫자', sub: '같게 두면 한글 글꼴을 씀', sample: 'm = 2 kg' },
  { key: 'formula', title: '수식', sub: '라벨·축 이름 속 수식', sample: 'v = at' },
  { key: 'graph', title: '그래프 글자', sub: '눈금 숫자·축 이름', sample: '0  10  20' },
  { key: 'examBody', title: '시험지 본문', sub: '5E_exam·5E_hwp 문항 글', sample: '그림과 같이' },
];
function rowOptions(key) {
  const fonts = HWP_KOREAN_FONTS.map(f => [f.name, f.name + (isFontAvailable(f.name) ? '' : ' (이 컴퓨터에 없음)')]);
  if (key === 'labelLatin') return [['Latin Modern Roman', 'Latin Modern Roman'], ['same', '한글 글꼴과 같게'], ['Times New Roman', 'Times New Roman'], ['Arial', 'Arial'], ...fonts];
  if (key === 'formula') return [['hwp-eq', '한글 수식'], ['same', '라벨 글꼴과 같게']];
  if (key === 'examBody') return [['form', '양식 글꼴 그대로'], ...fonts];
  return fonts;
}
function previewCss(key, value, all) {
  if (key === 'labelLatin') return labelLatinStack(all);
  if (key === 'formula') return value === 'hwp-eq' ? EQUATION_FONT_FAMILY : fontStackFor(all.labelKo);
  if (value === 'same') return fontStackFor(all.labelKo);
  if (value === 'form') return fontStackFor('함초롬바탕');
  return fontStackFor(value);
}
export function openFontDefaults() {
  ensureStyle(); loadSpaceActionStyle();
  document.querySelector('.fx-set-back')?.remove();
  const state = getFontDefaults();
  const back = document.createElement('div');
  back.className = 'fx-set-back';
  back.innerHTML = `<div class="fx-set" role="dialog" aria-modal="true" aria-labelledby="fx-set-title">
    <div class="fx-set-h"><b id="fx-set-title">기본 글꼴</b><span>설정 · 이 컴퓨터에 저장</span></div>
    <div class="fx-set-b">${ROWS.map(r => `<div class="fx-row" data-font-row="${r.key}"><span>${r.title}<small>${r.sub}</small></span><select aria-label="${r.title} 기본 글꼴" data-font-default="${r.key}"></select><span class="fx-pv">${r.key === 'formula' ? '<i>v</i> = <i>at</i>' : r.sample}</span></div>`).join('')}
      <div class="fx-note">바꾼 글꼴은 새로 만드는 것부터 씁니다. 이미 만든 그림은 그대로입니다.<br>이 컴퓨터에 없는 글꼴은 비슷한 글꼴로 보이고, 한글로 보낼 때는 원래 이름이 들어갑니다.</div></div>
    <div class="fx-set-f"><button type="button" class="fx-btn" data-font-reset>처음 값으로</button><button type="button" class="fx-btn" data-font-cancel>취소 <kbd class="ui-kbd-hint">Esc</kbd></button><button type="button" class="fx-btn primary" data-font-save>저장 <kbd class="ui-kbd-hint">↩</kbd></button></div></div>`;
  const paint = () => {
    for (const r of ROWS) {
      const sel = back.querySelector(`[data-font-default="${r.key}"]`);
      if (!sel.options.length) rowOptions(r.key).forEach(([v, t]) => sel.add(new Option(t, v)));
      if (![...sel.options].some(o => o.value === state[r.key])) sel.add(new Option(state[r.key], state[r.key]));
      sel.value = state[r.key];
      sel.style.fontFamily = previewCss(r.key, state[r.key], state);
      back.querySelector(`[data-font-row="${r.key}"] .fx-pv`).style.fontFamily = previewCss(r.key, state[r.key], state);
    }
  };
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); };
  const save = () => { saveFontDefaults(state); close(); };
  const onKey = (e) => {
    if (!back.isConnected) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); save(); }
  };
  back.addEventListener('change', (e) => { const k = e.target.dataset.fontDefault; if (k) { state[k] = e.target.value; paint(); } });
  back.querySelector('[data-font-reset]').addEventListener('click', () => { Object.assign(state, FACTORY_FONT_DEFAULTS); paint(); });
  back.querySelector('[data-font-cancel]').addEventListener('click', close);
  back.querySelector('[data-font-save]').addEventListener('click', save);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(back);
  paint();
  markSpaceAction(back, back.querySelector('[data-font-save]'));
  back.querySelector('[data-font-save]').focus({ preventScroll: true });
  return { close };
}
