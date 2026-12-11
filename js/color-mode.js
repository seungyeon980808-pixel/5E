// 화면 색 모드 세 가지: 다크네이비(기본, 1.6.x 남색 = palette classic) · 그라파이트 · 화이트.
// 1.8.0(A07): 고르는 곳은 설정 › 일반 「화면 색」·「선명도」와 ⇧⌘L — 머리줄 ◐ 단추·드롭다운은 뺐다.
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
