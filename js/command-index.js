// ⌘K 기능 찾기의 목록(1.7.3 시안 17 「모든 단추·메뉴·설정」 · 시안 28 「키를 뺀 것은 ⌘K로」).
//  · 단추·메뉴: 지금 화면의 단추와 펼침 메뉴 줄을 그때그때 읽는다(새 단추를 더해도 따로 적을 필요 없음).
//  · 이름을 다듬을 단추(테마 단추처럼 상태 글만 있는 것), 단추가 없고 키로만 되던 것(복제·한 겹 위로…), 설정 창 칸은 아래 표.
//  · 키가 있으면 옆에 보여 준다(shortcut-catalog.js 표기 한 가지). 최근 쓴 것 · 최근 검색어 5개는 이 기기에만 기억.
import { formatKeys } from './shortcut-catalog.js?v=1.7.0-four-session-integration';
import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';
import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { state } from './state.js?v=1.7.0-four-session-integration';
import { jsonClone } from './json-clone.js?v=1.7.0-four-session-integration';

const click = selector => () => document.querySelector(selector)?.click();

// 그림 화면 키를 캔버스에 그대로 보낸다(transform.js·panel-heads.js가 받는 것과 같은 길 — 새 동작을 만들지 않음).
function press(code, key, { mod = false, shift = false } = {}) {
  (document.getElementById('canvas') || document).dispatchEvent(new KeyboardEvent('keydown', {
    code, key, shiftKey: shift, metaKey: mod && IS_MAC, ctrlKey: mod && !IS_MAC, bubbles: true, cancelable: true,
  }));
}

// 맨 앞으로 / 맨 뒤로(시안 28: 키를 더 늘리지 않고 ⌘K에서만). 잠긴 것은 그대로, 고른 것끼리의 앞뒤 순서는 지킨다.
function moveToEdge(edge) {
  const picked = new Set(state.get().selectedIds || []);
  if (!picked.size) return;
  state.update(s => {
    const moving = s.objects.filter(o => picked.has(o.id) && !o.locked);
    if (!moving.length) return;
    const rest = s.objects.filter(o => !moving.includes(o));
    const next = edge === 'front' ? [...rest, ...moving] : [...moving, ...rest];
    if (next.every((o, i) => o === s.objects[i])) return;
    s.undoStack.push(jsonClone(s.objects)); s.redoStack = [];
    s.objects = next;
  });
}

// 설정 창 칸: 창을 연 뒤 그 이름이 적힌 칸으로 옮겨 준다(창 모양이 바뀌어도 이름으로 찾음 — 못 찾으면 창만 연다).
function openSetting(text) {
  return () => {
    // 1.8.0(A14): 설정은 공통 메뉴 한 길(window.fiveECommon) — 머리줄 설정 단추 메뉴는 뺐다.
    window.fiveECommon?.run('settings');
    requestAnimationFrame(() => {
      const dialog = [...document.querySelectorAll('.modal-overlay:not([hidden]) [role="dialog"]')].pop();
      if (!dialog) return;
      const hit = [...dialog.querySelectorAll('label, h3, button, .modal-label, legend, .ag-r .t')].find(n => n.textContent.includes(text));
      if (!hit) return;
      dialog.showFor?.(hit);
      hit.scrollIntoView({ block: 'center' });
      const field = hit.matches('label') && hit.htmlFor ? document.getElementById(hit.htmlFor) : hit.querySelector('input,select,button') || hit.closest('section')?.querySelector('input,select,button');
      (field || (hit.matches('button') ? hit : null))?.focus({ preventScroll: true });
    });
  };
}

