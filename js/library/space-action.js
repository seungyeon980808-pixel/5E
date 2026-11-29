// One visual hint names the same ready action that the Space handler executes.
export function markSpaceAction(container, button) {
  const target = button && !button.disabled && !button.hidden ? button : null;
  const marked = [...container.querySelectorAll('[data-space-next]')]
    .filter((previous) => !(previous.closest('.workbench-assignment') && !container.matches('.workbench-assignment')));
  // 11-29: 같은 단추면 속성을 다시 붙이지 않음 — 회전 테두리 애니메이션이 처음부터 다시 돌며 튐
  if (target && marked.length === 1 && marked[0] === target) return;
  if (!target && !marked.length) return;
  for (const previous of marked) {
    if (previous === target) continue;
    previous.removeAttribute('data-space-next');
    previous.removeAttribute('aria-keyshortcuts');
  }
  if (target && !target.hasAttribute('data-space-next')) {
    target.dataset.spaceNext = '';
    target.setAttribute('aria-keyshortcuts', 'Space');
  }
}

export function loadSpaceActionStyle(doc = document) {
  if (doc.querySelector('link[data-space-action-style]')) return;
  const link = doc.createElement('link');
  link.rel = 'stylesheet'; link.dataset.spaceActionStyle = '';
  link.href = new URL('../../css/library-space-action.css?v=1.7.0-four-session-integration', import.meta.url).href;
  doc.head.append(link);
}
