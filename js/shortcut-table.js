// 단축키 표 하나(11-04 시안 tooltip-zoom-1104): 실제로 동작하는 단축키만 모아 두고, 단추 설명에 「이름 (단축키)」로 자동으로 붙인다.
// 단축키를 바꾸면 여기만 고치면 된다. 표기는 맥 ⌘⌥⇧ / 윈도우 Ctrl·Alt·Shift(설정의 단축키 기준을 따른다).
// 키 적는 법: 'Mod' = 맥 ⌘·윈도우 Ctrl, 그 밖은 Alt·Shift·글자. 예: 'Mod+Shift+Z', 'Alt+P', 'E'.
import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';

export const IMAGE_SHORTCUTS = [
  ['#undo-btn', 'Mod+Z'], ['#redo-btn', 'Mod+Shift+Z'],
  ['[data-tool="V"]', 'V'], ['[data-tool="rotate"]', 'R'], ['[data-tool="O"]', 'O'], ['[data-tool="Y"]', 'Y'],
  ['[data-tool="RECT"]', 'S'], ['[data-tool="L"]', 'L'], ['[data-tool="P"]', 'P'], ['[data-tool="C"]', 'C'],
  ['[data-tool="F"]', 'D'], ['[data-tool="T"]', 'T'], ['[data-tool="CROP"]', 'E'], ['[data-tool="DELAYED_CUT"]', 'Mod+E'],
  ['[data-tool="ERASE"]', 'Shift+E'],
  // 1.7.3(사용자 11-30): 아래 줄 기능 — 키 두 개로 ⌥ + 첫 글자(옛 ⇧⌘ + 첫 글자는 시안 28에서 뺐다). 라이브러리는 앱 공통 ⌥⌘L(12-11 A20).
  // 12-11 A03(한 일에 키 하나): 오브젝트 창은 ⌘F 하나(찾기 관례) — 옛 ⌥O는 뺐다.
  ['[data-bottom-feature="object"]', 'Mod+F'], ['[data-bottom-feature="library"]', 'Mod+Alt+L'],
  ['[data-bottom-feature="graph"]', 'Alt+G'], ['[data-bottom-feature="image"]', 'Alt+I'],
  // 결정 E01: 직선·화살표 묶음·길이 표시·정렬 묶음(AI 이미지 창 직접 편집과 같은 키)
  ['[data-line-tool="L"]', 'L'], ['[data-symbol="arrowline"]', 'Shift+L'], ['[data-symbol="lengthline"]', 'M'],
  ['[data-arrange-cmd="align-y"]', 'W'], ['[data-arrange-cmd="align-x"]', 'H'],
  ['[data-arrange-cmd="even-x"]', 'Shift+W'], ['[data-arrange-cmd="even-y"]', 'Shift+H'],
  ['[data-arrange-cmd="tight-x"]', 'Ctrl+Alt+W'], ['[data-arrange-cmd="tight-y"]', 'Ctrl+Alt+H'],
  ['[data-symbol="node"]', 'N'], ['[data-symbol="labeler"]', 'Shift+T'], ['[data-symbol="anglearc"]', 'A'], ['[data-symbol="rightangle"]', 'Shift+A'],
  ['#image-export', 'Alt+P'],
  ['[data-canvas-zoom="default"]', 'Mod+0'],
];

const macLabels = () => IS_MAC;// platform.js의 IS_MAC은 설정의 단축키 기준을 따라 바뀐다
const MAC_KEY = { Enter: '↩', '-': '−', '=': '+' }, WIN_KEY = { '-': '−', '=': '+' };
// 'Mod+Shift+Z' → 맥 「⇧⌘Z」 / 윈도우 「Ctrl+Shift+Z」
export function formatShortcut(spec) {
  const parts = spec.split('+').filter(Boolean), key = parts.pop(), mods = new Set(parts);
  // 'Ctrl' = 맥에서도 control(⌃) — ⌃⌥W 간격 줄이기(맥 ⌥⌘H는 시스템 「기타 가리기」라 못 씀).
  if (macLabels()) return `${mods.has('Ctrl') ? '⌃' : ''}${mods.has('Alt') ? '⌥' : ''}${mods.has('Shift') ? '⇧' : ''}${mods.has('Mod') ? '⌘' : ''}${MAC_KEY[key] || key}`;
  return [(mods.has('Mod') || mods.has('Ctrl')) && 'Ctrl', mods.has('Alt') && 'Alt', mods.has('Shift') && 'Shift', WIN_KEY[key] || key].filter(Boolean).join('+');
}

