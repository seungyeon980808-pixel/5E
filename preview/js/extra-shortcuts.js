// 1.7.3(사용자 12-01 「단축키가 지정 안 된 것은 알아서 다 지정해 줘」): 단축키가 없던 5E_image 단추·메뉴에 키를 준다.
// 키를 누르면 그 단추를 누른 것과 똑같이 동작한다(단추의 동작을 그대로 쓴다). 표시는 shortcut-table.js와 같은 꼴로
// 단추 설명(title)에 「이름 (키)」, 메뉴 줄에는 오른쪽 키 글(menu-kbd)로 붙인다.
// 키 적는 법은 shortcut-table.js와 같다: 'Mod' = 맥 ⌘·윈도우 Ctrl. 문장부호는 자판 자리(code)로 받는다(⌥를 누르면 글자가 바뀌므로).
import { IS_MAC, hasBlockingModal } from './platform.js?v=1.7.0-four-session-integration';
import { formatShortcut } from './shortcut-table.js?v=1.7.0-four-session-integration';

// 1.7.3 시안 28(12-02 결정 「모두 빼기」): 가끔 쓰는 셋·넷 키 11개(격자 간격 ±·단축키 늘 보이기·도구 기본값·기본 글꼴·
// 백업 만들기·복원·화면 색·공유·도구/속성 패널 하나씩)와 톱니 ⌥,(환경 설정 ⌘, 하나로)는 키를 뺐다 — 단추·메뉴는 그대로, ⌘K에서 이름으로 찾는다.
export const EXTRA_SHORTCUTS = [
  ['#project-open', 'Mod+O', '프로젝트 불러오기'],
  ['.file-submenu-item[data-mode="single-page"]', 'Mod+Shift+O', '이미지 불러오기(한 페이지에)'],
  // 1.8.0 개편(태그 8): 격자·스냅 머리줄 단추는 뺐다 — 키는 같은 일(설정 › image 스위치와 같은 함수)을 부른다.
  [null, "Mod+'", '격자 켜기/끄기', () => window.fiveEImageView?.toggleGrid()],
  [null, 'Mod+Shift+;', '자동 정렬(스냅) 켜기/끄기', () => window.fiveEImageView?.toggleSnap()],
  // 1.8.0(A17·A13): 머리줄 Pro/Lite 고르개·AI 배지는 뺐다 — 키는 공통 메뉴(app-common-menu.js) 같은 동작을 부른다(선택자 없이 run).
  [null, 'Alt+M', 'Pro ↔ Lite', () => window.fiveECommon?.run('mode')],
  ['#exam-pool-open', 'Alt+E', '5E_exam 열기'],
  ['#exampool-open', 'Alt+D', '문항 설계'],
  // 12-01 둘째 묶음(사용자 「단축키 반영 안 된 애들은 뭐야」): 머리줄·왼쪽 작업 도구에 남아 있던 단추.
  ['#file-menu-btn', 'Alt+F', '파일'],
  ['#zoom-readout', 'Alt+Z', '배율 고르기'],
  [null, 'Alt+A', 'AI 연결', () => window.fiveECommon?.run('connect')],
  ['#image-objectify-open', 'Alt+B', '이미지 객체화'],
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
  if (hasBlockingModal()) return true; // 오브젝트 창 등 그림 단축키 공통 판정(platform.js)도 따른다

  return [...document.querySelectorAll('.modal-overlay:not([hidden]), .unified-library-overlay:not([hidden]), .cd-overlay:not([hidden])')]
    .some(n => n.getClientRects().length > 0 && !n.classList.contains('quick-capture-overlay'));
}

function decorate(root = document) {
  for (const [selector, spec, name] of EXTRA_SHORTCUTS) {
    if (!selector) continue;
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
      // 단추 설명은 상태에 따라 바뀐다(단축키 늘 보이기 켜짐/꺼짐, AI 연결 상태 등) — 매번 지금 설명에 키를 다시 붙인다.
      const strip = t => String(t || '').replace(new RegExp(`\\s*\\(${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)\\s*$`), '').trim();
      const want = t => { const b = strip(t); return b ? `${b} (${label})` : ''; };
      const title = want(el.getAttribute('title') || el.getAttribute('aria-label') || el.textContent.trim() || name);
      if (title && el.getAttribute('title') !== title) el.setAttribute('title', title);
      if (el.dataset.shellTip !== undefined) { const tip = want(el.dataset.shellTip); if (tip && tip !== el.dataset.shellTip) el.dataset.shellTip = tip; }
    }
  }
}

// ⌘/(단축키 목록)·⌘,(설정)·⌘K(찾기) 같은 앱 공통 키는 여기가 아니라 js/global-shortcuts.js(exam·hwp·하네스 안에서도 받음, 12-11 A21).
export function initExtraShortcuts() {
  const parsed = EXTRA_SHORTCUTS.map(([selector, spec, , run]) => [selector, parse(spec), run]);
  document.addEventListener('keydown', event => {
    if (blocked(event)) return;
    const hit = parsed.find(([, p]) => matches(event, p)); if (!hit) return;
    if (hit[2]) { if (!window.fiveECommon && !window.fiveEImageView) return; event.preventDefault(); event.stopPropagation(); hit[2](); return; }
    const el = document.querySelector(hit[0]); if (!el || el.disabled) return;
    event.preventDefault(); event.stopPropagation();
    el.click();
  });
  decorate();
  // 이미지 불러오기 칸처럼 나중에 생기는 메뉴, 단축키 기준(맥/윈도우) 바뀜에도 다시 붙인다.
  const again = () => requestAnimationFrame(() => decorate());
  window.addEventListener('5e:shortcut-platform-change', again);
  window.addEventListener('5e:shortcut-hints', again);
  // 설명(title·data-shell-tip)을 바꾸는 단추가 있어(AI 연결 상태 등) 바뀌면 키를 다시 붙인다. 붙인 값이 같으면 다시 쓰지 않아 되돌이가 없다.
  if (typeof MutationObserver === 'function') {
    let queued = false;
    const watch = new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; decorate(); }); });
    const header = document.querySelector('.app-shell-header');
    if (header) watch.observe(header, { subtree: true, attributes: true, attributeFilter: ['title', 'data-shell-tip'] });
  }
  document.getElementById('image-import')?.addEventListener('click', again);
  setTimeout(again, 1500);
}
