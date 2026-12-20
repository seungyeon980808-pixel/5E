// 앱 공통 단축키(12-11 결정 A03·A09·A20·A21): 한 일에 키 하나, 어느 화면에서든 같은 일.
// image(본체)·AI 창·exam(iframe)·hwp(편집기 iframe)·하네스(iframe) 어디에 초점이 있어도 이 표의 키는 같은 동작을 한다.
//  · 본체 문서: 아래 window 캡처 처리기가 받는다.
//  · exam·hwp 칸(같은 출처 iframe): 그 문서에 처리기를 달아 본체에서 돌린다(예전엔 키가 본체로 올라오지 않아 ⌘,·⌘/가 안 먹었다 — K2-11).
//  · 하네스(iframe): assets/harness/app.js가 matchGlobalShortcut으로 같은 표를 보고 본체에 {action:'global-key'}로 알린다.
// 키를 바꾸면 이 표만 고친다. 설정 › 단축키 목록(shortcut-catalog.js)·하네스 안내 글도 이 표의 키를 읽는다.
// 키 적는 법(shortcut-catalog와 같음): 'Mod' = 맥 ⌘·윈도우 Ctrl, 'Ctrl' = 맥에서도 ⌃, 'Alt' = ⌥·Alt.
import { IS_MAC, isTextEntryTarget } from './platform.js?v=1.7.0-four-session-integration';

// 전체 화면: 맥은 시스템과 같은 ⌃⌘F(설치판 윈도우 메뉴와 같은 키), 윈도우는 F11(⌃⌘F를 윈도우 글로 바꾸면 Ctrl+F가 되어 그림 찾기와 겹친다).
const fullscreenSpec = () => IS_MAC ? 'Ctrl+Mod+F' : 'F11';
export const GLOBAL_SHORTCUTS = [
  { id: 'find', spec: () => 'Mod+K', label: '찾기 (대화 · 자료 · 기능)' },
  { id: 'settings', spec: () => 'Mod+,', label: '설정' },
  { id: 'shortcuts', spec: () => 'Mod+/', label: '단축키 목록' },
  { id: 'color', spec: () => 'Mod+Shift+L', label: '화면 색 바꾸기' },
  { id: 'library', spec: () => 'Mod+Alt+L', label: '라이브러리' },
  { id: 'fullscreen', spec: fullscreenSpec, label: '전체 화면' },
  // 12-11 A18(바뀐 결정): 하네스 옆줄 접기 전용 키 ⌘B(윈도우 Ctrl+B). 글 입력에 초점이 있으면 굵게(⌘B)가 이긴다 — 아래 handler·하네스가 넘긴다.
  { id: 'side', spec: () => 'Mod+B', label: '옆줄 접기·펴기 (하네스)' },
];
export const globalShortcutSpec = id => GLOBAL_SHORTCUTS.find(s => s.id === id)?.spec() || '';

const CODE = { ',': 'Comma', '/': 'Slash', '\\': 'Backslash', '.': 'Period' };
const codeOf = key => CODE[key] || (/^[A-Z]$/.test(key) ? `Key${key}` : /^[0-9]$/.test(key) ? `Digit${key}` : key);
function parse(spec) {
  const parts = spec.split('+'), key = parts.pop(), mods = new Set(parts);
  return { code: codeOf(key), mod: mods.has('Mod'), ctrl: mods.has('Ctrl'), alt: mods.has('Alt'), shift: mods.has('Shift') };
}
// 키 자리(code)로 본다 — 맥 ⌥·한글 입력기에서는 글자(key)가 바뀐다.
export function keyMatches(event, spec) {
  if (!event || !spec) return false;
  const p = parse(spec);
  if (event.code !== p.code || !!event.altKey !== p.alt || !!event.shiftKey !== p.shift) return false;
  if (IS_MAC) return !!event.metaKey === p.mod && !!event.ctrlKey === p.ctrl;
  return !!event.ctrlKey === (p.mod || p.ctrl) && !event.metaKey;
}
// 이 키가 공통 단축키면 그 id, 아니면 ''.
export function matchGlobalShortcut(event) {
  if (!event || event.repeat || event.isComposing) return '';
  return GLOBAL_SHORTCUTS.find(s => keyMatches(event, s.spec()))?.id || '';
}

// 12-11 원칙 ⑤: 맥에서 ⌥+글자는 특수 글자를 친다(⌥O ø · ⌥G © · ⌥I ˆ · ⌥P π · ⌥V √). 5E가 단축키로 쓰는(썼던) 이 다섯 키는
// 글 입력칸에 초점이 있어도 글자가 들어가지 않게 막는다(키 동작은 그대로 — ⌥V 클립보드처럼 입력칸에서도 여는 키는 연다).
// 윈도우 Alt+글자는 글자를 치지 않으므로(key가 그 글자 그대로) 막지 않는다. hwp 문서는 한글식 키가 따로 받으므로 뺀다.
export const ALT_GLYPH_CODES = ['KeyO', 'KeyG', 'KeyI', 'KeyP', 'KeyV'];
export function isAltGlyphKey(event) {
  if (!event?.altKey || event.metaKey || event.ctrlKey || event.shiftKey || !ALT_GLYPH_CODES.includes(event.code)) return false;
  const key = String(event.key || '');
  if (key !== 'Dead' && key.toLowerCase() === event.code.slice(3).toLowerCase()) return false;
  return isTextEntryTarget(event.target);
}

const shown = (doc, sel) => { const n = doc.querySelector(sel); return !!n && !n.hidden && n.getClientRects().length > 0; };

