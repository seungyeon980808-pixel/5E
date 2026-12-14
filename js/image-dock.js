// 1.8.0 개편(태그 5·6·24·10, 시안 개편.html 2절 안 A): 캔버스 아래 가운데 떠 있는 도구 줄 하나.
//  · 묶음 여섯: 선택▾ · 지우개▾ | 글자▾ · 선▾ · 도형▾ · 각도▾. 단추를 누르면 그 묶음에서 마지막에 쓴 도구(단추 얼굴)를 켜고,
//    ◢를 누르거나 길게 누르면(또는 ↑·↓) 묶음 메뉴가 위로 펼쳐진다(Figma 방식).
//  · 묶음 안 칸은 왼쪽 칸(Lite 화면 · 좁은 화면 서랍)의 진짜 도구 단추를 대신 눌러 준다 — 도구 켜기·단축키·고른 표시는
//    tools.js·templates.js가 하던 그대로(graphite-shell.js 접힌 줄과 같은 방법). 단축키(V·R·O·S·…)는 묶여도 바로 먹는다.
//  · 그 뒤 핵심 셋(오브젝트 ⌘F · 그래프 ⌥G · AI 이미지 ⌥I)은 index.html의 진짜 단추. 그 뒤 사진 가져오기 · 정렬 ▾ | 가로쓰기 ▾ · 가로 정렬 ▾ · 세로 정렬 ▾(12-14).
import { IMAGE_SHORTCUTS, formatShortcut } from './shortcut-table.js?v=1.7.0-four-session-integration';
import { toolHintText } from './tool-hint.js?v=1.7.0-four-session-integration';
import { registerEscapeLayer } from './escape-layers.js?v=1.7.0-four-session-integration';
import { initDockTextLayout } from './image-dock-text-layout.js?v=1.8.0-1214-text-layout';

const T = sel => `#tool-list .tool-btn${sel}`;
// [묶음 id, 이름, [진짜 단추 선택자, 도구 이름(안내 글 찾기)]...]
export const DOCK_GROUPS = [
  ['select', '선택', [[T('[data-tool="V"]'), 'V'], [T('[data-tool="rotate"]'), 'rotate']]],
  ['erase', '지우개 · 자르기', [[T('[data-tool="ERASE"]'), 'ERASE'], ['#tool-crop', 'CROP']]],
  null,
  ['text', '글자', [['#chooser-text [data-tool="T"]', 'T'], ['#chooser-text [data-symbol="labeler"]', 'LABELER']]],
  ['line', '선', [['#chooser-line [data-line-tool="L"]', 'L'], ['#chooser-line [data-symbol="arrowline"]'], [T('[data-symbol="lengthline"]')], [T('[data-tool="P"]'), 'P']]],
  ['shape', '도형', [[T('[data-tool="RECT"]'), 'RECT'], [T('[data-tool="O"]'), 'O'], [T('[data-tool="Y"]'), 'Y'], [T('[data-tool="C"]'), 'C'], [T('[data-tool="F"]'), 'F'], [T('[data-symbol="node"]')]]],
  ['angle', '각도', [['#chooser-angle [data-symbol="anglearc"]'], ['#chooser-angle [data-symbol="rightangle"]']]],
];
// 12-14: 「⋯」을 나눴다 — 사진 가져오기(끌어 놓기로도 됨)는 단추 하나, 정렬(속성 칸 정렬과 같은 일, W·H·⇧W·⇧H·⌃⌥W·⌃⌥H)은 「정렬 ▾」 메뉴.
export const DOCK_PHOTO = ['.file-submenu-item[data-mode="single-page"]', '사진 가져오기', 'Mod+Shift+O'];
export const DOCK_ARRANGE = ['align-y', 'align-x', 'even-x', 'even-y', 'tight-x', 'tight-y'].map(cmd => [`#chooser-align [data-arrange-cmd="${cmd}"]`]);
// 대조표(검사)용: 도구 줄 묶음 밖에서 닿는 진짜 단추 전부.
export const DOCK_MORE = [DOCK_PHOTO, null, ...DOCK_ARRANGE];
const FACE_KEY = '5e.image.dockFaces';
const PHOTO_ICON = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="14" height="11" rx="1.5"/><circle cx="7.5" cy="8.5" r="1.3"/><path d="m3.5 14 4-4 3 3 2-2 4 4"/></svg>';

