// 12-14(시안 5E-개편비교.html 「한글과 캔버스」): 떠 있는 도구 줄의 「⋯」을 나눈다.
//  · 사진 가져오기(단추 하나, ⌘⇧O 그대로) · 정렬 ▾(물체 정렬 여섯, W·H·⇧W·⇧H·⌃⌥W·⌃⌥H 그대로)
//  · 가로쓰기 ▾ · 가로 정렬 ▾ · 세로 정렬 ▾ — 고른 글자 객체의 쓰기 방향·기준점 정렬(js/text-layout.js).
//    글자를 고르지 않았으면 「새 글자」 기본값으로 저장한다(다음에 T로 찍는 글자부터).
// 단축키는 진짜 단추(왼쪽 칸 #chooser-align · 파일 메뉴)에 걸린 그대로 — 여기서는 눌러 주기만 한다.
import { state } from './state.js?v=1.7.0-four-session-integration';
import { jsonClone } from './json-clone.js?v=1.7.0-four-session-integration';
import { resolveTextWidthScale } from './state.js?v=1.7.0-four-session-integration';
import { hasLabelTypography } from './ai-label-typography.js?v=1.7.0-four-session-integration';
import {
  TEXT_ALIGNS, TEXT_VALIGNS, TEXT_WRITINGS, writingOf, alignOf, valignOf,
  relayoutText, loadTextLayoutDefaults, saveTextLayoutDefaults,
} from './text-layout.js?v=1.8.0-1214-text-layout';

const svg = (body) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  horizontal: svg('<path d="M3.5 6.5h13M3.5 10h13M3.5 13.5h8"/><path d="m14 12 2.5 1.5L14 15"/>'),
  vertical: svg('<path d="M6.5 3.5v13M10 3.5v13M13.5 3.5v8"/><path d="m12 14 1.5 2.5L15 14"/>'),
  left: svg('<path d="M3.5 5h13M3.5 8.5h8M3.5 12h13M3.5 15.5h8"/>'),
  center: svg('<path d="M3.5 5h13M6 8.5h8M3.5 12h13M6 15.5h8"/>'),
  right: svg('<path d="M3.5 5h13M8.5 8.5h8M3.5 12h13M8.5 15.5h8"/>'),
  top: svg('<path d="M3.5 3.5h13"/><rect x="6" y="6" width="8" height="5" rx=".8"/>'),
  middle: svg('<path d="M3.5 10h2.5M14 10h2.5"/><rect x="6" y="7.5" width="8" height="5" rx=".8"/>'),
  bottom: svg('<path d="M3.5 16.5h13"/><rect x="6" y="9" width="8" height="5" rx=".8"/>'),
};
const NAMES = {
  horizontal: '가로쓰기', vertical: '세로쓰기',
  left: '왼쪽', center: '가운데', right: '오른쪽',
  top: '위', middle: '가운데', bottom: '아래',
};
// [단추 id, 바꿀 칸, 단추 이름, 고를 값들]
export const TEXT_LAYOUT_CONTROLS = Object.freeze([
  ['image-dock-writing', 'writing', '쓰기 방향', TEXT_WRITINGS],
  ['image-dock-halign', 'align', '가로 정렬', TEXT_ALIGNS],
  ['image-dock-valign', 'valign', '세로 정렬', TEXT_VALIGNS],
]);

const iconEl = (doc, key) => { const t = doc.createElement('template'); t.innerHTML = ICONS[key]; return t.content.firstElementChild; };
const valueOf = (field, obj) => (field === 'writing' ? writingOf(obj) : field === 'align' ? alignOf(obj) : valignOf(obj));

/** 고른 것 가운데 배치를 바꿀 수 있는 글자 객체(AI 라벨 서식 글자는 제 배치 규칙이 따로 있어 뺀다). */
export function textLayoutTargets(s = state.get()) {
  const ids = new Set(s.selectedIds || []);
  return (s.objects || []).filter(o => ids.has(o.id) && o.type === 'text' && !o.locked && !hasLabelTypography(o));
}

function measuredWidth(doc, obj) {
  if (writingOf(obj) === 'vertical') return null;
  try { return doc.querySelector(`#scene [data-id="${CSS.escape(obj.id)}"]`)?.getBBox().width || null; } catch { return null; }
}