// 공통 단축키 실행. 하네스가 켜져 있으면 라이브러리·화면 색은 하네스 쪽 길(옆줄과 같은 동작)로 간다.
export async function runGlobalShortcut(id, doc = document) {
  const win = doc.defaultView;
  if (id === 'find') { win.fiveECommandPalette?.toggle(); return true; }
  if (id === 'settings') { win.fiveECommon?.run('settings'); return true; }
  // ⌘/ = 설정 › 단축키(12-11 원칙 ②). 공통 메뉴가 아직 없으면 설정 열기 알림을 바로 보낸다.
  if (id === 'shortcuts') { if (!win.fiveECommon?.run('help')) win.dispatchEvent(new CustomEvent('5e:open-settings', { detail: { page: 'shortcuts' } })); return true; }
  if (id === 'fullscreen') { win.fiveEToggleFullscreen?.(); return true; }
  if (id === 'side') { win.fiveEHarnessToggleSide?.(); return !!win.fiveEHarnessToggleSide; }
  if (id === 'color') {
    if (win.fiveEColorNext) { win.fiveEColorNext(); return true; }
    const { getColorMode, nextColorMode, setColorMode } = await import('./color-mode.js?v=1.7.0-four-session-integration');
    setColorMode(nextColorMode(getColorMode(doc.documentElement)));
    return true;
  }
  if (id === 'library') {
    if (win.fiveEHarnessLibrary) { win.fiveEHarnessLibrary(); return true; }
    const open = doc.getElementById('exam-library-open');
    if (open && !open.disabled) { open.click(); return true; }
    return false;
  }
  return false;
}

// AI 창이 열려 있으면 라이브러리 키는 AI 창이 받는다(AI 작업으로 불러올 라이브러리 — 같은 ⌥⌘L).
function ownedByAiPanel(id, doc) {
  return id === 'library' && shown(doc, '#ai-image-panel');
}

// ⌘\(12-11 A18 바뀐 결정): 「초점 있는 칸 접기」 — image는 도구·속성 두 패널(panel-heads.js), 하네스는 결과물 칸(하네스 문서),
// hwp는 오른쪽 「문서의 그림」 칸(exam은 12-11 B01로 옆 목록 칸이 없어져 접을 칸이 없다). 옆줄 접기는 ⌘B.
function collapseFocusedPane(frameDoc, doc) {
  if (doc.defaultView?.fiveELibraryTogglePreview?.()) return true; // library가 떠 있으면 미리보기 칸(12-11 A4)
  if (doc.defaultView?.fiveEHwpToggleFigures?.()) return true; // hwp: 오른쪽 「문서의 그림」 칸(12-11 개편으로 왼쪽 칸 없앰)
  return false;
}
// hwp 문서 편집기(늘 글 편집 중)에서는 한글식 키가 이긴다: ⌘B 굵게, ⇧⌘L 왼쪽 정렬(한글 Ctrl+Shift+L). 글 입력칸·글상자에서도 ⌘B는 굵게.
const inHwpDoc = frameDoc => !!frameDoc?.defaultView?.frameElement?.closest?.('#rhwp-exam-workspace');
const boldWins = (event, frameDoc) => isTextEntryTarget(event.target) || inHwpDoc(frameDoc);

function handler(doc, { frame = false } = {}) {
  const win = doc.defaultView;
  return event => {
    if (event.defaultPrevented) return;
    const frameDoc = frame ? event.target?.ownerDocument || null : null;
    if (isAltGlyphKey(event) && !inHwpDoc(frameDoc)) { event.preventDefault(); return; }
    if (frame && keyMatches(event, 'Mod+\\') && collapseFocusedPane(frameDoc, doc)) { event.preventDefault(); event.stopPropagation(); return; }
    const id = matchGlobalShortcut(event);
    if (!id || ownedByAiPanel(id, doc)) return;
    if (id === 'side' && (!win.fiveEHarnessToggleSide || boldWins(event, frameDoc))) return;
    if (id === 'color' && inHwpDoc(frameDoc)) return;
    event.preventDefault();
    event.stopPropagation();
    void runGlobalShortcut(id, doc);
  };
}

// exam·hwp 칸(같은 출처 iframe)의 문서에도 단다. 늦게 생기거나 다시 불러오는 iframe도 잡는다.
const FRAME_HOSTS = '#exampool-sheet-workspace iframe, #rhwp-exam-workspace iframe';
function hookFrames(doc, onKey) {
  const hook = frame => {
    try {
      const d = frame.contentDocument;
      if (d && !d.__fiveEGlobalKeys) { d.__fiveEGlobalKeys = true; d.addEventListener('keydown', onKey, true); }
      d?.querySelectorAll('iframe').forEach(inner => { if (!inner.__fiveEGlobalLoad) { inner.__fiveEGlobalLoad = true; inner.addEventListener('load', () => hook(inner)); } hook(inner); });
    } catch { /* 다른 출처 — 건너뜀 */ }
    if (!frame.__fiveEGlobalLoad) { frame.__fiveEGlobalLoad = true; frame.addEventListener('load', () => hook(frame)); }
  };
  const scan = () => doc.querySelectorAll(FRAME_HOSTS).forEach(hook);
  scan();
  let queued = false;
  new MutationObserver(records => {
    if (queued || !records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.tagName === 'IFRAME' || n.querySelector?.('iframe'))))) return;
    queued = true; requestAnimationFrame(() => { queued = false; scan(); });
  }).observe(doc.body, { childList: true, subtree: true });
}

export function initGlobalShortcuts(doc = document) {
  const win = doc.defaultView;
  if (win.__fiveEGlobalShortcuts) return;
  win.__fiveEGlobalShortcuts = true;
  win.addEventListener('keydown', handler(doc), true);
  hookFrames(doc, handler(doc, { frame: true }));
  win.fiveEGlobalShortcut = id => runGlobalShortcut(id, doc);
}
