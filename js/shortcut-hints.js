// 11-29 DESIGN 13-3: 단추 옆 단축키 표시는 평소 숨기고, ⌘(윈도우 Ctrl)을 누르고 있는 동안이나
// 설정 「단축키 늘 보이기」가 켜져 있을 때만 보인다. 표시할 글자에는 class="ui-kbd-hint"를 붙인다.
export const SHOW_SHORTCUTS_KEY = '5e.ui.showShortcuts';

const isMac = () => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');

export function shortcutsAlwaysShown() {
  try { return globalThis.localStorage?.getItem(SHOW_SHORTCUTS_KEY) === '1'; } catch { return false; }
}

export function setShortcutsAlwaysShown(on) {
  try { globalThis.localStorage?.setItem(SHOW_SHORTCUTS_KEY, on ? '1' : '0'); } catch {}
  sync(globalThis.document);
  globalThis.dispatchEvent?.(new CustomEvent('5e:shortcut-hints', { detail: { always: Boolean(on) } }));
}

let held = false;
function sync(doc) {
  const root = doc?.documentElement;
  if (!root) return;
  const on = held || shortcutsAlwaysShown();
  if (root.hasAttribute('data-show-shortcuts') !== on) root.toggleAttribute('data-show-shortcuts', on);
}

export function installShortcutHints(doc = globalThis.document) {
  if (!doc || doc.__fiveEShortcutHints) return;
  doc.__fiveEShortcutHints = true;
  const view = doc.defaultView || globalThis;
  const modifier = event => (isMac() ? event.key === 'Meta' : event.key === 'Control');
  // 다른 키와 함께 누르면(⌘C 등) 표시하지 않는다 — ⌘만 잠깐 누르고 있을 때만.
  let timer = 0;
  view.addEventListener('keydown', event => {
    if (modifier(event) && !event.repeat) { clearTimeout(timer); timer = view.setTimeout(() => { held = true; sync(doc); }, 350); }
    else if (held || timer) { clearTimeout(timer); timer = 0; if (held) { held = false; sync(doc); } }
  }, true);
  const release = () => { clearTimeout(timer); timer = 0; if (held) { held = false; sync(doc); } };
  view.addEventListener('keyup', event => { if (modifier(event)) release(); }, true);
  view.addEventListener('blur', release);
  view.addEventListener('storage', event => { if (event.key === SHOW_SHORTCUTS_KEY) sync(doc); });
  sync(doc);
}