/** 고른 글자에 배치를 적용한다(실행 취소 한 칸). 고른 글자가 없으면 새 글자 기본값을 바꾼다. */
export function applyTextLayout(field, value, doc = document) {
  const targets = textLayoutTargets();
  if (!targets.length) {
    const d = loadTextLayoutDefaults();
    d[field] = value;
    saveTextLayoutDefaults(d);
    return { applied: 0, defaults: d };
  }
  const patches = new Map(targets.map(o => [o.id, relayoutText(o, { [field]: value }, { measuredWidth: measuredWidth(doc, o), widthScale: resolveTextWidthScale(o) })]));
  const changed = targets.filter(o => { const p = patches.get(o.id); return p.x !== o.x || p.y !== o.y || ['textOrient', 'textAlign', 'textVAlign'].some(k => p[k] !== o[k]); });
  if (!changed.length) return { applied: 0 };
  const snap = jsonClone(state.get().objects);
  state.update(s => {
    for (const o of s.objects) {
      const p = patches.get(o.id);
      if (!p) continue;
      o.x = p.x; o.y = p.y;
      for (const k of ['textOrient', 'textAlign', 'textVAlign']) { if (p[k]) o[k] = p[k]; else delete o[k]; }
    }
    s.undoStack.push(snap);
    s.redoStack = [];
  });
  return { applied: changed.length };
}

/** 도구 줄의 사진·정렬·글자 배치 단추를 잇는다. api = image-dock.js의 { openMenu, itemRow, closeMenu }. */
export function initDockTextLayout(doc, api, { photoSel, arrangeRows }) {
  const photo = doc.getElementById('image-dock-photo');
  photo?.addEventListener('click', () => { api.closeMenu(); doc.querySelector(photoSel)?.click(); });
  const arrange = doc.getElementById('image-dock-arrange');
  arrange?.addEventListener('click', () => api.openMenu(arrange, arrangeRows()));

  const buttons = [];
  for (const [id, field, label, values] of TEXT_LAYOUT_CONTROLS) {
    const btn = doc.getElementById(id);
    if (!btn) continue;
    buttons.push({ btn, field, label });
    btn.addEventListener('click', () => {
      const current = currentValue(field);
      api.openMenu(btn, values.map(value => {
        const row = api.itemRow(null, { name: NAMES[value], key: '', icon: iconEl(doc, value), onPick: () => { applyTextLayout(field, value, doc); sync(); } });
        row.dataset.textLayout = value;
        if (value === current) { row.classList.add('is-active'); row.setAttribute('aria-checked', 'true'); }
        row.setAttribute('role', 'menuitemradio');
        return row;
      }));
    });
  }
  function currentValue(field) {
    const targets = textLayoutTargets();
    if (targets.length) {
      const vals = new Set(targets.map(o => valueOf(field, o)));
      return vals.size === 1 ? [...vals][0] : null; // 섞여 있으면 고른 표시 없음
    }
    const d = loadTextLayoutDefaults();
    if (field === 'writing') return d.writing;
    return d[field] || valueOf(field, { type: 'text', textOrient: d.writing === 'vertical' ? 'vertical' : undefined });
  }
  function sync() {
    const n = textLayoutTargets().length;
    const scope = n ? `고른 글자 ${n}개` : '새 글자 기본';
    for (const { btn, field, label } of buttons) {
      const v = currentValue(field);
      const face = v || (field === 'writing' ? 'horizontal' : field === 'align' ? 'left' : 'top');
      const sig = `${face}|${v ? 1 : 0}|${scope}`;
      if (btn.dataset.sig === sig) continue;
      btn.dataset.sig = sig;
      const ico = btn.querySelector('.dock-pick-ico');
      ico?.replaceChildren(iconEl(doc, face));
      btn.dataset.value = v || 'mixed';
      // 이름은 지금 값(가로쓰기 ▾처럼) — 시안 그대로 단추 이름이 곧 지금 상태.
      const name = field === 'writing' ? NAMES[face] : `${label} ${v ? NAMES[face] : '섞임'}`;
      btn.setAttribute('aria-label', `${name} — ${scope}`);
      btn.title = `${name} ▾ — ${scope}${n ? '' : '(고른 글자가 없으면 다음 글자부터)'}`;
    }
  }
  state.subscribe(sync);
  sync();
  return { sync };
}
