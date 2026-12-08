// AI 결과 편집 「원본 · 수정본 · 비교」를 키로(1.7.3 우선순위 카드 6·16·24, 결정 24-A 「상황별로 나눔」).
//  · 그림 칸에서 Tab = 원본 → 수정본 → 비교 → 원본(⇧Tab 거꾸로).
//  · 자르기 도구를 쥐고 있으면 Tab은 지금처럼 자르기 모양 바꾸기(ai-image-crop-pieces.js·crop-region.js가 받음 — 여기서는 비켜 줌).
//  · 입력 칸·단추에 초점이 있으면 원래 Tab(초점 옮기기, ai-panel.js 초점 가두기).
//  · ⌥1 · ⌥2 · ⌥3 바로 가기, ⌥를 누르고 있을 때만 단추에 키를 보여 준다. ⌥3은 마지막에 고른 비교 방식(처음엔 좌우).
//  · 변환 · 생성에는 키를 달지 않는다.
import { formatKey } from './shortcut-catalog.js?v=1.7.0-four-session-integration';
import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';

const LAST_KEY = '5e.ai.lastCompareMode';
const COMPARE_MODES = ['side-by-side', 'stacked', 'slider'];
// 12-04: 칸 폭 손잡이(role="separator", 변환에도 생김)도 원래 Tab — 그림 칸 보기 바꾸기가 Tab을 가져가 초점이 손잡이에 갇혔다.
const CONTROL = 'input, textarea, select, button, summary, a[href], [contenteditable]:not([contenteditable="false"]), [role="button"], [role="menuitem"], [role="tab"], [role="option"], [role="slider"], [role="separator"]';

const panelEl = () => document.getElementById('ai-image-panel');
const pointerFocused = new WeakSet();
const readLast = () => { try { const v = localStorage.getItem(LAST_KEY); return COMPARE_MODES.includes(v) ? v : 'side-by-side'; } catch { return 'side-by-side'; } };
const writeLast = mode => { try { localStorage.setItem(LAST_KEY, mode); } catch { /* 기억만 못 함 */ } };

function controls(panel) {
  const root = panel.querySelector('.ai-compare-controls');
  if (!root || !root.getClientRects().length) return null;
  const by = mode => root.querySelector(`[data-ai-layout-mode="${mode}"]`);
  return { root, source: by('source'), result: by('result'), side: by('side-by-side'), stacked: by('stacked'), slider: root.querySelector('[data-ai-compare]'), summary: root.querySelector('[data-ai-compare-menu-label]') };
}

// 지금 보기: source · result · compare
function currentView(panel) {
  if (panel.querySelector('.ai-results')?.classList.contains('is-wipe-comparing')) return 'compare';
  const layout = panel.dataset.aiLayout;
  return layout === 'source' ? 'source' : layout === 'result' ? 'result' : layout ? 'compare' : 'result';
}

function show(panel, view) {
  const c = controls(panel);
  if (!c || currentView(panel) === view) return !!c;
  if (view === 'source') c.source?.click();
  else if (view === 'result') c.result?.click();
  else {
    const last = readLast();
    const button = last === 'slider' && c.slider && !c.slider.hidden ? c.slider : last === 'stacked' ? c.stacked : c.side;
    button?.click();
  }
  return true;
}

