import { withoutCanvasRecords } from './canvas-mutations.js?v=1.7.0-four-session-integration';
import { hasBlockingModal } from './platform.js?v=1.7.0-four-session-integration';
// Effects belong to workflow entries, never to arbitrary HTML buttons or overlays.
const CORE_IDS = new Set(['exam-library-open', 'ai-image-install-open', 'graph-tool-open']);
const WORKFLOW_SURFACES = {
  'exam-library-open':'.unified-library-overlay',
  'ai-image-install-open':'#ai-image-panel',
  'graph-tool-open':'#graph-modal-overlay',
};

export function initButtonDesign(doc = document) {
  if (doc.documentElement.dataset.buttonDesignReady === 'true') return;
  doc.documentElement.dataset.buttonDesignReady = 'true';
  const decorate = root => {
    const selector = [...CORE_IDS].map(id => `#${id}`).join(',');
    const buttons = root.matches?.(selector) ? [root] : [];
    buttons.push(...root.querySelectorAll?.(selector) || []);
    for (const button of buttons) {
      button.classList.add('ui-core-action');
    }
  };
  const syncOpenStates = () => {
    for (const [id, selector] of Object.entries(WORKFLOW_SURFACES)) {
      const button = doc.getElementById(id);
      if (!button) continue;
      // These known surfaces use only IDs and one class. Resolve them directly
      // instead of rescanning all retained workspaces for every DOM mutation.
      const surfaces = selector.split(',').flatMap(value => {
        const token = value.trim();
        return token.startsWith('#') ? [doc.getElementById(token.slice(1))].filter(Boolean)
          : [...doc.getElementsByClassName(token.slice(1))];
      });
      const open = surfaces.some(surface => !surface.hidden);
      if (button.dataset.workflowOpen !== String(open)) button.dataset.workflowOpen = String(open);
      // 「한글에 넣기」는 메뉴가 없는 바로 실행 단추라 aria-expanded를 달지 않는다(10-20 입구 통일).
      // 「그래프」는 AI 창으로 열려 편집기(#graph-modal-overlay) 열림과 맞지 않아 aria-expanded를 달지 않는다.
      if (id !== 'exam-send' && id !== 'graph-tool-open' && button.getAttribute('aria-expanded') !== String(open)) button.setAttribute('aria-expanded', String(open));
    }
  };
  decorate(doc.body);
  const observer = new MutationObserver(all => {
    // 12-02: 캔버스 장면을 다시 그린 기록은 단추와 관계없다 — 노드마다 decorate하지 않는다.
    const records = withoutCanvasRecords(all);
    if (!records.length) return;
    for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) decorate(node);
    syncOpenStates();
  });
  observer.observe(doc.body, { childList: true, subtree: true, attributes:true, attributeFilter:['hidden'] });
  syncOpenStates();
  // 1.8.0 개편(태그 6): 그래프·AI 이미지·오브젝트는 index.html에서 바로 캔버스 아래 떠 있는 도구 줄의 핵심 셋(.image-workflow-hub)으로 둔다.
  const hub = doc.querySelector('.image-workflow-hub');
  // 도구 줄 핵심 기능 단축키 — ⌥ + 첫 글자(윈도우 Alt). G 그래프 · I AI 이미지. 오브젝트는 ⌘F 하나(object-window.js, 12-11 A03 — 옛 ⌥O 뺌).
  // 12-11 A03·A20: 라이브러리는 앱 공통 ⌥⌘L 하나(js/global-shortcuts.js) — 옛 ⌥L은 뺐다(data-bottom-feature 표시는 단추 설명용으로 둔다).
  if (hub && !doc.documentElement.dataset.libraryShortcut) {
    doc.documentElement.dataset.libraryShortcut = 'on';
    const FEATURES = { g: ['graph-tool-open', 'graph'], i: ['ai-image-install-open', 'image'] };
    for (const [id, name] of [...Object.values(FEATURES), ['object-window-open', 'object'], ['exam-library-open', 'library']]) doc.getElementById(id)?.setAttribute('data-bottom-feature', name);
    doc.addEventListener('keydown', event => {
      if (event.isComposing) return;
      // 1.7.3(사용자 11-30): ⌥ + 글자(키 두 개). 맥에서 ⌥ 글자는 특수 문자를 치므로 글자 대신 키 자리(code)로 보고, 글 칸 안에서는 받지 않는다.
      const alt = event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey;
      const letter = /^Key[A-Z]$/.test(event.code || '') ? event.code.slice(3).toLowerCase() : event.key?.toLowerCase();
      // 1.7.3 시안 28: 옛 ⇧⌘ + 글자(⇧⌘L·⇧⌘G·⇧⌘I)는 뺐다 — ⌥ + 글자만 받는다. ⇧⌘G는 다른 프로그램처럼 「묶음 풀기」(transform.js).
      if (!alt) return;
      if (event.defaultPrevented || event.repeat) return;
      if (alt && event.target?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""], .text-editor-overlay')) return;
      const feature = FEATURES[letter];
      if (!feature) return;
      const ai = doc.getElementById('ai-image-panel');
      if (ai && !ai.hidden) return;// AI 창이 열려 있으면 그 창이 받는다
      // 다른 창(오브젝트 창·라이브러리·확인 창·5E_hwp 등)이 떠 있으면 그 뒤에 새 창을 열지 않는다(F072·F076·F089).
      if (hasBlockingModal()) return;
      const target = doc.getElementById(feature[0]);
      if (!target || target.disabled) return;
      if (target.offsetParent === null) return;
      event.preventDefault(); target.click();
    });
  }
  if (hub && !doc.getElementById('exam-pool-open')) {
    const examPool = doc.createElement('button');
    examPool.id = 'exam-pool-open'; examPool.type = 'button';
    examPool.className = 'object-search-trigger'; examPool.disabled = true;
    examPool.textContent = '5E_ExamPool'; examPool.title = '5E_exam · 준비 중';
    hub.append(examPool);
  }
  const clickAnimations = new WeakMap();
  doc.addEventListener('click', event => {
    const button = event.target.closest?.('.ui-core-action');
    // 그라파이트(Pro)에서는 누를 때 커지는 장식 효과를 쓰지 않는다.
    if (doc.documentElement.dataset.mode !== 'lite') return;
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true'
      || doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    clickAnimations.get(button)?.cancel();
    clickAnimations.set(button, button.animate([
      { scale:'1' }, { scale:'1.03', offset:.4 }, { scale:'1' },
    ], { duration:200, easing:'cubic-bezier(.2,.8,.2,1)' }));
  }, true);
  // Only the hovered core action revolves; idle and hidden controls do no loop work.
  doc.addEventListener('visibilitychange', () => {
    doc.documentElement.dataset.uiMotionPaused = String(doc.hidden);
  });
}
