// 1.7.3 텍스트 복사 규칙(시안 30의 4 · 우선순위 8번 B): AI 결과 직접 편집에서 텍스트(글자 라벨)만 골랐으면
// 「클립보드에 복사」 단추가 T 아이콘 + 「글자 복사」로 바뀌고, 누르면(⌘C 포함) 그 글자를 글자로 복사한다 — 한글·메모장에 바로 붙고,
// 5E 클립보드 띠에는 넣지 않는다. 지시선·길이 표시(도형)가 하나라도 섞이면 지금처럼 그림으로 띠에 넣는다(G11).
const TEXT_ICON = '<svg class="ai-output-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M5 6h14M12 6v13M9 19h6"/></svg>';

// 글자 라벨만 골랐으면 복사할 글자(여러 개면 줄마다 하나), 아니면 null.
export function textOnlyCopy(labels) {
  if (!labels?.length) return null;
  if (labels.some(label => label.mode === 'leader' || label.dimension)) return null;
  const lines = labels.map(label => String(label.text ?? '').trim()).filter(Boolean);
  return lines.length ? lines.join('\n') : null;
}

export function installTextCopy({ panel, button, labels, restoreLabel, status, signal }) {
  const win = panel.ownerDocument.defaultView;
  const current = () => textOnlyCopy(labels());
  function sync() {
    const text = current();
    if (text) {
      if (button.dataset.aiCopyLabel !== 'text') { button.dataset.aiCopyLabel = 'text'; button.innerHTML = `${TEXT_ICON}<span>글자 복사</span>`; }
      button.title = '고른 글자를 글자로 복사합니다 · 한글·메모장에 바로 붙습니다 · 클립보드 띠에는 넣지 않습니다';
    } else if (button.dataset.aiCopyLabel === 'text') { delete button.dataset.aiCopyLabel; button.removeAttribute('title'); restoreLabel(); }
  }
  // 단추 자체의 복사(그림)보다 먼저 받는다.
  panel.addEventListener('click', event => {
    if (!event.target.closest?.('[data-ai-copy-selected]') || button.disabled) return;
    const text = current(); if (!text) return;
    event.preventDefault(); event.stopImmediatePropagation();
    let sent; try { sent = win.navigator.clipboard.writeText(text); } catch (error) { sent = Promise.reject(error); }
    Promise.resolve(sent)
      .then(() => status('글자로 복사했습니다.', 'ok'))
      .catch(error => status(`글자를 복사하지 못했습니다. ${error?.message || ''}`.trim(), 'warn'));
  }, { capture: true, signal });
  for (const name of ['5e:ai-label-selection-change', '5e:ai-label-tool-change', '5e:ai-candidate-select', '5e:ai-edit-draft-change']) panel.addEventListener(name, sync, { signal });
  const observer = new win.MutationObserver(sync);
  observer.observe(panel, { attributes: true, attributeFilter: ['data-ai-label-editing', 'data-ai-result-mode'] });
  signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
  sync();
  return { sync };
}