// [id, 이름, 묶음, 키(shortcut-catalog 꼴), 찾기 말, 실행, 있을 때만 보일 단추]
const FIXED = [
  ['undo', '실행 취소', '편집', 'Mod+Z', ['되돌리기', 'undo'], click('#undo-btn')],
  ['redo', '다시 실행', '편집', 'Mod+Shift+Z', ['redo', '재실행'], click('#redo-btn')],
  ['duplicate', '복제', '편집', 'Mod+D', ['duplicate', '복사해 하나 더'], () => press('KeyD', 'd', { mod: true })],
  ['layer-up', '한 겹 위로', '편집', [['Mod+]'], ['PageUp']], ['앞으로', '겹침', '순서', 'bring forward'], () => press('BracketRight', ']', { mod: true })],
  ['layer-down', '한 겹 아래로', '편집', [['Mod+['], ['PageDown']], ['뒤로', '겹침', '순서', 'send backward'], () => press('BracketLeft', '[', { mod: true })],
  ['layer-front', '맨 위로(맨 앞으로)', '편집', '', ['맨 앞', '겹침', '순서', 'front'], () => moveToEdge('front')],
  ['layer-back', '맨 아래로(맨 뒤로)', '편집', '', ['맨 뒤', '겹침', '순서', 'back'], () => moveToEdge('back')],
  ['select-all', '모두 고르기', '편집', 'Mod+A', ['전체 선택'], () => press('KeyA', 'a', { mod: true })],
  ['grid-step-up', '격자 간격 늘리기', '보기', '', ['격자', '간격', '모눈'], click('.gm-step-btns [data-step="1"]'), '.gm-step-btns [data-step="1"]'],
  ['grid-step-down', '격자 간격 줄이기', '보기', '', ['격자', '간격', '모눈'], click('.gm-step-btns [data-step="-1"]'), '.gm-step-btns [data-step="-1"]'],
  ['grid', '격자 보이기', '보기', "Mod+'", ['격자 켜기', '격자 끄기', '모눈', 'grid'], click('#grid-btn'), '#grid-btn'],
  ['snap', '자동 정렬(스냅) 켜기·끄기', '보기', 'Mod+Shift+;', ['스냅', 'snap'], click('#auto-snap-btn'), '#auto-snap-btn'],
  ['hints', '단축키 늘 보이기', '보기', '', ['단축키 보이기'], openSetting('단추에 단축키 늘 보이기')],
  ['theme', '화면 색 바꾸기', '보기', 'Mod+Shift+L', ['테마', '다크', '라이트', '네이비', '화면 색'], () => import('./color-mode.js?v=1.7.0-four-session-integration').then(m => m.setColorMode(m.nextColorMode()))],
  ['center', '가운데 고정', '보기', '', ['화면 고정', '캔버스 잠금', '자유 이동', '기준 좌표 고정'], click('#center-view-btn'), '#center-view-btn'],
  ['panel-left', '도구 패널 접기·펴기', '보기', '', ['패널 하나씩', '왼쪽 패널'], click('#drawer-left-toggle'), '#drawer-left-toggle'],
  ['panel-right', '속성 패널 접기·펴기', '보기', '', ['패널 하나씩', '오른쪽 패널'], click('#drawer-right-toggle'), '#drawer-right-toggle'],
  ['panels', '두 패널 한꺼번에 접기·펴기', '보기', 'Mod+\\', ['패널', '화면 정리'], () => press('Backslash', '\\', { mod: true })],
  ['defaults', '도구 기본값', '설정', '', ['기본값', '선 굵기 기본', 'defaults'], () => window.fiveESettingsAction?.('defaults')],
  ['font-defaults', '기본 글꼴', '설정', '', ['글꼴', '폰트'], () => window.fiveESettingsAction?.('fonts')],
  ['backup', '백업 만들기', '파일', '', ['백업', '설정 저장하기', '내보내기'], () => window.fiveESettingsAction?.('backup')],
  ['restore', '백업에서 복원', '파일', '', ['복원', '설정 불러오기'], () => window.fiveESettingsAction?.('restore')],
  ['share', 'AI 작업 링크 공유', '파일', '', ['공유', '링크'], click('#sharing-btn'), '#sharing-btn'],
  ['shortcuts', '단축키 목록', '도움말', 'Mod+/', ['단축키 도움말', '단축키', 'shortcut'], () => window.fiveECommon?.run('help')],
  ['preferences', '설정', '설정', 'Mod+,', ['환경 설정', 'preferences'], () => window.fiveECommon?.run('settings')],
  ['bug', '버그 신고', '도움말', '', ['오류', '문제 신고', 'bug'], () => window.fiveECommon?.run('bug')],
  ['connect', 'AI 연결', '설정', '', ['로그인', 'ChatGPT', 'Codex', 'Gemini'], () => window.fiveECommon?.run('connect')],
  ['mode', 'Pro ↔ Lite 바꾸기', '보기', 'Alt+M', ['Pro', 'Lite', '화면 구성'], () => window.fiveECommon?.run('mode')],
  ['fullscreen', '전체 화면', '보기', 'Ctrl+Mod+F', ['전체화면', 'fullscreen'], () => window.fiveECommon?.run('fullscreen')],
  // 설정 창 칸
  ['pref-size', '화면 크기', '설정', '', ['글씨 크기', '패널 크기'], openSetting('화면 크기')],
  ['pref-colors', '화면 색 순서', '설정', '', ['테마 순서'], openSetting('화면 색')],
  ['pref-platform', '단축키 기준 (Mac · Windows)', '설정', '', ['맥', '윈도우', '단축키 기준'], openSetting('단축키 기준')],
  ['pref-grid', '격자 시작 값 (보이기 · 진하기 · 간격)', '설정', '', ['격자', '진하기', '간격', '시작 시 표시'], openSetting('캔버스 격자')],
  ['pref-memo', '문항별 메모 지우기', '설정', '', ['메모'], openSetting('문항별 메모')],
  ['pref-print', '인쇄 비교 이미지 관리', '설정', '', ['인쇄 비교'], openSetting('인쇄 비교')],
].map(([id, label, category, keys, keywords, run, needs]) => ({ id: `fixed:${id}`, label, category, keys, keywords, run, needs }));

