import { escapeHtml } from "./html-escape.js?v=1.7.0-four-session-integration";
import { registerEscapeLayer } from "./escape-layers.js?v=1.7.0-four-session-integration";
import { attachConfirmKeys, confirmContentHtml, ensureConfirmCss } from './confirm-dialog.js?v=1.7.0-four-session-integration';
import { recoveryKindName, recoveryWhen, RECOVERY_KEEP_TEXT } from './recovery-labels.js?v=1.7.0-four-session-integration';

/* ===== 공용 다이얼로그: 프로그램 양식의 알림/확인 창 =====
 * 브라우저 기본 alert()/confirm() 대신 앱 모달과 같은 모양을 쓴다(1.7.3 확인 창 모양, css/confirm-dialog.css).
 *   showAlert(message, { title, icon })   → Promise<void>
 *   showConfirm(message, { title, okText, cancelText, tone, icon, extra, preselect }) → Promise<boolean|값>
 *     tone: 'primary'(되돌릴 수 있음, 남색) | 'danger'(되돌릴 수 없음, 벽돌색)
 *     extra: [{ label, value, role:'discard'|'secondary' }] — 취소와 실행 단추 사이에 놓는 단추
 *     preselect: 처음 가선택할 단추의 value(기본은 실행 단추)
 *     okValue·cancelValue: 단추가 돌려줄 값(기본 true·false), dismissValue: Esc·바깥 누르기 값(기본 cancelValue)
 */

// title/message에는 페이지·오브젝트·배경 이름 등 사용자가 자유 입력한 문자열이 그대로
// 섞여 들어온다(예: pages.js의 삭제 확인 "'{이름}' 페이지를 삭제할까요?"). innerHTML에
// 이스케이프 없이 꽂으면 그 이름에 담긴 HTML/스크립트가 그대로 실행된다 — 반드시 이스케이프.

if (typeof document !== "undefined") ensureConfirmCss(document);

let dialogSequence = 0;

function dialogIdentity() {
  const id = `app-dialog-${++dialogSequence}`;
  return { titleId: `${id}-title`, descriptionId: `${id}-description` };
}

// buttons: [{ label, value, role:'cancel'|'confirm'|'discard'|'secondary', primary }]
// role이 없으면 primary → confirm, 첫 단추 → cancel로 본다(예전 호출 모양 그대로 둠).
function buildDialog({ title, message, buttons, wide = false, dismissValue = buttons[0].value, purpose, tone = "primary", icon, iconTone, preselect, className = "" }) {
  ensureConfirmCss(document);
  return new Promise((resolve) => {
    const { titleId, descriptionId } = dialogIdentity();
    const roles = buttons.map((b, i) => ({ ...b, role: b.role || (b.primary ? "confirm" : i === 0 && buttons.length > 1 ? "cancel" : "secondary") }));
    const overlay = document.createElement("div");
    overlay.className = wide ? "modal-overlay cd-overlay mode-switch-dialog" : "modal-overlay cd-overlay";
    if (purpose === 'hwp') overlay.dataset.dialogPurpose = 'hwp';
    overlay.innerHTML = `
      <div class="modal cd-dialog${wide ? " cd-wide" : ""}${className ? ` ${className}` : ""}" role="${buttons.length > 1 ? "alertdialog" : "dialog"}" aria-modal="true"
           aria-labelledby="${titleId}" aria-describedby="${descriptionId}" tabindex="-1">
        ${confirmContentHtml({ tone, icon, iconTone, title, message, buttons: roles, titleId, descriptionId, titleClass: "modal-title", messageClass: "objectify-description" })}
      </div>`;
    // 예전 이름(.modal-btn, .modal-btn-primary)도 남겨 둔다 — 다른 화면·검사가 이 이름으로 찾는다.
    const btns = [...overlay.querySelectorAll(".cd-btn")];
    btns.forEach((b) => { b.classList.add("modal-btn"); if (b.dataset.role === "confirm") b.classList.add("modal-btn-primary"); });
    document.body.appendChild(overlay);
    const previousFocus = document.activeElement;
    let settled = false, unregisterEscape, keys;
    const done = (value) => {
      if (settled) return; settled = true; unregisterEscape?.(); keys?.dispose(); overlay.remove();
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      resolve(value);
    };
    const dialog = overlay.querySelector('[role="dialog"], [role="alertdialog"]');
    unregisterEscape = registerEscapeLayer(dialog, () => done(dismissValue));
    btns.forEach((b) => b.addEventListener("click", () => done(roles[Number(b.dataset.i)].value)));
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) done(dismissValue); });
    const preferred = preselect === undefined ? null : btns.find((b) => roles[Number(b.dataset.i)].value === preselect);
    keys = attachConfirmKeys(dialog, { buttons: btns, preselected: preferred, onCancel: () => done(dismissValue) });
  });
}

