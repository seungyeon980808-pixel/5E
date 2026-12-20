/* ===== INSPECTOR SECTION — 보호 (lock / position lock) =====
 * Extracted verbatim from initInspector() in js/inspector.js (v0.44.0
 * split). Builds the section DOM and wires its events; mounting into the
 * inspector panel happens in js/inspector.js (the orchestrator). */

import { makeSection } from "./widgets.js?v=1.7.0-four-session-integration";
import { decorateKeyButton } from "./inspector-mode.js?v=1.7.0-four-session-integration";

const LOCK_SVG = (open) => `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.2"/><path d="${open ? "M5.5 7V5a2.5 2.5 0 0 1 5-.6" : "M5.5 7V5a2.5 2.5 0 0 1 5 0v2"}"/></svg>`;

export function buildProtectSection(ctx) {
  const { state, snapBefore } = ctx;

  /* ---- Section 4: 보호 (single selection only) ---- */
  const sec4Body = document.createElement("div");
  sec4Body.className = "insp-body";

  // 순서: 위치 고정(약한 보호)이 위, 오브젝트 잠금(강한 보호)이 아래.
  const positionLockRow = document.createElement("div");
  positionLockRow.className = "insp-row";
  positionLockRow.title = "오브젝트가 변형은 가능하지만 위치는 고정됩니다.";
  const positionLockCb = document.createElement("input");
  positionLockCb.type = "checkbox";
  positionLockCb.className = "insp-cb";
  const positionLockLbl = document.createElement("label");
  positionLockLbl.className = "insp-field-label";
  positionLockLbl.textContent = "위치 고정";
  positionLockRow.appendChild(positionLockCb);
  positionLockRow.appendChild(positionLockLbl);
  sec4Body.appendChild(positionLockRow);

  const lockRow = document.createElement("div");
  lockRow.className = "insp-row";
  lockRow.title = "오브젝트의 변형을 금지하고 위치를 고정합니다.";
  const lockCb = document.createElement("input");
  lockCb.type = "checkbox";
  lockCb.className = "insp-cb";
  const lockLbl = document.createElement("label");
  lockLbl.className = "insp-field-label";
  lockLbl.textContent = "오브젝트 잠금";
  lockRow.appendChild(lockCb);
  lockRow.appendChild(lockLbl);
  sec4Body.appendChild(lockRow);

  lockCb.addEventListener("change", () => {
    const s = state.get();
    const ids = s.selectedIds || [];
    if (!ids.length) return;
    const snap = snapBefore();
    const val = lockCb.checked;
    state.update((s2) => {
      s2.undoStack.push(snap);
      s2.redoStack = [];
      (s2.selectedIds || []).forEach(id => {
        const o = s2.objects.find((o) => o.id === id);
        if (o) o.locked = val;
      });
    });
  });

  positionLockCb.addEventListener("change", () => {
    const s = state.get();
    const ids = s.selectedIds || [];
    if (!ids.length) return;
    const snap = snapBefore();
    const val = positionLockCb.checked;
    state.update((s2) => {
      s2.undoStack.push(snap);
      s2.redoStack = [];
      (s2.selectedIds || []).forEach(id => {
        const o = s2.objects.find((o) => o.id === id);
        if (o) o.positionLocked = val;
      });
    });
  });

  /* 여러 개 골랐을 때(승인 시안 속성칸두모드): 「🔒 모두 잠그기 K」「🔓 풀기」 —
   * 체크 상자 대신 단추 둘로 한꺼번에 잠그고 푼다. 하나만 골랐을 때는 위 체크 상자 그대로. */
  const lockAllRow = document.createElement("div");
  lockAllRow.className = "insp-row insp-protect-multi";
  lockAllRow.style.display = "none";
  const lockAllBtn = document.createElement("button");
  lockAllBtn.type = "button";
  lockAllBtn.dataset.protectAll = "lock";
  decorateKeyButton(lockAllBtn, { iconSvg: LOCK_SVG(false), text: "모두 잠그기", key: "K" });
  const unlockAllBtn = document.createElement("button");
  unlockAllBtn.type = "button";
  unlockAllBtn.dataset.protectAll = "unlock";
  decorateKeyButton(unlockAllBtn, { iconSvg: LOCK_SVG(true), text: "풀기" });
  lockAllRow.append(lockAllBtn, unlockAllBtn);
  sec4Body.appendChild(lockAllRow);
  const setAll = (val) => {
    const s = state.get();
    if (!(s.selectedIds || []).length) return;
    const snap = snapBefore();
    state.update((s2) => {
      let changed = false;
      (s2.selectedIds || []).forEach(id => {
        const o = s2.objects.find((o) => o.id === id);
        if (o && !!o.locked !== val) { o.locked = val; changed = true; }
      });
      if (!changed) return;
      s2.undoStack.push(snap);
      s2.redoStack = [];
    });
  };
  lockAllBtn.addEventListener("click", () => setAll(true));
  unlockAllBtn.addEventListener("click", () => setAll(false));

  const sec4 = makeSection("오브젝트 보호", sec4Body);

  return { sec4, sec4Body, lockCb, lockRow, positionLockCb, lockAllRow, lockAllBtn, unlockAllBtn };
}