function ready(panel, event) {
  if (!panel || panel.hidden || panel.inert || !panel.getClientRects().length) return false;
  if (event.defaultPrevented || event.isComposing) return false;
  if (document.querySelector('dialog[open], .modal-overlay:not([hidden]):not(#ai-image-panel)')) return false;
  // 비교 창(ai-comparison.js) 같은 다른 대화 창이 떠 있으면 그 창이 Tab을 쓴다.
  return ![...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(d => !panel.contains(d) && d.getClientRects().length);
}

function decorate(panel) {
  const c = controls(panel);
  if (!c) return;
  for (const [el, n] of [[c.source, 1], [c.result, 2], [c.summary, 3]]) {
    if (!el) continue;
    const label = formatKey(`Alt+${n}`);
    if (el.dataset.aiAltKey !== label) el.dataset.aiAltKey = label;
    el.setAttribute('aria-keyshortcuts', `Alt+${n}`);
  }
}

function setAltHeld(on) {
  const panel = panelEl();
  if (!panel) return;
  if (on) { decorate(panel); panel.dataset.aiAltHeld = 'true'; } else delete panel.dataset.aiAltHeld;
}

const STYLE = `#ai-image-panel[data-ai-alt-held] [data-ai-alt-key]::after{content:attr(data-ai-alt-key);margin-left:5px;padding:0 4px;border-radius:4px;background:var(--ds-kbd,rgba(127,127,127,.2));color:var(--ds-ink-2,inherit);font:600 11px/1.5 "IBM Plex Mono",monospace;vertical-align:1px}`;

export function initAiViewKeys(doc = document) {
  if (doc.documentElement.dataset.aiViewKeys) return;
  doc.documentElement.dataset.aiViewKeys = 'on';
  const style = doc.createElement('style');
  style.dataset.aiViewKeys = '';
  style.textContent = STYLE;
  doc.head.append(style);

  // 마지막 비교 방식 기억(처음엔 좌우)
  doc.addEventListener('click', event => {
    const panel = panelEl();
    const button = event.target.closest?.('[data-ai-layout-mode="side-by-side"], [data-ai-layout-mode="stacked"], [data-ai-compare]');
    if (!panel || !button || !panel.contains(button)) return;
    writeLast(button.matches('[data-ai-compare]') ? 'slider' : button.dataset.aiLayoutMode);
  }, true);

  // 마우스로 눌러 초점을 받은 단추 — Tab을 누르면 초점 옮기기 대신 보기 바꾸기.
  let lastPointerAt = 0;
  doc.addEventListener('pointerdown', () => { lastPointerAt = performance.now(); }, true);
  doc.addEventListener('focusin', event => {
    if (performance.now() - lastPointerAt < 600) pointerFocused.add(event.target); else pointerFocused.delete(event.target);
  }, true);

  doc.addEventListener('keydown', event => {
    const panel = panelEl();
    if (event.key === 'Alt' && !event.metaKey && !event.ctrlKey) { if (panel && !panel.hidden) setAltHeld(true); return; }
    if (!ready(panel, event)) return;
    const target = event.target instanceof Element ? event.target : null;
    const typing = !!target?.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]), textarea, select, [contenteditable]:not([contenteditable="false"])');

    // ⌥1 · ⌥2 · ⌥3 (맥 ⌥ 글자는 특수 문자가 되므로 자판 자리로 받는다)
    const digit = /^Digit[123]$/.test(event.code || '') ? Number(event.code.slice(5)) : 0;
    if (digit && event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey && !typing) {
      if (show(panel, ['source', 'result', 'compare'][digit - 1])) { event.preventDefault(); event.stopImmediatePropagation(); }
      return;
    }

    if (event.key !== 'Tab' || event.altKey || event.metaKey || event.ctrlKey) return;
    if (panel.dataset.aiCropActive === 'true') return;// 자르기 쥐었을 땐 Tab = 자르기 모양(그쪽이 받음)
    const focused = doc.activeElement;
    // 입력 칸·단추: 원래 Tab. 12-07 밤(사용자 「Tab이 옆으로 샌다」): 마우스로 누른 단추(원본·점 등)에 초점이 남아 있으면
    // Tab이 초점 옮기기가 되어 옆 단추로 샜다 — 글자 입력 칸이거나 키보드로 옮겨 온 초점(:focus-visible)일 때만 원래 Tab.
    // 원본 칸 낱장(role=option)은 Tab = 다음 그림(js/ai-composition-inpane.js).
    if (focused && focused !== doc.body && focused !== panel && focused.matches?.(CONTROL)) {
      // :focus-visible은 크롬에서 키를 누르는 순간 켜져 쓸 수 없다 — 초점이 마우스로 왔는지를 따로 기억한다(pointerFocused).
      if (typing || focused.closest?.('.ai-composition-layer') || !pointerFocused.has(focused)) return;
      focused.blur?.();
    }
    if (focused && focused !== doc.body && !panel.contains(focused)) return;
    const order = ['source', 'result', 'compare'];
    const now = order.indexOf(currentView(panel));
    const next = order[(now + (event.shiftKey ? order.length - 1 : 1)) % order.length];
    if (show(panel, next)) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);

  const release = () => setAltHeld(false);
  doc.addEventListener('keyup', event => { if (event.key === 'Alt' || !event.altKey) release(); }, true);
  doc.defaultView?.addEventListener('blur', release);
  // 다른 키와 함께 누르면(⌥1 등) 표시는 그대로 두되, 마우스를 누르면 끈다.
  doc.addEventListener('pointerdown', event => { if (!event.altKey) release(); }, true);
}
