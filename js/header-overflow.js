// 1.7.3 시안 29 · 위 막대가 좁아지면 「겹침·잘림 없이」 오른쪽 단추부터 「⋯」 안으로 접는다(F147·F101).
//   접는 순서: 자유 이동 → 격자 → 자동 스냅 → 공유.
//   되돌리기·파일·배율은 끝까지 그대로. 창을 넓히면 다시 펼쳐진다.
//   1.8.0(A15·A02): 하네스 끔이라 머리줄 오른쪽 끝에 공통 「⋯」(app-common-menu.js)가 있으면 「⋯」는 그것 하나 —
//   넘친 단추는 그 메뉴 맨 위에 담고, 여기 따로 「⋯」를 보이지 않는다.
//   「⋯」 메뉴는 기존 .file-menu / .file-menu-list / .file-menu-item 을 그대로 쓴다(아이콘 + 이름 + 단축키, 켜짐은 ✓).
import { registerTopMenu } from './top-menu.js?v=1.7.0-four-session-integration';

// 오른쪽에서부터 접는 차례(배열 앞이 먼저 접힘). menu = 「⋯」 안에서의 줄 순서(왼쪽 → 오른쪽 단추 순서).
const FOLD_ORDER = [
  { sel: '.canvas-lock-control', label: '화면 이동', lock: true },
  { sel: '#grid-btn', label: '격자', toggle: true },
  { sel: '#auto-snap-btn', label: '자동 스냅', toggle: true },
  { sel: '#sharing-btn', label: 'AI 작업 링크 공유' },
];
const LOCK_MODES = [['free', '자유 이동'], ['current', '현재 위치 고정'], ['coordinate', '기준 좌표 고정']];

