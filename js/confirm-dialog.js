/* ===== 공용 확인 창 (1.7.3, DESIGN 13-3) =====
 * 5E_image·5E_exam·5E_hwp가 같은 모양·같은 키로 묻는다.
 *  - 모양: 어두운 판 + 아이콘 칸 + 물음 제목 + 회색 설명 + 오른쪽 단추(키 칩).
 *  - 키: 가선택 단추는 Enter·Space, 취소는 Esc·바깥 누르기. ⌫·Delete는 아무 일도 안 한다.
 *  - 길게 눌러 반복된 키와 열린 뒤 150ms 안의 실행 키(Enter·Space)는 무시한다.
 *  - Tab은 창 안에서만 돌고, 닫히면 원래 초점으로 돌아간다.
 * 모양은 css/confirm-dialog.css, 쓰는 곳은 js/ui-dialogs.js(showConfirm)와
 * assets/exampool/sheet/ask-dialog.js(ask)다. */
import { consumeConfirmationPress } from './ui-confirm-key.js?v=1.7.0-four-session-integration';

export const CONFIRM_CSS_HREF = new URL('../css/confirm-dialog.css?v=1.7.3-1129', import.meta.url).href;
const OPEN_GUARD_MS = 150;

// 다른 문서(5E_exam 창, 떼어 낸 창)에도 같은 모양 파일을 한 번만 붙인다.
export function ensureConfirmCss(doc = globalThis.document) {
  if (!doc?.head || doc.querySelector('link[data-confirm-dialog-css]')) return;
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = CONFIRM_CSS_HREF;
  link.dataset.confirmDialogCss = '';
  doc.head.append(link);
}

