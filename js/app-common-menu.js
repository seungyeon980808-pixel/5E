// 1.8.0 결정 A01·A02(12-11): 앱 공통 기능(계정·도움·창)은 한 메뉴에만 둔다.
// - 하네스 켬: 옆줄 맨 아래 이름 칸 메뉴(assets/harness)가 이 표의 동작을 부른다(harness-workspace.js가 받아 runCommon).
// - 하네스 끔(1.7식·웹 Lite): 도구 머리줄 오른쪽 끝 「⋯」 하나가 같은 메뉴를 연다. 도구 머리줄에는 그 도구 작업 단추만 남긴다.
// 동작은 모두 여기 한 벌 — 버그 신고·전체 화면·설정·단축키 목록·Pro/Lite·AI 연결을 화면마다 따로 구현하지 않는다.
import { formatKey } from './shortcut-catalog.js?v=1.7.0-four-session-integration';
import { registerTopMenu } from './top-menu.js?v=1.7.0-four-session-integration';

export const BUG_REPORT_URL = 'https://5e.ai.kr/bug/';
const lite = () => document.documentElement.dataset.mode === 'lite';

// 메뉴 줄: 이름 칸 메뉴와 「⋯」가 같은 차례·같은 이름·같은 키.
export const COMMON_ITEMS = [
  { id: 'connect', label: 'AI 연결', key: 'Alt+A' },
  { id: 'settings', label: '설정', key: 'Mod+,' },
  { id: 'help', label: '도움말 · 단축키', key: 'Mod+/' },
  { id: 'bug', label: '버그 신고' },
  { sep: true },
  { id: 'mode', label: () => (lite() ? 'Pro로 바꾸기' : 'Lite로 바꾸기'), key: 'Alt+M' },
  // 12-11 바뀐 결정(A08): 설치판은 OS 보기 메뉴 + ⌃⌘F 만 — 이 줄은 웹판에서만 보인다.
  { id: 'fullscreen', label: '전체 화면', key: 'Ctrl+Mod+F', webOnly: true },
];
const isDesktop = () => typeof window !== 'undefined' && !!window.fiveEDesktop;
export const visibleCommonItems = () => COMMON_ITEMS.filter(it => !(it.webOnly && isDesktop()));

const ACTIONS = {
  // 설치판은 공급자별 연결 설정으로 통일한다. 웹 로그인은 기존 인증 창을 사용한다.
  connect: ({ anchor } = {}) => {
    if ((!isDesktop() || window.fiveEDesktop.web) && window.fiveEAccount?.open) return window.fiveEAccount.open({anchor});
    return ACTIONS.settings({page:'connect'});
  },
  settings: ({ page = 'general' } = {}) => window.dispatchEvent(new CustomEvent('5e:open-settings', { detail: { page } })),
  // 12-11 원칙 ②: 도움말 · 단축키(⌘/)는 설정 › 단축키 쪽을 바로 연다 — 목록 보기와 바꾸기가 한 곳(옛 목록 창은 뺐다).
  help: () => ACTIONS.settings({ page: 'shortcuts' }),
  bug: () => window.open(BUG_REPORT_URL, '_blank', 'noopener,noreferrer'),
  mode: () => window.fiveEModeSwitch?.(),
  fullscreen: () => window.fiveEFullscreen?.toggle(),
  // 12-11 개편 1절: 하네스를 끈 화면에서도 라이브러리·클립보드로 들어갈 길(옆줄이 없으니 「⋯」에). 키·창은 앱 공통 길 그대로.
  library: () => window.fiveEGlobalShortcut?.('library'),
  clipboard: () => window.dispatchEvent(new CustomEvent('5e:clipboard-toggle', { detail: { open: true } })),
};
// 「⋯」에만 있는 줄(하네스 켬이면 옆줄 「도구」 묶음에 같은 두 줄이 있다).
const TOOL_ROWS = [
  { id: 'library', label: '라이브러리', key: () => formatKey('Mod+Alt+L') },
  { id: 'clipboard', label: '클립보드', key: () => window.fiveEClipboard?.openKey?.() || '' },
];

