// 1.8.0 개편(태그 8·9): 머리줄 스냅·격자·기준 좌표 단추를 빼고 설정 › image 스위치(스냅 · 격자 · 중앙 고정 · 이미지 객체화)로.
// 켜고 끄는 일은 여기 하나 — 설정 스위치·단축키(⌘' 격자, ⇧⌘; 스냅)·⌘K가 모두 이 함수를 부른다. 바뀌면 「5e:image-view-toggle」을 알린다.
import { setSmartGuides } from './render.js?v=1.7.0-four-session-integration';
import { setCanvasLockMode } from './viewport.js?v=1.7.0-four-session-integration';

const SNAP_KEY = '5e.autoSnap', CENTER_KEY = '5e.image.centerLock', OBJECTIFY_KEY = '5e.image.objectify';
let _state = null;
const read = (key, def) => { try { const v = localStorage.getItem(key); return v == null ? def : v === 'true'; } catch { return def; } };
const write = (key, on) => { try { localStorage.setItem(key, String(on)); } catch { /* 이번 화면만 */ } };
const lite = () => document.documentElement.dataset.mode === 'lite';
const announce = (id, on) => window.dispatchEvent(new CustomEvent('5e:image-view-toggle', { detail: { id, on } }));

export const snapOn = () => !!_state && _state.get().autoSnap !== false;
export function setSnap(on) {
  if (!_state) return;
  on = !!on;
  if (!on) setSmartGuides([]);
  _state.update(s => { s.autoSnap = on; });
  write(SNAP_KEY, on);
  announce('snap', on);
}

export const gridOn = () => !!_state?.get().grid.visible;
export function setGrid(on) {
  if (!_state || lite()) return;
  _state.update(s => { s.grid.visible = !!on; });
  announce('grid', !!on);
}

// 중앙 고정 = 기준 좌표(0, 0)를 화면 가운데에 고정(옛 기본값). 끄면 자유 이동.
export const centerOn = () => read(CENTER_KEY, true);
export function setCenter(on) {
  if (!_state || lite()) return;
  write(CENTER_KEY, !!on);
  setCanvasLockMode(on ? 'coordinate' : 'free', _state, { x: 0, y: 0 });
  announce('center', !!on);
}

// 이미지 객체화: 끄면 속성 칸 아래 「이미지 객체화」 단추가 빠지고 「클립보드에 담기」가 줄을 채운다. 기본은 켬.
export const objectifyOn = () => read(OBJECTIFY_KEY, true);
export function setObjectify(on) {
  write(OBJECTIFY_KEY, !!on);
  document.documentElement.classList.toggle('img-objectify-off', !on);
  announce('objectify', !!on);
}

export const IMAGE_VIEW_TOGGLES = Object.freeze([
  { id: 'snap', label: '스냅', desc: '옮길 때 다른 것의 끝·가운데에 붙어요. 끄면 Shift를 누를 때만 붙어요', get: snapOn, set: setSnap, key: 'Mod+Shift+;', keys: '스냅 자동 정렬 snap' },
  { id: 'grid', label: '격자', desc: '캔버스 위 모눈이에요. 그림에는 들어가지 않아요', get: gridOn, set: setGrid, key: "Mod+'", keys: '격자 그리드 모눈 grid' },
  { id: 'center', label: '중앙 고정', desc: '창 크기가 바뀌어도 도화지가 화면 가운데에 있어요. 끄면 캔버스를 자유롭게 옮겨요', get: centerOn, set: setCenter, keys: '중앙 고정 가운데 기준 좌표 자유 이동 캔버스 잠금' },
  { id: 'objectify', label: '이미지 객체화', desc: '사진을 고칠 수 있는 선·도형으로 바꾸는 단추를 속성 칸 아래에 둬요. 꺼도 클립보드에 담기는 그대로예요', get: objectifyOn, set: setObjectify, keys: '이미지 객체화 벡터 objectify' },
]);

export function initImageViewToggles(state) {
  _state = state;
  try { state.update(s => { s.autoSnap = localStorage.getItem(SNAP_KEY) === 'true'; }); } catch { /* 기본값 */ }
  document.documentElement.classList.toggle('img-objectify-off', !objectifyOn());
  // 처음 그림: 중앙 고정 켬이면 기준 좌표 고정(11-04 사용자 요청 기본값). 시작 창이 끝나 창이 커지면 다시 잡는다.
  setCanvasLockMode(centerOn() ? 'coordinate' : 'free', state, { x: 0, y: 0 });
  window.addEventListener('5e:start-screen-done', () => { if (centerOn()) setCanvasLockMode('coordinate', state, { x: 0, y: 0 }); });
  window.fiveEImageView = { setSnap, setGrid, setCenter, setObjectify, snapOn, gridOn, centerOn, objectifyOn,
    toggleSnap: () => setSnap(!snapOn()), toggleGrid: () => setGrid(!gridOn()) };
}