const S = (body, width = '1.6') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const CONFIRM_ICONS = {
  page: S('<path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11.5A.5.5 0 0 1 5.5 20V4a.5.5 0 0 1 .5-.5Z"/><path d="M14 3.5V8h4"/><path d="M9 13h6M9 16.5h4"/>'),
  trash: S('<path d="M4.5 6.5h15M9.5 6.5V4.5h5v2"/><path d="M6.5 6.5l.9 13a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9l.9-13"/><path d="M10 10.5v6M14 10.5v6"/>'),
  pen: S('<path d="M4.5 19.5l1-4 10.5-10.5 3 3L8.5 18.5z"/><path d="M14 7l3 3"/><path d="M13 19.5h6.5"/>'),
  power: S('<path d="M12 3.5v8"/><path d="M7 6.5a7.5 7.5 0 1 0 10 0"/>', '1.7'),
  folder: S('<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z"/>'),
  swap: S('<path d="M4.5 8.5h13l-3.5-3.5"/><path d="M19.5 15.5h-13l3.5 3.5"/>'),
  restore: S('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v3.5H8"/><path d="M12 8.5V12l2.5 1.8"/>'),
  download: S('<path d="M12 4v11"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>'),
  info: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><path d="M12 7.6v.2"/>'),
  warn: S('<path d="M12 4 3.5 19h17Z"/><path d="M12 10v4.5"/><path d="M12 17v.2"/>'),
  logout: S('<path d="M10 4.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h4"/><path d="M14.5 8 19 12l-4.5 4"/><path d="M19 12H9.5"/>'),
  image: S('<rect x="4" y="5" width="16" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17 4.5-4.5 3 3 2.5-2.5L19.5 17"/>'),
  table: S('<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M4 10h16M4 14.5h16M10 5v14"/>'),
  settings: S('<circle cx="12" cy="12" r="2.8"/><path d="M12 3.5v2.5M12 18v2.5M3.5 12H6M18 12h2.5M6 6l1.8 1.8M16.2 16.2 18 18M6 18l1.8-1.8M16.2 7.8 18 6"/>'),
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* 단추 하나: { label, value, role } — role은 cancel·confirm·discard·secondary.
 * confirm은 창의 tone(primary 남색 / danger 벽돌색)을 따른다. */
export function confirmButtonHtml(button, index, tone = 'primary', attrs = '') {
  const role = button.role || 'secondary';
  const cls = ['cd-btn'];
  if (button.className) cls.push(button.className);
  if (role === 'confirm') cls.push(tone === 'danger' ? 'cd-btn-danger' : 'cd-btn-primary');
  if (role === 'discard') cls.push('cd-btn-discard');
  const shortcut = role === 'cancel' ? ' aria-keyshortcuts="Escape"' : '';
  return `<button type="button" class="${cls.join(' ')}" data-role="${role}" data-i="${index}"${shortcut}${attrs}>${esc(button.label)}</button>`;
}

export function confirmIconHtml(icon, tone = 'primary') {
  const svg = CONFIRM_ICONS[icon] || CONFIRM_ICONS[tone === 'danger' ? 'trash' : 'info'];
  return `<div class="cd-icon" data-tone="${tone}" aria-hidden="true">${svg}</div>`;
}

/* 가선택이 없으면 confirm 단추, 그다음 cancel이 아닌 마지막 단추. */
function pickPreselected(buttons, preferred) {
  if (preferred && buttons.includes(preferred)) return preferred;
  return buttons.find(b => b.dataset.role === 'confirm')
    || [...buttons].reverse().find(b => b.dataset.role !== 'cancel')
    || buttons[0];
}

/* 창(surface)에 키·초점 규칙을 건다. 돌려줌: { dispose, preselect(button) }.
 *  buttons: 창 안의 단추들(Tab 순서) · onCancel: Esc 때 부를 함수 · preselected: 처음 가선택할 단추
 *  focusFirst: false면 초점을 옮기지 않는다(창이 스스로 정할 때). */
export function attachConfirmKeys(surface, { buttons, onCancel, preselected, focusFirst = true } = {}) {
  const doc = surface.ownerDocument;
  const list = () => (typeof buttons === 'function' ? buttons() : buttons).filter(b => b && !b.disabled && !b.hidden && b.isConnected);
  const openedAt = performance.now();
  let current = null;
  const preselect = button => {
    if (!button) return;
    for (const b of list()) b.classList.toggle('is-preselected', b === button);
    current = button;
  };
  preselect(pickPreselected(list(), preselected));
  // Tab·클릭으로 초점이 옮겨 가면 가선택(고리·↩)도 그 단추로 옮긴다 — 가선택은 언제나 하나.
  const onFocusIn = event => { const b = event.target.closest?.('.cd-btn'); if (b && list().includes(b)) preselect(b); };
  // Tab은 단추뿐 아니라 창 안의 고르기 칸(불러오기 창의 라디오 등)도 돈다.
  const focusables = () => [...surface.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter(n => !n.disabled && !n.closest('[hidden]') && n.getClientRects().length && !(n.type === 'radio' && !n.checked));
  const onKey = event => {
    if (event.isComposing) return;
    const key = event.key;
    // 창 안의 키는 뒤 화면(문서 단축키·⌘Z·Delete)으로 새지 않게 한다.
    event.stopPropagation();
    if (key === 'Tab') {
      event.preventDefault();
      const all = focusables(); if (!all.length) return;
      const at = all.indexOf(doc.activeElement);
      const next = all[at < 0 ? (event.shiftKey ? all.length - 1 : 0) : (at + (event.shiftKey ? -1 : 1) + all.length) % all.length];
      next.focus({ preventScroll: true });
      return;
    }
    // 고르기·글자 칸에서는 그 칸이 키를 쓴다(스페이스로 고르기, 지우기). Enter만 실행으로 받는다.
    const field = event.target.closest?.('input, select, textarea, [contenteditable="true"]');
    if (field && key !== 'Enter' && key !== 'Escape') return;
    const early = performance.now() - openedAt < OPEN_GUARD_MS;
    if (key === 'Escape') {
      // 취소는 늦출 까닭이 없어 열린 직후에도 받는다(길게 누른 반복만 무시).
      event.preventDefault();
      if (event.repeat) return;
      onCancel?.();
      return;
    }
    // 연 키(⌫)를 한 번 더 눌러도 실행하지 않는다 — 실행은 Enter만.
    if (key === 'Backspace' || key === 'Delete') { event.preventDefault(); return; }
    if (key === 'Enter' || key === ' ') {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (event.repeat || early) return;
      const focused = doc.activeElement?.closest?.('.cd-btn');
      const target = focused && list().includes(focused) ? focused : current;
      if (!target) return;
      consumeConfirmationPress(event);
      target.click();
    }
  };
  // 뒤에서 미리 열리는 iframe(한글 편집기 등)이 준비되며 초점을 가져가면 이 창의 키가 듣지 않는다 — 되찾는다.
  const view = doc.defaultView;
  // 이동이 끝나기 전에 되찾으면 웹킷이 다시 iframe으로 덮으므로 다음 차례에 한다.
  const reclaim = () => { if (surface.isConnected && doc.activeElement?.tagName === 'IFRAME' && !surface.contains(doc.activeElement)) current?.focus({ preventScroll: true }); };
  const onBlur = () => setTimeout(reclaim);
  view?.addEventListener('blur', onBlur);
  surface.addEventListener('focusin', onFocusIn);
  surface.addEventListener('keydown', onKey);
  if (focusFirst) current?.focus({ preventScroll: true });
  return {
    preselect,
    dispose() { view?.removeEventListener('blur', onBlur); surface.removeEventListener('focusin', onFocusIn); surface.removeEventListener('keydown', onKey); },
  };
}

/* 창 안쪽(아이콘·제목·설명·단추)을 만든다. message는 글자, messageHtml은 이미 이스케이프된 HTML. */
export function confirmContentHtml({ tone = 'primary', icon, iconTone, title, message, messageHtml, buttons, titleId = '', descriptionId = '', titleClass = '', messageClass = '' }) {
  const desc = messageHtml ?? esc(message);
  return `${confirmIconHtml(icon, iconTone || tone)}
    <h2 class="cd-title ${titleClass}"${titleId ? ` id="${titleId}"` : ''}>${esc(title)}</h2>
    ${desc ? `<p class="cd-message ${messageClass}"${descriptionId ? ` id="${descriptionId}"` : ''}>${desc}</p>` : ''}
    <div class="cd-actions">${buttons.map((b, i) => confirmButtonHtml(b, i, tone)).join('')}</div>`;
}
