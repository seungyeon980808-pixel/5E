// 1.7.3(사용자 12-01 「단축키가 지정 안 된 것은 알아서 다 지정해 줘」): 단축키가 없던 5E_image 단추·메뉴에 키를 준다.
// 키를 누르면 그 단추를 누른 것과 똑같이 동작한다(단추의 동작을 그대로 쓴다). 표시는 shortcut-table.js와 같은 꼴로
// 단추 설명(title)에 「이름 (키)」, 메뉴 줄에는 오른쪽 키 글(menu-kbd)로 붙인다.
// 키 적는 법은 shortcut-table.js와 같다: 'Mod' = 맥 ⌘·윈도우 Ctrl. 문장부호는 자판 자리(code)로 받는다(⌥를 누르면 글자가 바뀌므로).
import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';
import { formatShortcut } from './shortcut-table.js?v=1.7.0-four-session-integration';

export const EXTRA_SHORTCUTS = [
  ['#project-open', 'Mod+O', '프로젝트 불러오기'],
  ['.file-submenu-item[data-mode="single-page"]', 'Mod+Shift+O', '이미지 불러오기(한 페이지에)'],
  ['#grid-btn', "Mod+'", '격자 켜기/끄기'],
  ['.gm-step-btns [data-step="1"]', "Mod+Alt+'", '격자 간격 늘리기'],
  ['.gm-step-btns [data-step="-1"]', "Mod+Alt+Shift+'", '격자 간격 줄이기'],
  ['#auto-snap-btn', 'Mod+Shift+;', '자동 정렬(스냅) 켜기/끄기'],
  ['#open-shortcuts', 'Mod+/', '키보드 단축키 목록'],
  ['#shortcut-hints-btn', 'Mod+Shift+/', '단축키 늘 보이기'],
  ['#open-defaults', 'Mod+Alt+,', '도구 기본값'],
  ['#open-font-defaults', 'Mod+Shift+,', '기본 글꼴'],
  ['#settings-export', 'Mod+Alt+B', '백업 파일 만들기'],
  ['#settings-import', 'Mod+Alt+Shift+B', '백업에서 복원'],
  ['#mode-toggle-btn', 'Alt+M', 'Pro ↔ Lite'],
  ['#theme-toggle', 'Mod+Alt+T', '화면 색 바꾸기'],
  ['#exam-pool-open', 'Alt+E', '5E_exam 열기'],
  ['#exampool-open', 'Alt+D', '문항 설계'],
  ['#sharing-btn', 'Alt+Shift+S', 'AI 작업 링크 공유'],
];

const CODE = { "'": 'Quote', ';': 'Semicolon', '/': 'Slash', ',': 'Comma', '.': 'Period', '[': 'BracketLeft', ']': 'BracketRight' };
const codeOf = key => CODE[key] || (/^[A-Z]$/.test(key) ? `Key${key}` : /^[0-9]$/.test(key) ? `Digit${key}` : key);
function parse(spec) {
  const parts = spec.split('+'), key = parts.pop() || '+', mods = new Set(parts);
  return { code: codeOf(key), mod: mods.has('Mod'), alt: mods.has('Alt'), shift: mods.has('Shift') };
}
const matches = (event, p) => event.code === p.code && !!event.altKey === p.alt && !!event.shiftKey === p.shift
  && (IS_MAC ? (!!event.metaKey === p.mod && !event.ctrlKey) : (!!event.ctrlKey === p.mod && !event.metaKey));

// 글을 쓰는 중이거나, 다른 창(AI 창·라이브러리·출제·한글·확인 창 등)이 앞에 있으면 받지 않는다 — 그 창의 단축키를 가로채지 않게.
const typing = t => !!t?.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=button]),textarea,select,[contenteditable="true"],[contenteditable=""]');
function blocked(event) {
  if (event.defaultPrevented || event.isComposing || event.repeat || typing(event.target)) return true;
  const shown = sel => { const n = document.querySelector(sel); return !!n && !n.hidden && n.getClientRects().length > 0; };
  if (shown('#ai-image-panel') || shown('#rhwp-exam-workspace') || shown('#exampool-sheet-workspace') || shown('#start-screen')) return true;
  return [...document.querySelectorAll('.modal-overlay:not([hidden]), .unified-library-overlay:not([hidden]), .cd-overlay:not([hidden])')]
    .some(n => n.getClientRects().length > 0 && !n.classList.contains('quick-capture-overlay'));
}

function decorate(root = document) {
  for (const [selector, spec] of EXTRA_SHORTCUTS) {
    for (const el of root.querySelectorAll(selector)) {
      const label = formatShortcut(spec);
      el.setAttribute('aria-keyshortcuts', spec.replace('Mod', IS_MAC ? 'Meta' : 'Control'));
      if (el.matches('.file-menu-item')) {
        // 메뉴 줄은 오른쪽 키 글로(프로젝트 저장 ⌘S와 같은 꼴). 설명 글이 있는 줄(이미지 불러오기 칸)은 제목 옆에.
        const host = el.querySelector('.fsi-title') || el;
        let kbd = el.querySelector(':scope .menu-kbd[data-extra-sc]');
        if (!kbd) { kbd = document.createElement('span'); kbd.className = 'menu-kbd'; kbd.dataset.extraSc = ''; host.append(' ', kbd); }
        kbd.textContent = label;
        continue;
      }
      const base = el.dataset.extraScName ||= (el.getAttribute('title') || el.getAttribute('aria-label') || el.dataset.shellTip || '').replace(/\s*[(（][^()（）]*[)）]\s*$/, '').trim();
      if (!base) continue;
      el.setAttribute('title', `${base} (${label})`);
      if (el.dataset.shellTip !== undefined) el.dataset.shellTip = `${base} (${label})`;
    }
  }
}

export function initExtraShortcuts() {
  const parsed = EXTRA_SHORTCUTS.map(([selector, spec]) => [selector, parse(spec)]);
  document.addEventListener('keydown', event => {
    if (blocked(event)) return;
    const hit = parsed.find(([, p]) => matches(event, p)); if (!hit) return;
    const el = document.querySelector(hit[0]); if (!el || el.disabled) return;
    event.preventDefault(); event.stopPropagation();
    el.click();
  });
  decorate();
  // 이미지 불러오기 칸처럼 나중에 생기는 메뉴, 단축키 기준(맥/윈도우) 바뀜에도 다시 붙인다.
  const again = () => requestAnimationFrame(() => decorate());
  window.addEventListener('5e:shortcut-platform-change', again);
  document.getElementById('image-import')?.addEventListener('click', again);
  setTimeout(again, 1500);
}
