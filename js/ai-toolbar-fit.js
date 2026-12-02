// 1.7.3 F116(시안 29-좁은화면 7 B): AI 결과 가운데 위 도구 줄은 한 줄을 지킨다.
// 칸이 모자라면 줄에 data-ai-fit="compact"를 달아 「좌우맞춤」은 아이콘만, 「라벨·코멘트 표시」 두 스위치는 눈 아이콘 하나로 접고
// 눌렀을 때 「보이기: ✓라벨 ✓코멘트」 메뉴를 보인다. 메뉴 항목은 진짜 스위치(라벨·코멘트 표시)를 대신 눌러 준다.
import { registerEscapeLayer } from './escape-layers.js?v=1.7.0-four-session-integration';

const EYE = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>';

export function mountAiToolbarFit(panel, { signal } = {}) {
  const heading = panel?.querySelector('.ai-compare-heading');
  const toolbar = heading?.querySelector('.ai-annotation-toolbar');
  if (!heading || !toolbar || toolbar.querySelector('[data-ai-visibility]')) return null;
  const doc = panel.ownerDocument, win = doc.defaultView;
  const fitButton = heading.querySelector('[data-ai-zoom-action="fit"]');
  if (fitButton) { fitButton.setAttribute('aria-label', '좌우맞춤'); fitButton.title = fitButton.title || '이미지 폭에 맞춰 보기'; }

  const seg = doc.createElement('div'); seg.className = 'ai-tool-seg ai-visibility-seg'; seg.dataset.aiVisibility = '';
  const button = doc.createElement('button'); button.type = 'button'; button.dataset.aiVisibilityButton = '';
  button.setAttribute('aria-label', '보이기'); button.title = '보이기: 라벨 · 코멘트'; button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false');
  button.innerHTML = EYE;
  const menu = doc.createElement('div'); menu.className = 'ai-visibility-menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '보이기'); menu.hidden = true;
  menu.innerHTML = '<p class="ai-visibility-title">보이기</p>';
  const items = [
    { name: '라벨', real: () => panel.querySelector('[data-ai-label-toggle]'), on: el => el.getAttribute('aria-checked') === 'true' },
    { name: '코멘트', real: () => panel.querySelector('[data-ai-comment-visibility]'), on: el => el.getAttribute('aria-pressed') === 'true' },
  ].map(def => {
    const item = doc.createElement('button'); item.type = 'button'; item.className = 'ai-visibility-item'; item.setAttribute('role', 'menuitemcheckbox');
    item.innerHTML = `<i aria-hidden="true">✓</i><span>${def.name}</span>`;
    item.addEventListener('click', () => { def.real()?.click(); sync(); }, { signal });
    menu.append(item);
    return { ...def, item };
  });
  seg.append(button, menu);
  toolbar.append(seg);

  function sync() {
    for (const { real, on, item } of items) {
      const el = real();
      const checked = String(!!el && on(el)), off = !el || el.disabled;
      if (item.getAttribute('aria-checked') !== checked) item.setAttribute('aria-checked', checked);
      if (item.disabled !== off) item.disabled = off;
    }
  }
  function close(restoreFocus = false) {
    if (menu.hidden) return;
    menu.hidden = true; button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) button.focus({ preventScroll: true });
  }
  function open() { sync(); menu.hidden = false; button.setAttribute('aria-expanded', 'true'); }
  button.addEventListener('click', () => (menu.hidden ? open() : close()), { signal });
  doc.addEventListener('pointerdown', event => { if (!menu.hidden && !seg.contains(event.target)) close(); }, { capture: true, signal });
  registerEscapeLayer(menu, () => close(true));
  // 진짜 스위치가 바뀌면(다른 곳에서 눌러도) 메뉴 표시도 따라간다
  const watch = new win.MutationObserver(records => { if (!menu.hidden && records.some(record => !seg.contains(record.target))) sync(); });
  watch.observe(toolbar, { subtree: true, attributes: true, attributeFilter: ['aria-checked', 'aria-pressed', 'disabled'] });

  // 칸 모자람 판단: 눈 메뉴·아이콘만 모양을 걷고(=원래 모양) 도구 줄을 제 폭으로 두었을 때 머리줄이 넘치는가.
  // 접힌 모양에서는 넘침 여부를 알 수 없으므로 잠깐 풀고 재서(그림은 그리지 않는다) 다시 정한다.
  let measuring = false;
  function fit() {
    if (measuring || !heading.isConnected || heading.clientWidth === 0) return;
    measuring = true;
    const before = heading.dataset.aiFit, savedFlex = toolbar.style.flex;
    delete heading.dataset.aiFit; toolbar.style.flex = 'none';
    const overflow = heading.scrollWidth > heading.clientWidth + 1;
    toolbar.style.flex = savedFlex;
    if (overflow) heading.dataset.aiFit = 'compact';
    if (before !== heading.dataset.aiFit) { close(); }
    measuring = false;
  }
  const ro = new win.ResizeObserver(() => fit());
  ro.observe(heading);
  panel.addEventListener('5e:ai-workbench-geometry-change', fit, { signal });
  win.requestAnimationFrame(fit);
  signal?.addEventListener('abort', () => { ro.disconnect(); watch.disconnect(); seg.remove(); }, { once: true });
  return { fit, close };
}