export function runCommon(id, options = {}) {
  const run = ACTIONS[id];
  if (!run) return false;
  run(options);
  return true;
}

const ICONS = {
  connect: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  settings: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="17" r="2"/>',
  help: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 9.5h.01M9.5 9.5h.01M13 9.5h.01M16.5 9.5h.01M9 12.5h6M8 15.5h8"/>',
  bug: '<path d="M9 7V5a3 3 0 0 1 6 0v2M8 7h8v8a4 4 0 0 1-8 0zM12 8v11M5 9h3M16 9h3M4 14h4M16 14h4"/>',
  mode: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14"/>',
  fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  library: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  clipboard: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/>',
};
const icon = id => `<svg class="ds-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[id] || ''}</svg>`;

// 하네스를 끈 화면의 「⋯」 — 도구 머리줄 오른쪽 끝(.canvas-global-controls). 기존 머리줄 메뉴 꼴(.file-menu)을 그대로 쓴다.
export function mountCommonMore(host = document.querySelector('.app-shell-header .canvas-global-controls')) {
  if (!host || host.querySelector('#app-more-btn')) return null;
  const wrap = document.createElement('div');
  wrap.className = 'file-menu app-more';
  wrap.innerHTML = `<button type="button" id="app-more-btn" class="topbar-btn shell-icon-button" aria-haspopup="true" aria-expanded="false" aria-label="메뉴 — 설정 · 도움말 · 버그 신고" data-shell-tip="메뉴 — 설정 · 도움말 · 버그 신고">
    <svg class="ds-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg></button>
    <div id="app-more-list" class="file-menu-list hdr-more-list app-more-list" role="menu" hidden></div>`;
  host.append(wrap);
  const btn = wrap.querySelector('#app-more-btn'), list = wrap.querySelector('#app-more-list');
  const paint = () => {
    const st = window.fiveEAccount?.status?.() || null;
    list.innerHTML = `<div class="app-more-head" role="presentation"><b>선생님</b><small><span class="app-more-dot" data-state="${st?.state || 'idle'}"></span>${st?.text || 'AI 연결 확인 중'}</small></div><div class="hdr-more-sep" role="separator"></div>`
      + '<div data-overflow-slot></div>'
      + TOOL_ROWS.map(it => { const k = it.key(); return `<button type="button" class="file-menu-item hdr-more-item" role="menuitem" data-common="${it.id}"><span class="hdr-more-ico">${icon(it.id)}</span><span class="hdr-more-name">${it.label}</span>${k ? `<kbd class="hdr-more-key">${k}</kbd>` : '<span></span>'}</button>`; }).join('')
      + '<div class="hdr-more-sep" role="separator"></div>'
      + visibleCommonItems().map(it => it.sep ? '<div class="hdr-more-sep" role="separator"></div>'
        : `<button type="button" class="file-menu-item hdr-more-item" role="menuitem" data-common="${it.id}"><span class="hdr-more-ico">${icon(it.id)}</span><span class="hdr-more-name">${typeof it.label === 'function' ? it.label() : it.label}</span>${it.key ? `<kbd class="hdr-more-key">${formatKey(it.key)}</kbd>` : '<span></span>'}</button>`).join('');
  };
  const paintOverflow = () => {
    // 1.8.0(A15): 좁아서 머리줄에서 넘친 단추가 있으면 이 메뉴 맨 위에(넘친 것만).
    const slot = list.querySelector('[data-overflow-slot]'); if (!slot) return;
    const rows = window.fiveEHeaderOverflow?.items?.() || [];
    if (rows.length) { const sep = document.createElement('div'); sep.className = 'hdr-more-sep'; sep.setAttribute('role', 'separator'); slot.replaceWith(...rows, sep); } else slot.remove();
  };
  list.addEventListener('click', e => {
    const row = e.target.closest?.('[data-common]');
    if (row) runCommon(row.dataset.common, { anchor: () => btn.getBoundingClientRect() });
  });
  registerTopMenu('app-more', btn, list, { onOpen: () => { paint(); paintOverflow(); } });
  paint();
  return wrap;
}

if (typeof window !== 'undefined') window.fiveECommon = { run: runCommon, items: COMMON_ITEMS };
