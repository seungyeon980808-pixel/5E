// 화면 색 모드 세 가지: 다크네이비(기본, 1.6.x 남색 = palette classic) · 그라파이트 · 화이트.
// 저장은 기존 키를 그대로 쓴다 — "theme"(dark|light) + "5e.palette"(graphite|classic).
// 다크네이비는 palette "classic"이다. 그림·저장 데이터와는 무관하다.
// "theme"는 main.js와 같은 previewStorage, "5e.palette"는 <head> 스크립트가 읽는 원래 저장소.
import { previewStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
export const COLOR_MODES = ['navy', 'graphite', 'white'];
export const COLOR_MODE_LABELS = { graphite: '그라파이트', navy: '다크네이비', white: '화이트' };

export function getColorMode(root = document.documentElement) {
  if (root.getAttribute('data-theme') === 'light') return 'white';
  return root.getAttribute('data-palette') === 'graphite' ? 'graphite' : 'navy';
}

export function nextColorMode(mode = getColorMode()) {
  return COLOR_MODES[(COLOR_MODES.indexOf(mode) + 1) % COLOR_MODES.length];
}

export function syncThemeButton(root = document.documentElement) {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const mode = getColorMode(root);
  const next = nextColorMode(mode);
  const text = `화면 모양: ${COLOR_MODE_LABELS[mode]} — 누르면 모드·선명도 고르기`;
  btn.setAttribute('aria-pressed', String(mode === 'white'));
  btn.setAttribute('aria-label', text);
  btn.title = text;
  btn.dataset.colorMode = mode;
}

export function setColorMode(mode, root = document.documentElement) {
  const safe = COLOR_MODES.includes(mode) ? mode : 'navy';
  const theme = safe === 'white' ? 'light' : 'dark';
  root.setAttribute('data-theme', theme);
  // 화이트로 갈 때는 다크 색(팔레트)을 기억해 둔 채로 둔다.
  if (safe !== 'white') root.setAttribute('data-palette', safe === 'navy' ? 'classic' : 'graphite');
  try {
    previewStorage.setItem('theme', theme);
    if (safe !== 'white') window.localStorage.setItem('5e.palette', safe === 'navy' ? 'classic' : 'graphite');
  } catch {}
  syncThemeButton(root);
  window.dispatchEvent(new CustomEvent('5e:color-mode-change', { detail: { mode: safe } }));
  return safe;
}

// 12-05 선명도: 「보통」(맥 처음 값) · 「선명하게」(윈도우 처음 값 — 경계선 2px·진한 선·층 간격 넓게).
// 값은 <html data-contrast>에 두고 css/design-tokens.css가 읽는다. exam 창(iframe)은 부모의 data-contrast를 따른다.
export const CONTRAST_KEY = '5e.contrast';
export const CONTRAST_LABELS = { normal: '보통', strong: '선명하게' };
export function defaultContrast() {
  const platform = String(navigator.userAgentData?.platform || navigator.platform || '');
  return /win/i.test(platform) ? 'strong' : 'normal';
}
export function getContrast(root = document.documentElement) {
  return root.getAttribute('data-contrast') === 'strong' ? 'strong' : 'normal';
}
export function setContrast(value, root = document.documentElement) {
  const safe = value === 'strong' ? 'strong' : 'normal';
  root.setAttribute('data-contrast', safe);
  try { window.localStorage.setItem(CONTRAST_KEY, safe); } catch {}
  window.dispatchEvent(new CustomEvent('5e:contrast-change', { detail: { contrast: safe } }));
  return safe;
}

// 12-05 화면 색 단추(◑): 누르면 작은 드롭다운 — 모드(화이트·다크네이비·그라파이트)와 선명도(보통·선명하게).
export function attachAppearanceMenu(btn, root = document.documentElement) {
  if (!btn || btn.dataset.appearanceMenu) return;
  btn.dataset.appearanceMenu = '';
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  const menu = document.createElement('div');
  menu.className = 'appearance-menu'; menu.hidden = true; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '화면 모양');
  const modes = [['white', '화이트'], ['navy', '다크네이비'], ['graphite', '그라파이트']];
  menu.innerHTML = `<p class="appearance-menu-title">모드</p><div class="appearance-menu-row" data-row="mode">${modes.map(([v, t]) => `<button type="button" role="menuitemradio" data-mode="${v}">${t}</button>`).join('')}</div>`
    + `<p class="appearance-menu-title">선명도</p><div class="appearance-menu-row" data-row="contrast"><button type="button" role="menuitemradio" data-contrast="normal">보통</button><button type="button" role="menuitemradio" data-contrast="strong">선명하게</button></div>`;
  document.body.append(menu);
  const sync = () => {
    const mode = getColorMode(root), contrast = getContrast(root);
    for (const b of menu.querySelectorAll('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === mode));
    for (const b of menu.querySelectorAll('[data-contrast]')) b.setAttribute('aria-checked', String(b.dataset.contrast === contrast));
    const label = `화면 모양: ${COLOR_MODE_LABELS[mode]} · ${CONTRAST_LABELS[contrast]}`;
    btn.title = label; btn.setAttribute('aria-label', label);
  };
  const place = () => {
    const r = btn.getBoundingClientRect(), w = menu.offsetWidth || 260;
    menu.style.top = `${Math.round(r.bottom + 6)}px`;
    menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)))}px`;
  };
  const close = () => { if (menu.hidden) return; menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  const open = () => { sync(); menu.hidden = false; place(); btn.setAttribute('aria-expanded', 'true'); menu.querySelector('[aria-checked="true"]')?.focus(); };
  btn.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    if (root.dataset.mode === 'lite') return;
    if (menu.hidden) open(); else close();
  });
  menu.addEventListener('click', event => {
    const b = event.target.closest('button'); if (!b) return;
    if (b.dataset.mode) setColorMode(b.dataset.mode, root);
    if (b.dataset.contrast) setContrast(b.dataset.contrast, root);
    sync();
  });
  document.addEventListener('pointerdown', event => { if (!menu.hidden && !menu.contains(event.target) && !btn.contains(event.target)) close(); }, true);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { event.stopPropagation(); close(); btn.focus(); } }, true);
  window.addEventListener('resize', () => { if (!menu.hidden) place(); });
  window.addEventListener('5e:color-mode-change', sync);
  sync();
}
