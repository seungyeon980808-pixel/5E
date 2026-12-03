// 1.7.3(우선순위 20번 · 사용자 12-02 메모): 클립보드에서 그림 여러 장을 레퍼런스·이미지 변환에 넣으면 작업대 하나에 모두 넣고 배치를 묻는다.
//   「그림 N장을 어떻게 놓을까요?」 가로 한 줄 / 격자 / 세로 한 줄 + 「다음에도 이렇게 (묻지 않기)」 + 취소 · 넣기 — 앱 확인 창 모양(js/confirm-dialog.js).
//   왼쪽 작업대 목록(소스 추가, 목록에 끌어 놓기)으로 넣을 때는 묻지 않고 한 장에 작업대 하나씩.
//   12-03(사용자 시험): 맨 위에 「한 작업대에 함께 / 장마다 따로」를 먼저 고른다(기본 함께). 따로면 배치 칸은 흐리게.
//   「다음에도 이렇게」로 기억한 뒤에도 ⌥(Alt)를 누른 채 넣으면 다시 묻는다(force). 기억한 것을 쓸 때는 onRemembered로 알린다.
//   돌려줌: 'horizontal' | 'auto'(격자 = 정사각형에 가깝게) | 'vertical' | 'separate'(장마다 작업대 하나) | null(취소).
import { attachConfirmKeys, confirmButtonHtml, confirmIconHtml, ensureConfirmCss } from './confirm-dialog.js?v=1.7.0-four-session-integration';
import { registerEscapeLayer } from './escape-layers.js?v=1.7.0-four-session-integration';

export const MULTI_PLACE_KEY = '5e.ai.clipMultiPlacement';
const CHOICES = [['horizontal', '가로 한 줄'], ['auto', '격자'], ['vertical', '세로 한 줄']];
const GROUPING = [['together', '한 작업대에 함께'], ['separate', '장마다 따로']];
const store = {
  get() { try { const v = localStorage.getItem(MULTI_PLACE_KEY); return v === 'separate' || CHOICES.some(([id]) => id === v) ? v : null; } catch { return null; } },
  set(v) { try { localStorage.setItem(MULTI_PLACE_KEY, v); } catch { } },
};
// 칸 안 작은 그림(시안 20번): 네모 4개를 그 배치로.
const mini = id => {
  const cell = (w, h) => `<i style="width:${w}px;height:${h}px"></i>`;
  if (id === 'horizontal') return `<span class="ai-mp-mini" data-l="row">${cell(14, 14).repeat(4)}</span>`;
  if (id === 'vertical') return `<span class="ai-mp-mini" data-l="col">${cell(14, 6).repeat(4)}</span>`;
  if (id === 'together') return `<span class="ai-mp-mini" data-l="one">${cell(12, 12).repeat(2)}</span>`;
  if (id === 'separate') return `<span class="ai-mp-mini" data-l="many">${cell(12, 12).repeat(2)}</span>`;
  return `<span class="ai-mp-mini" data-l="grid">${cell(14, 14).repeat(4)}</span>`;
};
// ⌥(Alt)를 누르고 있는지 — 클립보드 「넣기」·끌어 놓기 어느 길로 넣든 기억한 배치 대신 다시 묻는다.
let altHeld = false;
if (typeof window !== 'undefined') {
  const track = event => { altHeld = !!event.altKey; };
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'dragover', 'drop']) window.addEventListener(type, track, { capture: true, passive: true });
  window.addEventListener('blur', () => { altHeld = false; });
}
const CSS = `
.ai-mp-choices{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0 0}
.ai-mp-choices[data-ai-mp-grouping]{grid-template-columns:repeat(2,1fr)}
.ai-mp-choices[aria-disabled="true"]{opacity:.45;pointer-events:none}
.ai-mp-choice{position:relative;display:grid;justify-items:center;gap:6px;padding:10px 6px 8px;border:1px solid var(--cd-line);border-radius:10px;background:var(--cd-btn-bg);color:var(--cd-ink);font-size:13px;cursor:pointer}
.ai-mp-choice input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}
.ai-mp-choice:has(input:checked){border:2px solid var(--cd-navy-ring,#6f8cb5);padding:9px 5px 7px;background:var(--cd-navy-bg)}
.ai-mp-choice:has(input:focus-visible){outline:2px solid var(--cd-navy-ring,#6f8cb5);outline-offset:2px}
.ai-mp-mini{display:flex;gap:2px;justify-content:center;align-items:center;min-height:30px}
.ai-mp-mini[data-l="grid"]{display:grid;grid-template-columns:14px 14px}
.ai-mp-mini[data-l="col"]{flex-direction:column}
.ai-mp-mini[data-l="one"]{gap:2px;padding:4px;border:1px solid var(--cd-line);border-radius:4px;min-height:0;margin:5px 0}
.ai-mp-mini[data-l="many"]{gap:8px}
.ai-mp-mini[data-l="many"] i{outline:1px solid var(--cd-line);outline-offset:3px}
.ai-mp-mini i{display:block;border-radius:2px;background:var(--cd-tile-navy-ink,#79b8ff);opacity:.55}
.ai-mp-remember{display:flex;align-items:center;gap:7px;margin:12px 0 0;font-size:13px;color:var(--cd-ink-2)}
.ai-mp-remember input{margin:0}`;
function ensureCss(doc) {
  ensureConfirmCss(doc);
  if (doc.querySelector('style[data-ai-multi-place-css]')) return;
  const style = doc.createElement('style'); style.dataset.aiMultiPlaceCss = ''; style.textContent = CSS; doc.head.append(style);
}