// 단추의 원래 이름(괄호 속 옛 단축키·「· ⌘K」 꼬리 뺀 것)을 한 번만 기억해 두고, 그 뒤로는 그 이름에 붙인다.
const baseName = el => el.dataset.scName ||= (el.getAttribute('title') || el.dataset.tip || el.dataset.shellTip || el.getAttribute('aria-label') || '')
  .replace(/\s*[(（][^()（）]*[)）]\s*$/, '').replace(/\s*·\s*[⌘⌥⇧\w+]+$/, '').trim();

// 11-11 사용자 「텍스트·라벨러 단축키가 펼침 메뉴에 안 보인다」: 묶음 펼침 메뉴(.tool-chooser) 칸마다 오른쪽에 키를,
// 묶음 단추(#tool-*-merged) 설명에는 「텍스트 (T) / 지시선 라벨 (⇧T)」처럼 칸 이름과 키를 모두 붙인다.
function applyChooserKeys(table, root) {
  const specOf = el => table.find(([selector]) => { try { return el.matches(selector); } catch { return false; } })?.[1];
  for (const chooser of root.querySelectorAll('.tool-chooser')) {
    const parts = [];
    for (const opt of chooser.querySelectorAll('.tool-chooser-opt')) {
      const spec = specOf(opt), name = opt.querySelector('.chooser-txt b')?.textContent?.trim() || opt.textContent.trim();
      let key = opt.querySelector('.chooser-key');
      if (!spec) { key?.remove(); parts.push(name); continue; }
      if (!key) { key = document.createElement('kbd'); key.className = 'chooser-key'; key.setAttribute('aria-hidden', 'true'); opt.append(key); }
      key.textContent = formatShortcut(spec);
      opt.setAttribute('aria-keyshortcuts', spec.replace('Mod', IS_MAC ? 'Meta' : 'Control').replace('Ctrl', 'Control'));
      parts.push(`${name} (${formatShortcut(spec)})`);
    }
    const trigger = root.getElementById?.(chooser.id.replace(/^chooser-/, 'tool-') + '-merged');
    if (trigger && parts.length) { const tip = parts.join(' / '); trigger.setAttribute('title', tip); trigger.setAttribute('aria-label', tip); if (trigger.dataset.tip !== undefined) trigger.dataset.tip = tip; }
  }
}

// 자르기와 지연 자르기는 단추 하나를 쓴다. 뒤늦은 단축키 갱신도 현재 도구를 따른다.
export function syncCropShortcut(button) {
  const tip = button.dataset.delayedCut === 'true'
    ? `지연 자르기 (${formatShortcut('Mod+E')})` : '자르기 (E)';
  for (const attr of ['title', 'aria-label', 'data-tip', 'data-shell-tip']) {
    if (attr.startsWith('data-') && !button.hasAttribute(attr)) continue;
    if (button.getAttribute(attr) !== tip) button.setAttribute(attr, tip);
  }
}

export function applyShortcutTips(table = IMAGE_SHORTCUTS, root = document) {
  try { applyChooserKeys(table, root); } catch { /* 표시만 — 실패해도 단축키는 그대로 동작 */ }
  for (const [selector, spec] of table) {
    for (const el of root.querySelectorAll(selector)) {
      if (el.matches('.tool-btn.is-group')) continue; // 묶음 칸(직선·화살표)은 위 applyChooserKeys가 「직선 (L) / 화살표 (⇧L)」로 붙인다
      if (el.id === 'tool-crop') {
        el.setAttribute('data-shortcut-label-fixed', '');
        syncCropShortcut(el);
        continue;
      }
      const name = baseName(el);
      if (!name) continue;
      const tip = `${name} (${formatShortcut(spec)})`;
      el.setAttribute('data-shortcut-label-fixed', '');
      if (el.dataset.shellTip !== undefined) el.dataset.shellTip = tip;
      if (el.dataset.tip !== undefined) el.dataset.tip = tip;
      if (el.dataset.tip === undefined || el.hasAttribute('title')) el.setAttribute('title', tip);
    }
  }
}

// 늦게 생기는 단추(그라파이트 셸·레일 복제본)까지 잡도록 몇 번 더 붙이고, 단축키 기준을 바꾸면 다시 붙인다.
export function initShortcutTips(table = IMAGE_SHORTCUTS) {
  const run = () => applyShortcutTips(table);
  run();
  for (const ms of [400, 1500, 4000]) setTimeout(run, ms);
  window.addEventListener('5e:shortcut-platform-change', run);
  return run;
}
