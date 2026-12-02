const DIALOGS = '[data-escape-layer], dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], .modal-overlay, .tool-chooser, details[open][data-unilib-help]';
const callbacks = new WeakMap();
const openers = new WeakMap();
let installed = false;
let previousFocus = null;

// 12-03 Esc 「한 겹씩 벗기기」 공통 규칙(1.7.3 결정 A2): 모든 도구·창이 같은 순서로 한 겹씩만 벗긴다.
//   ① 그리던 것 취소(선 긋는 중·상자 잡는 중) → ② 선택 해제 → ③ 선택 도구로 → ④ (창이면) 창 닫기.
// 도구·창은 registerEscapeLayer(element, escapeLadder([...])) 로 단계를 넘긴다. 단계는 앞에서부터 when()이 참인 첫 하나만 run()한다.
// 해당 단계가 없으면(모두 거짓) 아무것도 하지 않는다 — 한 번에 두 겹을 벗기지 않는다.
export function escapeLadder(steps) {
  const list = steps.filter(Boolean);
  return () => {
    for (const step of list) {
      if (step.when()) { step.run(); return true; }
    }
    return false;
  };
}

export function registerEscapeLayer(element, close) {
  callbacks.set(element, close);
  return () => callbacks.delete(element);
}

function visible(element) {
  return element.isConnected && !element.closest('[hidden], [inert]')
    && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
}

function closeAction(element) {
  if (callbacks.has(element)) return callbacks.get(element);
  if (element.matches('details[open][data-unilib-help]')) return () => { element.open = false; };
  if (element.matches('dialog[open]')) return () => {
    if (typeof element.requestClose === 'function') element.requestClose();
    else if (element.dispatchEvent(new Event('cancel', { cancelable: true }))) element.close();
  };
  if (element.matches('.tool-chooser')) return () => {
    element.hidden = true;
    document.querySelectorAll('[aria-controls]').forEach(button => {
      if (button.getAttribute('aria-controls') === element.id) button.setAttribute('aria-expanded', 'false');
    });
  };
  const buttons = [...element.querySelectorAll('button')].filter(button =>
    visible(button) && !button.disabled && button.closest(DIALOGS) === element);
  const cancel = buttons.find(button => /(?:^|[-_])(cancel|close)$/.test(button.id)
    || button.matches('[data-act="cancel"], [data-action="close"], [data-unilib-crop-cancel], [data-unilib-close]')
    || /^(취소|닫기|아니오|돌아가기)$/.test(button.textContent.trim())
    || /^(닫기|라이브러리 닫기)$/.test(button.getAttribute('aria-label') || ''));
  if (cancel) return () => cancel.click();
  if (buttons.length === 1 && buttons[0].textContent.trim() === '확인') return () => buttons[0].click();
  return null;
}

function layerRank(element) {
  let rank = 0;
  for (let node = element; node instanceof HTMLElement; node = node.parentElement) {
    if (node.matches('dialog[open]')) rank += 1e12;
    const value = Number.parseInt(getComputedStyle(node).zIndex, 10);
    if (Number.isFinite(value)) rank += value;
  }
  return rank;
}

export function initEscapeLayers() {
  if (installed) return;
  installed = true;
  window.fiveEDesktop?.fullscreen?.onEscape?.(() => {
    const hadPopup = [...document.querySelectorAll(DIALOGS)].some(visible);
    const event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
    (document.activeElement || document.body).dispatchEvent(event);
    if (!hadPopup && !event.defaultPrevented) {
      window.fiveEDesktop.fullscreen.toggle().catch(error => console.error('Unable to exit fullscreen', error));
    }
  });
  previousFocus = document.activeElement;
  document.addEventListener('focusin', event => {
    for (const layer of document.querySelectorAll(DIALOGS)) {
      if (!openers.has(layer) && layer.contains(event.target) && !layer.contains(previousFocus) && visible(layer)) {
        openers.set(layer, previousFocus);
      }
    }
    previousFocus = event.target;
  }, true);
  new MutationObserver(records => {
    for (const { target } of records) {
      if (!target.hidden) continue;
      openers.delete(target);
      target.querySelectorAll(DIALOGS).forEach(layer => openers.delete(layer));
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    // 11-25 밤샘 검수: 자기 입력칸의 Esc를 스스로 처리하는 곳(라벨 편집 문구 칸 등)에서는 창을 닫지 않는다 — 입력 중 Esc에 AI 창 전체가 닫혔다.
    if (event.target?.matches?.('input,textarea,select') && event.target.closest?.('[data-escape-field-scope]')) return;
    const layers = [...document.querySelectorAll(DIALOGS)].filter(visible);
    layers.sort((a, b) => layerRank(a) - layerRank(b));
    const top = layers.at(-1);
    if (!top) return;
    const close = closeAction(top);
    if (!close) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const opener = openers.get(top);
    close();
    if (!visible(top) && opener?.isConnected && visible(opener)) opener.focus();
  }, true);
}