export function initHeaderOverflow(root = document) {
  const doc = root.ownerDocument || root;
  const bar = doc.querySelector('.app-shell-header .toolbar-document');
  const zoom = doc.querySelector('.app-shell-header .canvas-zoom');
  const canvas = doc.querySelector('.app-shell-header .toolbar-canvas');
  if (!bar || !zoom || !canvas || bar.querySelector('[data-hdr-more]')) return null;

  const wrap = doc.createElement('div'); wrap.className = 'file-menu hdr-more'; wrap.dataset.hdrMore = ''; wrap.hidden = true;
  wrap.innerHTML = `<button type="button" id="header-more-btn" class="topbar-btn shell-icon-button" aria-haspopup="true" aria-expanded="false" aria-label="더 보기" data-shell-tip="더 보기">
    <svg class="ds-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg></button>
    <div id="header-more-list" class="file-menu-list hdr-more-list" role="menu" hidden></div>`;
  bar.append(wrap);
  const btn = wrap.querySelector('#header-more-btn'), list = wrap.querySelector('#header-more-list');

  const nodes = FOLD_ORDER.map(spec => ({ ...spec, el: bar.querySelector(spec.sel) })).filter(n => n.el);
  let folded = 0;
  const iconOf = el => el.querySelector('svg')?.cloneNode(true);

  function rebuildMenu(target = list) {
    target.replaceChildren();
    const open = nodes.slice(0, folded).reverse();// 단추가 놓인 왼쪽 → 오른쪽 순서
    for (const n of open) {
      if (n.lock) {
        const sep = doc.createElement('div'); sep.className = 'hdr-more-sep'; sep.setAttribute('role', 'separator'); if (target.children.length) target.append(sep);
        for (const [mode, label] of LOCK_MODES) target.append(item({ label, radio: true, checked: () => n.el.querySelector(`[data-canvas-lock-mode="${mode}"]`)?.getAttribute('aria-checked') === 'true', icon: null, run: () => n.el.querySelector(`[data-canvas-lock-mode="${mode}"]`)?.click() }));
        continue;
      }
      target.append(item({ label: n.label, key: n.key, icon: iconOf(n.el), checkbox: n.toggle, checked: () => n.el.getAttribute('aria-pressed') === 'true', run: () => n.el.click() }));
    }
  }
  function item({ label, key, icon, checkbox, radio, checked, run }) {
    const b = doc.createElement('button'); b.type = 'button'; b.className = 'file-menu-item hdr-more-item';
    b.setAttribute('role', radio ? 'menuitemradio' : checkbox ? 'menuitemcheckbox' : 'menuitem');
    if (checkbox || radio) b._checked = checked;
    const ic = doc.createElement('span'); ic.className = 'hdr-more-ico'; ic.setAttribute('aria-hidden', 'true'); if (icon) ic.append(icon);
    const nm = doc.createElement('span'); nm.className = 'hdr-more-name'; nm.textContent = label;
    b.append(ic, nm);
    if (key) { const k = doc.createElement('kbd'); k.className = 'hdr-more-key'; k.textContent = key; b.append(k); }
    if (checkbox || radio) { const c = doc.createElement('span'); c.className = 'hdr-more-check'; c.setAttribute('aria-hidden', 'true'); c.textContent = '✓'; b.append(c); }
    b.addEventListener('click', run);
    return b;
  }
  function syncChecks() { for (const b of list.querySelectorAll('[role^="menuitemc"],[role="menuitemradio"]')) b.setAttribute('aria-checked', String(!!b._checked?.())); }
  registerTopMenu('header-more', btn, list, { onOpen: syncChecks });

  function overflow() {
    const limit = zoom.getBoundingClientRect().left - 6;
    let right = -Infinity;
    for (const child of bar.children) { if (child.hidden || child.classList.contains('hdr-folded')) continue; const r = child.getBoundingClientRect(); if (r.width > 0) right = Math.max(right, r.right); }
    return right > limit;
  }
  // 격자 묶음(자동 스냅·격자·자유 이동)이 통째로 접히면 그 앞 구분선과 빈 묶음도 같이 감춘다(남는 빈 폭을 아낀다).
  const group = bar.querySelector('.canvas-view-controls');
  const syncGroup = () => {
    const gone = !!group && [...group.children].every(c => c.hidden || c.classList.contains('hdr-folded') || !c.getClientRects().length && !c.matches('#grid-detail'));
    group?.classList.toggle('hdr-folded', gone);
    const sep = group?.previousElementSibling; if (sep?.classList.contains('tb-sep')) sep.classList.toggle('hdr-folded', gone);
  };
  function layout() {
    if (!bar.getClientRects().length) return;// 라이트 화면 등 이 막대가 없을 때
    for (const n of nodes) n.el.classList.remove('hdr-folded');
    group?.classList.remove('hdr-folded'); if (group?.previousElementSibling?.classList.contains('tb-sep')) group.previousElementSibling.classList.remove('hdr-folded');
    wrap.hidden = true; folded = 0;
    const merged = !!doc.getElementById('app-more-list');
    if (overflow()) {
      wrap.hidden = merged;
      while (folded < nodes.length && overflow()) { nodes[folded].el.classList.add('hdr-folded'); folded++; syncGroup(); }
    }
    wrap.dataset.folded = String(folded);
    bar.dataset.hdrFolded = String(folded);
    rebuildMenu();
  }
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; layout(); }); };
  const view = doc.defaultView;
  new view.ResizeObserver(schedule).observe(canvas);
  view.addEventListener('resize', schedule);
  // 단축키 늘 보이기·왼쪽/오른쪽 칸 폭처럼 막대 안 크기가 바뀌는 때
  new view.MutationObserver(schedule).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-screen', 'data-mode', 'data-shortcut-hints', 'class'] });
  schedule();
  // 공통 「⋯」가 열릴 때 넘친 단추 줄을 받아 간다(줄마다 원래 단추를 누름 · 켜짐 ✓).
  const api = { layout, get folded() { return folded; }, items() { const box = doc.createElement('div'); rebuildMenu(box); for (const b of box.querySelectorAll('[role^="menuitemc"],[role="menuitemradio"]')) b.setAttribute('aria-checked', String(!!b._checked?.())); return [...box.children]; } };
  view.fiveEHeaderOverflow = api;
  return api;
}