export function showAlert(message, { title = "안내", icon = "info", okText = "확인" } = {}) {
  return buildDialog({ title, message, icon, buttons: [{ label: okText, value: undefined, role: "confirm" }] });
}

export function showConfirm(message, { title = "확인", okText = "확인", cancelText = "취소", okValue = true, cancelValue = false, dismissValue = cancelValue, tone = "primary", icon, iconTone, extra = [], preselect, okRole = "confirm", wide = false, className = "" } = {}) {
  return buildDialog({
    title, message, dismissValue, tone, icon, iconTone, preselect, wide, className,
    buttons: [
      { label: cancelText, value: cancelValue, role: "cancel" },
      ...extra.map((b) => ({ role: "secondary", ...b })),
      { label: okText, value: okValue, role: okRole },
    ],
  });
}

/* 텍스트 입력 다이얼로그(브라우저 prompt() 대체) → Promise<string|null>.
 * 확인=입력값, 취소/Esc/바깥클릭=null. */
export function showPrompt(message, { title = "입력", value = "", placeholder = "", okText = "확인", cancelText = "취소", maxLength } = {}) {
  return new Promise((resolve) => {
    const { titleId, descriptionId } = dialogIdentity();
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="${titleId}"
           ${message ? `aria-describedby="${descriptionId}"` : ""} style="width:min(340px, calc(100vw - 32px))">
        <h2 class="modal-title"><span id="${titleId}">${escapeHtml(title)}</span></h2>
        <div class="modal-field">
          ${message ? `<label class="modal-label" id="${descriptionId}">${escapeHtml(message)}</label>` : ""}
          <input type="text" class="modal-input" />
        </div>
        <div class="modal-actions">
          <button type="button" class="modal-btn" data-act="cancel">${escapeHtml(cancelText)}</button>
          <button type="button" class="modal-btn modal-btn-primary" data-act="ok">${escapeHtml(okText)}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const input = overlay.querySelector(".modal-input");
    input.value = value;
    if (placeholder) input.placeholder = placeholder;
    if (maxLength) input.maxLength = maxLength;
    const done = (val) => { overlay.remove(); resolve(val); };
    registerEscapeLayer(overlay.querySelector('[role="dialog"]'), () => done(null));
    overlay.querySelector('[data-act="ok"]').addEventListener("click", () => done(input.value));
    overlay.querySelector('[data-act="cancel"]').addEventListener("click", () => done(null));
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) done(null); });
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); done(null); }
      if (e.key === "Enter") { e.preventDefault(); done(input.value); }
    });
    input.focus();
    input.select();
  });
}

export function showModeSwitch(target) {
  return buildDialog({
    title: `${target}로 바꿀까요?`,
    message: '지금 작업을 그대로 이어 쓰거나, 새 작업으로 시작할 수 있습니다.\n새 작업을 골라도 이전 도면은 복구용으로 보관되고, AI 작업은 작업 목록에 남습니다.',
    wide: true,
    icon: 'swap',
    buttons: [
      { label: '취소', value: 'cancel', role: 'cancel' },
      { label: '새 작업으로 전환', value: 'new', role: 'secondary' },
      { label: '유지하고 전환', value: 'keep', role: 'confirm' },
    ],
  });
}

export function showExamDocumentChoice() {
  return buildDialog({
    purpose:'hwp',
    title:'그림을 넣을 한글 문서를 열까요?',
    message:'이미지를 넣을 한글 문서를 먼저 열어 주세요. 고른 이미지 영역은 그대로 남습니다.',
    wide:true,
    icon:'page',
    buttons:[
      {label:'취소',value:'cancel',role:'cancel'},
      {label:'기존 문서 열기',value:'open',role:'secondary'},
      {label:'새 문서 만들기',value:'new',role:'confirm'},
    ],
  });
}