export function askMultiPlacement(count, { doc = document, force = false, onRemembered = null } = {}) {
  const remembered = store.get();
  if (remembered && !force && !altHeld) { onRemembered?.(remembered); return Promise.resolve(remembered); }
  ensureCss(doc);
  return new Promise(resolve => {
    const overlay = doc.createElement('div');
    overlay.className = 'modal-overlay cd-overlay';
    overlay.dataset.aiMultiPlace = '';
    const buttons = [{ label: '취소', value: null, role: 'cancel' }, { label: '넣기', value: 'ok', role: 'confirm' }];
    overlay.innerHTML = `<div class="modal cd-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ai-mp-title" tabindex="-1">
      ${confirmIconHtml('image')}
      <h2 class="cd-title modal-title" id="ai-mp-title">그림 ${count}장을 어떻게 놓을까요?</h2>
      <div class="ai-mp-choices" data-ai-mp-grouping role="radiogroup" aria-label="작업대">${GROUPING.map(([id, name], i) => `<label class="ai-mp-choice">${mini(id)}<input type="radio" name="ai-mp-group" value="${id}"${i === 0 ? ' checked' : ''}><span>${name}</span></label>`).join('')}</div>
      <div class="ai-mp-choices" data-ai-mp-layout role="radiogroup" aria-label="배치">${CHOICES.map(([id, name], i) => `<label class="ai-mp-choice">${mini(id)}<input type="radio" name="ai-mp" value="${id}"${i === 0 ? ' checked' : ''}><span>${name}</span></label>`).join('')}</div>
      <label class="ai-mp-remember"><input type="checkbox" data-ai-mp-remember> 다음에도 이렇게 (묻지 않기)</label>
      <div class="cd-actions">${buttons.map((b, i) => confirmButtonHtml(b, i)).join('')}</div>
    </div>`;
    const btns = [...overlay.querySelectorAll('.cd-btn')];
    btns.forEach(b => { b.classList.add('modal-btn'); if (b.dataset.role === 'confirm') b.classList.add('modal-btn-primary'); });
    doc.body.append(overlay);
    const dialog = overlay.querySelector('[role="alertdialog"]'), previous = doc.activeElement;
    let settled = false, unregister = null, keys = null;
    const done = value => {
      if (settled) return; settled = true; unregister?.(); keys?.dispose(); overlay.remove();
      if (previous?.isConnected) previous.focus?.({ preventScroll: true });
      resolve(value);
    };
    const layout = overlay.querySelector('[data-ai-mp-layout]');
    const separate = () => overlay.querySelector('input[name="ai-mp-group"]:checked')?.value === 'separate';
    const syncLayout = () => { const off = separate(); layout.setAttribute('aria-disabled', String(off)); for (const radio of layout.querySelectorAll('input')) radio.disabled = off; };
    overlay.querySelector('[data-ai-mp-grouping]').addEventListener('change', syncLayout);
    const accept = () => {
      const value = separate() ? 'separate' : overlay.querySelector('input[name="ai-mp"]:checked')?.value || 'horizontal';
      if (overlay.querySelector('[data-ai-mp-remember]').checked) store.set(value);
      done(value);
    };
    unregister = registerEscapeLayer(dialog, () => done(null));
    btns[0].addEventListener('click', () => done(null));
    btns[1].addEventListener('click', accept);
    overlay.addEventListener('mousedown', event => { if (event.target === overlay) done(null); });
    // 칸을 두 번 누르면 바로 넣기.
    overlay.addEventListener('dblclick', event => { if (event.target.closest?.('.ai-mp-choice')) accept(); });
    keys = attachConfirmKeys(dialog, { buttons: btns, preselected: btns[1], onCancel: () => done(null), focusFirst: false });
    overlay.querySelector('input[name="ai-mp-group"]:checked')?.focus({ preventScroll: true });
  });
}