const SKIP = '#canvas, .modal-overlay, #ai-image-panel, #rhwp-exam-workspace, #exampool-sheet-workspace, #start-screen, .ow-back, .unified-library-overlay, .cbs, .cbs-menu, .text-editor-overlay, [data-command-palette]';
const MENUS = '[role="menu"], .tool-chooser';
const CATEGORY = [
  ['#file-menu-list', '파일'], ['#canvas-lock-menu, .canvas-zoom-menu', '보기'],
  ['#tool-list, .tool-chooser, #panel-left', '도구'], ['#inspector, #panel-right', '속성'],
  ['.image-workflow-hub', '아래 줄'], ['.app-shell-header', '맨 위 줄'],
];
const KEY_IN_TITLE = /\s*[(（]([^()（）]*)[)）]\s*$/;

// 단추 안 키 글자(<kbd>·.menu-kbd 등)는 이름이 아니라 키 칸 몫 — 「확대⌘+」처럼 이름에 붙어 보이던 것(1.7.3 대조 검수 12-03).
const KEY_PARTS = 'kbd, .menu-kbd, .chooser-key, .ui-kbd-hint, .insp-key';
function textWithoutKeys(el) {
  if (!el.querySelector(KEY_PARTS)) return el.textContent || '';
  const copy = el.cloneNode(true);
  copy.querySelectorAll(KEY_PARTS).forEach(k => k.remove());
  return copy.textContent || '';
}
function nameOf(el) {
  const raw = el.dataset.scName || el.getAttribute('aria-label') || el.getAttribute('title') || textWithoutKeys(el);
  return raw.replace(KEY_IN_TITLE, '').replace(/\s*·\s*[⌘⌥⇧\w+]+$/, '').replace(/\s+/g, ' ').trim();
}
function keyOf(el) {
  const fromTitle = (el.getAttribute('title') || '').match(KEY_IN_TITLE)?.[1] || '';
  if (/^(?:[⌘⌥⇧⌃]+.|Ctrl\+|Alt\+|Shift\+|[A-Z]$|F\d+$|Esc$)/.test(fromTitle)) return fromTitle;
  return el.querySelector('.menu-kbd, .chooser-key, kbd')?.textContent?.trim() || '';
}
const visible = el => el.getClientRects().length > 0;

// 지금 화면의 단추·메뉴 줄. 같은 이름·묶음은 하나만.
export function collectDomCommands(root = document) {
  const seen = new Set(FIXED.map(c => c.needs).filter(Boolean));
  const out = [], names = new Set();
  for (const el of root.querySelectorAll('button, [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')) {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest(SKIP)) continue;
    if ([...seen].some(selector => { try { return el.matches(selector); } catch { return false; } })) continue;
    const menu = el.closest(MENUS);
    if (!visible(el) && !(menu && (!menu.id || !/^ai-/.test(menu.id)))) continue;
    const label = nameOf(el);
    if (label.length < 2 || label.length > 40 || !/[\p{L}]/u.test(label)) continue;
    const category = CATEGORY.find(([selector]) => el.closest(selector))?.[1] || '기능';
    const dedupe = `${label}·${category}`;
    if (names.has(dedupe)) continue;
    names.add(dedupe);
    out.push({ id: `dom:${el.id || dedupe}`, label, category, keyText: keyOf(el), keywords: [], run: () => el.click() });
  }
  return out;
}

export function fixedCommands() {
  return FIXED.filter(c => !c.needs || document.querySelector(c.needs));
}

export const keyTextOf = command => command.keyText || (command.keys ? formatKeys(command.keys) : '');

// 최근 쓴 것(id) · 최근 검색어 — 이 기기에만.
const USED_KEY = '5e.commandPalette.recentUsed', QUERY_KEY = '5e.commandPalette.recentQueries';
const read = key => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
const write = (key, list) => { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* 기억만 못 함 */ } };
export const recentUsed = () => read(USED_KEY);
export const recentQueries = () => read(QUERY_KEY).slice(0, 5);
export function rememberUse(id, query) {
  write(USED_KEY, [id, ...recentUsed().filter(x => x !== id)].slice(0, 20));
  const q = String(query || '').trim();
  if (q) write(QUERY_KEY, [q, ...read(QUERY_KEY).filter(x => x !== q)].slice(0, 5));
}