// 1.7.3 시안 30 1절: 복구 창 하나로 — 「이어서 할 작업 고르기」. 자동 저장(latest)이 맨 위(파란 글), 그 아래 보관해 둔 기록.
// 줄마다 「종류 · 쪽 · 시각」(js/recovery-labels.js). 돌려주는 값: 「나중에」·Esc·바깥 = "deferred",
// 자동 저장 = { kind: "latest" }, 기록 = { id, source }.
export function showRecoveryCheckpointDialog(checkpoints, { legacyStatus = "empty", latest = null } = {}) {
  const available = Array.isArray(checkpoints) ? checkpoints.filter(checkpoint => (
    Number.isInteger(checkpoint?.id)
      && (checkpoint.source === "preview" || checkpoint.source === "legacy")
  )) : [];
  const items = [
    ...(latest ? [{ kind: "latest", label: latest.label, pageCount: latest.pageCount, ts: latest.ts }] : []),
    ...available,
  ];
  if (items.length === 0) return Promise.resolve(null);

  return new Promise((resolve) => {
    const { titleId, descriptionId } = dialogIdentity();
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay recovery-checkpoint-dialog";
    const choices = items.map((item, index) => {
      const kind = recoveryKindName(item);
      const kindHtml = item.kind === "latest" ? `<span class="recovery-kind-auto">${escapeHtml(kind)}</span>` : escapeHtml(kind);
      const data = item.kind === "latest" ? 'data-kind="latest"' : `data-id="${item.id}" data-source="${item.source}"`;
      return `
      <label class="recovery-checkpoint-row">
        <input type="radio" name="recovery-checkpoint" data-recovery-checkpoint ${data}${index === 0 ? " checked" : ""}>
        <span class="recovery-checkpoint-copy">
          <strong>${escapeHtml(item.label || "이전 작업")}</strong>
          <span>${kindHtml} · ${Number(item.pageCount) || 1}쪽 · ${escapeHtml(recoveryWhen(item.ts))}</span>
        </span>
      </label>`;
    }).join("");
    const legacyNote = legacyStatus === "unavailable"
      ? '<p class="recovery-checkpoint-note" role="status">이전 버전의 복구 저장소는 확인할 수 없었습니다.</p>'
      : "";
    overlay.innerHTML = `
      <section class="modal recovery-checkpoint-modal" role="dialog" aria-modal="true" tabindex="-1"
        aria-labelledby="${titleId}" aria-describedby="${descriptionId}">
        <h2 class="modal-title"><span id="${titleId}">이어서 할 작업 고르기</span></h2>
        <p class="objectify-description" id="${descriptionId}">자동 저장된 작업과 보관해 둔 작업입니다. 골라서 이어서 하세요.</p>
        <div class="recovery-checkpoint-list" role="radiogroup" aria-label="이어서 할 작업">${choices}</div>
        ${legacyNote}
        <p class="recovery-checkpoint-keep">${escapeHtml(RECOVERY_KEEP_TEXT)}합니다. 더 오래된 것은 저절로 지워집니다.</p>
        <div class="modal-actions">
          <button type="button" class="modal-btn" data-act="cancel">나중에 (목록에 남김)</button>
          <button type="button" class="modal-btn modal-btn-primary" data-act="restore">이어서 하기</button>
        </div>
      </section>`;
    document.body.appendChild(overlay);
    const previousFocus = document.activeElement;
    const dialog = overlay.querySelector('[role="dialog"]');
    const done = (value) => {
      overlay.remove();
      previousFocus?.focus();
      resolve(value);
    };
    const cancel = () => done("deferred");
    registerEscapeLayer(dialog, cancel);
    overlay.querySelector('[data-act="cancel"]').addEventListener("click", cancel);
    overlay.querySelector('[data-act="restore"]').addEventListener("click", () => {
      const selected = overlay.querySelector('[data-recovery-checkpoint]:checked')?.dataset;
      done(!selected ? null : selected.kind === "latest" ? { kind: "latest" } : { id: Number(selected.id), source: selected.source });
    });
    overlay.addEventListener("mousedown", event => { if (event.target === overlay) cancel(); });
    overlay.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancel();
        return;
      }
      if (event.key !== "Tab") return;
      const controls = [...overlay.querySelectorAll('input:not(:disabled), button:not(:disabled)')];
      const index = controls.indexOf(document.activeElement);
      event.preventDefault();
      controls[index < 0 ? (event.shiftKey ? controls.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
    });
    // 고른 줄(처음은 맨 위)을 Enter 한 번으로 이어서 하게 「이어서 하기」에 초점을 둔다.
    (overlay.querySelector('[data-act="restore"]') || dialog).focus({ preventScroll: true });
  });
}