const stripKey = t => String(t || '').replace(/\s*[(（][^()（）]*[)）]\s*$/, '').replace(/\s*—.*$/, '').trim();
const nameOf = el => el.querySelector('.chooser-txt b')?.textContent.trim() || stripKey(el.dataset.scName || el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent);
const iconOf = el => el.querySelector('.chooser-ico svg, kbd svg, svg');
const keyOf = (el, fallback) => {
  const hit = IMAGE_SHORTCUTS.find(([sel]) => { try { return el.matches(sel); } catch { return false; } });
  const spec = hit?.[1] || fallback;
  return spec ? formatShortcut(spec) : '';
};

export function initImageDock(doc = document) {
  const dock = doc.getElementById('image-dock');
  const host = dock?.querySelector('[data-dock-groups]');
  if (!dock || !host || host.childElementCount) return null;
  let faces = {};
  try { faces = JSON.parse(localStorage.getItem(FACE_KEY) || '{}') || {}; } catch { faces = {}; }
  const saveFaces = () => { try { localStorage.setItem(FACE_KEY, JSON.stringify(faces)); } catch { /* 저장 못 해도 이번 화면은 됨 */ } };

  // 펼침 메뉴 하나(묶음·⋯ 함께 씀). body에 붙여 캔버스 칸에 잘리지 않게.
  const menu = doc.createElement('div');
  menu.className = 'dock-menu'; menu.setAttribute('role', 'menu'); menu.hidden = true;
  doc.body.append(menu);
  let openFor = null;
  const closeMenu = () => {
    if (menu.hidden) return;
    menu.hidden = true; menu.replaceChildren();
    openFor?.setAttribute('aria-expanded', 'false'); openFor?.classList.remove('is-open');
    openFor = null;
  };
  registerEscapeLayer(menu, () => { const back = openFor; closeMenu(); back?.focus(); return true; });

  const groups = [];
  const itemRow = (real, { name, key, icon, onPick }) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'dock-mi'; b.setAttribute('role', 'menuitem');
    b.innerHTML = `<span class="dock-mi-ico"></span><span class="dock-mi-t"></span><kbd class="dock-mi-k"></kbd>`;
    if (icon) b.firstElementChild.append(icon.cloneNode(true)); else b.firstElementChild.innerHTML = PHOTO_ICON;
    b.children[1].textContent = name; b.children[2].textContent = key || '';
    if (real?.classList.contains('is-active')) b.classList.add('is-active');
    b.addEventListener('click', () => { closeMenu(); onPick(); });
    return b;
  };
  const openMenu = (button, rows) => {
    if (openFor === button) { closeMenu(); return; }
    closeMenu();
    menu.replaceChildren(...rows);
    menu.hidden = false; openFor = button;
    button.setAttribute('aria-expanded', 'true'); button.classList.add('is-open');
    const zoom = Number.parseFloat(getComputedStyle(doc.body).zoom) || 1;
    const r = button.getBoundingClientRect(), d = dock.getBoundingClientRect(), m = menu.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left), window.innerWidth - m.width - 8);
    menu.style.left = `${Math.round(left / zoom)}px`;
    menu.style.top = `${Math.round(Math.max(8, d.top - m.height - 8) / zoom)}px`;
    menu.querySelector('.dock-mi.is-active, .dock-mi')?.focus({ preventScroll: true });
  };

  for (const def of DOCK_GROUPS) {
    if (!def) { const sep = doc.createElement('span'); sep.className = 'dock-sep'; sep.setAttribute('aria-hidden', 'true'); host.append(sep); continue; }
    const [id, label, list] = def;
    const items = list.map(([sel, tool]) => ({ sel, tool, el: doc.querySelector(sel) })).filter(item => item.el);
    if (!items.length) continue;
    const wrap = doc.createElement('span'); wrap.className = 'dock-group'; wrap.dataset.dockGroup = id;
    const btn = doc.createElement('button');
    btn.type = 'button'; btn.className = 'dock-btn dock-face'; btn.dataset.dockGroup = id;
    btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
    const caret = doc.createElement('button');
    caret.type = 'button'; caret.className = 'dock-caret'; caret.tabIndex = -1;
    caret.setAttribute('aria-label', `${label} 묶음 펼치기`); caret.title = `${label} — 묶음 펼치기`;
    wrap.append(btn, caret);
    host.append(wrap);
    const group = { id, label, items, btn, face: items.find(it => it.sel === faces[id]) || items[0] };
    groups.push(group);
    const rows = () => items.map(it => itemRow(it.el, { name: nameOf(it.el), key: keyOf(it.el), icon: iconOf(it.el), onPick: () => pick(group, it) }));
    btn.addEventListener('click', () => { if (btn.dataset.longPressed) { delete btn.dataset.longPressed; return; } closeMenu(); pick(group, group.face); });
    caret.addEventListener('click', e => { e.stopPropagation(); openMenu(btn, rows()); });
    btn.addEventListener('contextmenu', e => { e.preventDefault(); openMenu(btn, rows()); });
    btn.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); openMenu(btn, rows()); } });
    let timer = 0;
    btn.addEventListener('pointerdown', e => { if (e.button !== 0) return; timer = setTimeout(() => { btn.dataset.longPressed = '1'; openMenu(btn, rows()); }, 380); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, () => clearTimeout(timer));
  }
  const pick = (group, item) => {
    if (group.face !== item) { group.face = item; faces[group.id] = item.sel; saveFaces(); }
    item.el.click();
    sync();
  };

  // 12-14: 「⋯」을 나눴다 — 사진 가져오기(단추) · 정렬 ▾(메뉴) · 가로쓰기 ▾ · 가로 정렬 ▾ · 세로 정렬 ▾(image-dock-text-layout.js)
  const menuRows = defs => defs.map(def => {
    if (!def) { const sep = doc.createElement('div'); sep.className = 'dock-msep'; sep.setAttribute('role', 'separator'); return sep; }
    const [sel, name, spec] = def;
    const real = () => doc.querySelector(sel);
    const el = real();
    return itemRow(null, { name: name || (el ? nameOf(el) : sel), key: el ? keyOf(el, spec) : (spec ? formatShortcut(spec) : ''), icon: el && !name ? iconOf(el) : null, onPick: () => real()?.click() });
  });
  const photoBtn = doc.getElementById('image-dock-photo');
  if (photoBtn) { const k = formatShortcut(DOCK_PHOTO[2]); photoBtn.title = `${DOCK_PHOTO[1]} (${k}) — 끌어 놓기로도 됨`; photoBtn.setAttribute('aria-label', `${DOCK_PHOTO[1]} (${k})`); }
  initDockTextLayout(doc, { openMenu, itemRow, closeMenu }, { photoSel: DOCK_PHOTO[0], arrangeRows: () => menuRows(DOCK_ARRANGE) });

  doc.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !openFor?.closest('.dock-group, .dock-pick')?.contains(e.target)) closeMenu(); }, true);
  window.addEventListener('resize', closeMenu);

  // 단추 얼굴·고른 표시: 진짜 단추의 is-active를 따라간다(단축키로 골라도 얼굴이 바뀜).
  function sync() {
    for (const g of groups) {
      const active = g.items.find(it => it.el.classList.contains('is-active'));
      if (active && active !== g.face) { g.face = active; faces[g.id] = active.sel; saveFaces(); }
      const el = g.face.el, name = nameOf(el), key = keyOf(el), hint = toolHintText(g.face.tool);
      const icon = iconOf(el);
      const sig = `${g.face.sel}|${!!active}|${name}|${key}`;
      if (g.btn.dataset.sig === sig) continue;
      g.btn.dataset.sig = sig;
      g.btn.replaceChildren(...(icon ? [Object.assign(icon.cloneNode(true), {})] : []));
      g.btn.firstElementChild?.setAttribute('class', 'dock-ico');
      const tip = `${name}${key ? ` (${key})` : ''}${hint ? ` — ${hint}` : ''} · ◢ 또는 길게 눌러 ${g.label} 묶음`;
      g.btn.title = tip; g.btn.setAttribute('aria-label', `${name}${key ? ` (${key})` : ''} · ${g.label} 묶음`);
      g.btn.classList.toggle('is-active', !!active);
      g.btn.setAttribute('aria-pressed', String(!!active));
    }
  }
  const panel = doc.getElementById('panel-left');
  if (panel) new MutationObserver(sync).observe(panel, { subtree: true, attributes: true, attributeFilter: ['class', 'title'] });
  window.addEventListener('5e:shortcut-platform-change', () => { for (const g of groups) delete g.btn.dataset.sig; sync(); });
  sync();
  // 확정 키 칩(합친 뒤 고침): Pro는 왼쪽 칸(아래 안내줄 #tool-hint)이 숨어 자르기 「Enter 자르기 확정」이 안 보였다 —
  // 안내줄의 확정 칩을 도구 줄 위에 그대로 비춘다(속성 칸을 접어도 보임).
  const src = doc.querySelector('#tool-hint .tool-hint-confirm');
  if (src) {
    const chip = doc.createElement('span');
    chip.className = 'dock-confirm'; chip.setAttribute('role', 'status'); chip.hidden = true;
    dock.append(chip);
    const mirror = () => { chip.hidden = src.hidden || !src.textContent; chip.textContent = src.textContent; };
    new MutationObserver(mirror).observe(src, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
    mirror();
  }
  return { groups, closeMenu };
}
