// 11-29 DESIGN 13-3: 단추 옆 단축키 표시는 평소 숨기고, ⌘(윈도우 Ctrl)을 누르고 있는 동안이나
// 설정 「단축키 늘 보이기」가 켜져 있을 때만 보인다. 표시할 글자에는 class="ui-kbd-hint"를 붙인다.
import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';
export const SHOW_SHORTCUTS_KEY = '5e.ui.showShortcuts';

const isMac = () => IS_MAC; // 12-11 A22: platform.js 판별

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
  const always = shortcutsAlwaysShown(), on = held || always;
  if (on) decorate(doc);
  if (root.hasAttribute('data-show-shortcuts') !== on) root.toggleAttribute('data-show-shortcuts', on);
  if (root.hasAttribute('data-shortcuts-always') !== always) root.toggleAttribute('data-shortcuts-always', always);
}

// 1.7.3(시안 5·7 단축키 보이기): 단축키를 title 「이름 (키)」로만 가진 단추(왼쪽 도구·머리줄)에도 키 표를 붙인다.
// ⌘를 누르고 있으면 단추 귀퉁이에 작은 키 표, 「단축키 늘 보이기」면 왼쪽 도구는 아이콘 아래 이름 + 키(단추가 커진다).
const KEY_RE = /\(((?:(?:Ctrl|Cmd|Shift|Alt|Option|⌘|⇧|⌥|⌃)\s*\+?\s*)*(?:[A-Z0-9]|Esc|Enter|↩|Space|Tab|Delete|F\d{1,2}|[\[\]\\/.,;'`=-]))\)\s*$/i;
export function shortcutLabel(raw, mac = isMac()) {
  let k = String(raw || '').trim();
  if (!mac) return k.replace(/Cmd\+/gi, 'Ctrl+');
  return k.replace(/Ctrl\s*\+\s*/gi, '⌘').replace(/Cmd\s*\+\s*/gi, '⌘').replace(/Shift\s*\+\s*/gi, '⇧').replace(/(Alt|Option)\s*\+\s*/gi, '⌥')
    .replace(/^Enter$/i, '↩').replace(/\+(?=\S)/g, '');
}
export function shortcutFromTitle(title) { const m = String(title || '').match(KEY_RE); return m ? m[1] : ''; }
const SCOPE = '#tool-list .tool-btn[title], .app-shell-header button[title], .image-workflow-hub button[title], #image-objectify-open[title]';
// 패널 접기 단추(#drawer-*-toggle)는 작고 왼쪽은 좌우가 뒤집혀 있어 표가 아이콘을 덮고 거꾸로 보였다(12-01) — 표 없이 설명(title)에만 키.
function decorate(doc) {
  for (const button of doc.querySelectorAll(SCOPE)) {
    if (button.querySelector('.ui-kbd-hint')) continue;
    // 12-01(사용자 「이미 키가 보이는 것은 강조만 — 일괄로 또 넣으면 안 된다」): 메뉴 줄처럼 키를 이미 글로 보여 주는 단추에는
    // 표를 덧붙이지 않고, 키 보이기를 켰을 때 그 글만 밝게 한다.
    // 왼쪽 도구 단추는 아이콘을 <kbd>에 담아 두므로(templates.js) 이 검사에서 뺀다 — 12-01 도구 표가 모두 사라졌던 것.
    if (!button.matches('#tool-list .tool-btn') && (button.querySelector('kbd, .file-menu-key, .menu-key') || button.matches('.file-menu-item'))) { button.classList.add('ui-kbd-shown'); continue; }
    // 묶음 도구는 처음 그린 뒤 title이 바뀐다 — title이 같으면 그대로, 바뀌었으면 다시 붙인다.
    if (button.dataset.kbdFor === button.title) continue;
    button.dataset.kbdFor = button.title;
    button.querySelectorAll(':scope > .ui-kbd-auto, :scope > .ui-tool-name').forEach(node => node.remove());
    // 묶음 도구(「자르기 (E) / 가르기 (⌘E) / 지연 가르기 / 지우개 (⇧E)」)는 맨 앞 것의 키와 이름.
    const first = String(button.title).split(/\s+\/\s+/)[0];
    const raw = shortcutFromTitle(first), key = raw ? shortcutLabel(raw) : '';
    const tool = button.matches('#tool-list .tool-btn');
    if (!key && !tool) continue;
    const view = doc.defaultView;
    if (key) {
      if (view && view.getComputedStyle(button).position === 'static') button.classList.add('ui-kbd-auto-host');
      const badge = doc.createElement('span'); badge.className = 'ui-kbd-auto'; badge.setAttribute('aria-hidden', 'true'); badge.textContent = key;
      button.append(badge);
    }
    if (tool) {
      const name = doc.createElement('span'); name.className = 'ui-tool-name'; name.setAttribute('aria-hidden', 'true');
      // 이름과 키 표를 따로 둔다: 이름만 말줄임으로 줄고 키 표는 늘 보인다(F105 — 직각삼각형·자유 그리기의 Y·D가 가려졌다).
      const label = doc.createElement('span'); label.className = 'ui-tool-label';
      label.textContent = button.dataset.liteLabel || first.replace(KEY_RE, '').trim();
      if (label.textContent.replace(/\s/g, '').length >= 5) label.classList.add('is-long');
      name.append(label);
      if (key) { const k = doc.createElement('span'); k.className = 'ui-tool-key'; k.textContent = key; name.append(k); }
      button.append(name);
    }
  }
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
  // 키 표가 보이는 동안 도구 단추가 새로 생기거나 title이 바뀌면(묶음 도구) 다시 붙인다.
  let queued = false;
  const again = () => { if (queued || !doc.documentElement.hasAttribute('data-show-shortcuts')) return; queued = true; view.requestAnimationFrame(() => { queued = false; decorate(doc); }); };
  if (view.MutationObserver && doc.body) new view.MutationObserver(again).observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
  sync(doc);
}
