// 클립보드 캡처 모션 설정 (찰칵 효과 · 이동 효과 독립 토글).
// js/settings.js의 #clip-motion-settings 자리에 별도 모듈로 두 토글을 삽입한다.

export const CLIP_FLASH_KEY = 'fivee-clip-flash';
export const CLIP_FLY_KEY = 'fivee-clip-fly';
export const CLIP_MOTION_EVENT = '5e:clip-motion-change';
export const CLIP_MOTION_CONTAINER_ID = 'clip-motion-settings';

function readBool(key, fallback = true) {
  try {
    const v = globalThis.localStorage?.getItem(key);
    if (v == null) return fallback;
    return v !== '0' && v !== 'false';
  } catch {
    return fallback;
  }
}

function writeBool(key, on) {
  try {
    globalThis.localStorage?.setItem(key, on ? '1' : '0');
  } catch {
    // 저장 불가 환경에서는 현재 세션 동작만 유지한다.
  }
}

function notifyChange(id, on) {
  const win = globalThis.window;
  if (!win || typeof win.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  win.dispatchEvent(new CustomEvent(CLIP_MOTION_EVENT, {
    detail: { id, on, flash: clipFlashOn(), fly: clipFlyOn() },
  }));
}

export const clipFlashOn = () => readBool(CLIP_FLASH_KEY, true);
export function setClipFlashOn(on) {
  const next = !!on;
  writeBool(CLIP_FLASH_KEY, next);
  notifyChange('flash', next);
  return next;
}

export const clipFlyOn = () => readBool(CLIP_FLY_KEY, true);
export function setClipFlyOn(on) {
  const next = !!on;
  writeBool(CLIP_FLY_KEY, next);
  notifyChange('fly', next);
  return next;
}

export function getClipMotionPrefs() {
  return { flash: clipFlashOn(), fly: clipFlyOn() };
}

export const CLIP_MOTION_TOGGLES = Object.freeze([
  {
    id: 'flash',
    label: '찰칵 효과',
    desc: '복사할 때 그림 테두리가 얇은 선으로 짧게 찰칵 빛나요',
    keys: '찰칵 효과 캡처 모션 클립보드 복사 테두리',
    get: clipFlashOn,
    set: setClipFlashOn,
  },
  {
    id: 'fly',
    label: '이동 효과',
    desc: '복사한 그림이 클립보드 단추로 날아가요',
    keys: '이동 효과 날아가기 모션 클립보드 복사',
    get: clipFlyOn,
    set: setClipFlyOn,
  },
]);

const TOGGLE_BY_ID = Object.fromEntries(CLIP_MOTION_TOGGLES.map(item => [item.id, item]));

export function syncClipMotionSettings(root = globalThis.document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const btn of root.querySelectorAll('[data-clip-motion]')) {
    const item = TOGGLE_BY_ID[btn.getAttribute('data-clip-motion')];
    if (!item) continue;
    btn.setAttribute('aria-checked', String(item.get()));
  }
}

export function mountClipMotionSettings(container) {
  if (!container) return false;
  if (container.dataset?.clipMotionMounted === '1') {
    syncClipMotionSettings(container);
    return true;
  }
  container.innerHTML = CLIP_MOTION_TOGGLES.map(item => (
    `<div class="ag-r" data-keys="${item.keys}">` +
      `<span class="n"><span class="t">${item.label}</span><small>${item.desc}</small></span>` +
      `<span class="ctl"><button type="button" class="ag-switch" role="switch" aria-checked="${item.get()}" data-clip-motion="${item.id}" aria-label="${item.label}"></button></span>` +
    `</div>`
  )).join('');
  if (container.dataset) container.dataset.clipMotionMounted = '1';
  container.addEventListener('click', event => {
    const btn = event.target?.closest?.('[data-clip-motion]');
    if (!btn || !container.contains(btn)) return;
    const item = TOGGLE_BY_ID[btn.getAttribute('data-clip-motion')];
    if (!item) return;
    const next = item.set(!item.get());
    btn.setAttribute('aria-checked', String(next));
  });
  return true;
}

const installedDocs = new WeakMap();

export function installClipMotionSettings(doc = globalThis.document) {
  if (!doc) return () => {};
  if (installedDocs.has(doc)) return installedDocs.get(doc);

  const tryMount = () => {
    const target = doc.getElementById?.(CLIP_MOTION_CONTAINER_ID);
    if (target) mountClipMotionSettings(target);
  };
  tryMount();

  const win = doc.defaultView || globalThis.window;
  const onChange = () => syncClipMotionSettings(doc);
  win?.addEventListener?.(CLIP_MOTION_EVENT, onChange);

  let observer = null;
  const Observer = win?.MutationObserver || globalThis.MutationObserver;
  const observeRoot = doc.body || doc.documentElement;
  if (Observer && observeRoot) {
    observer = new Observer(records => {
      for (const rec of records) {
        for (const node of rec.addedNodes || []) {
          if (node?.nodeType !== 1) continue;
          const target = node.id === CLIP_MOTION_CONTAINER_ID
            ? node
            : node.querySelector?.(`#${CLIP_MOTION_CONTAINER_ID}`);
          if (target) mountClipMotionSettings(target);
        }
      }
    });
    observer.observe(observeRoot, { childList: true, subtree: true });
  }

  const cleanup = () => {
    observer?.disconnect?.();
    win?.removeEventListener?.(CLIP_MOTION_EVENT, onChange);
    installedDocs.delete(doc);
  };
  installedDocs.set(doc, cleanup);
  return cleanup;
}
