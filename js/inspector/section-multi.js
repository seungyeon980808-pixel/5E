/* ===== INSPECTOR — 여러 개 골랐을 때 (1.7.3, 없앤 「전체 통일/수정」 창의 몫) =====
 *   · multiApplies(): 여러 개를 골랐을 때 값을 넣을 대상인지 — 잠긴 것은 건너뛰고,
 *     그 종류에만 넣는다(선 굵기·색은 선이 있는 것에만, 면은 면이 있는 것에만).
 *     하나만 골랐을 때는 지금까지처럼 늘 true(단일 선택 동작은 바꾸지 않는다).
 *   · buildMultiFontSection(): 글자가 섞여 있을 때만 보이는 「글꼴」 칸 — 글꼴·크기 두 줄만.
 *     값이 서로 다르면 「–」. 바꾼 값은 글자(text·formula)에만, 잠긴 것은 건너뜀.
 *   · sameValue(): 값이 모두 같으면 그 값, 다르면 MIXED. */

import { jsonClone } from "../json-clone.js?v=1.7.0-four-session-integration";
import { TEXT_FONTS, MIN_TEXT_PT, ptToMm, mmToPt, DEFAULT_TEXT_FONT, DEFAULT_TEXT_SIZE_MM, normalizeTextRunStyle } from "../state.js?v=1.7.0-four-session-integration";
import { makeSection, LINE_TYPES } from "./widgets.js?v=1.7.0-four-session-integration";

export const MIXED = Symbol("mixed");
export const MIXED_MARK = "–";

const NO_STROKE = new Set(["text", "formula", "image"]);
const isText = (o) => o?.type === "text" || o?.type === "formula";

export function multiApplies(o, kind, selectedIds) {
  if (!o) return false;
  if ((selectedIds || []).length <= 1) return true;
  if (o.locked) return false;
  if (kind === "stroke") return !NO_STROKE.has(o.type);
  if (kind === "fill") return !NO_STROKE.has(o.type) && !(LINE_TYPES.includes(o.type) && o.closed !== true);
  if (kind === "text") return isText(o);
  return true;
}

export function sameValue(list, read) {
  if (!list.length) return MIXED;
  const first = read(list[0]);
  return list.every((o) => read(o) === first) ? first : MIXED;
}

export function buildMultiFontSection(ctx) {
  const { state } = ctx;
  const body = document.createElement("div");
  body.className = "insp-body";

  const famRow = document.createElement("div");
  famRow.className = "insp-row";
  const famLbl = document.createElement("label");
  famLbl.className = "insp-field-label";
  famLbl.textContent = "글꼴";
  const famSel = document.createElement("select");
  famSel.style.cssText = "flex:1;min-width:0;font-size: 12px;border:1px solid var(--border);border-radius:6px;padding:2px 4px;background:var(--bg-input);color:var(--text-primary);";
  const mixedOpt = document.createElement("option");
  mixedOpt.value = "";
  mixedOpt.textContent = MIXED_MARK;
  mixedOpt.disabled = true;
  famSel.appendChild(mixedOpt);
  TEXT_FONTS.forEach((f) => {
    const opt = document.createElement("option");
    opt.value = f.css;
    opt.textContent = f.label;
    famSel.appendChild(opt);
  });
  famRow.append(famLbl, famSel);
  body.appendChild(famRow);

  const sizeRow = document.createElement("div");
  sizeRow.className = "insp-row";
  const sizeLbl = document.createElement("label");
  sizeLbl.className = "insp-field-label";
  sizeLbl.textContent = "크기";
  const sizeNum = document.createElement("input");
  sizeNum.type = "number";
  sizeNum.min = String(MIN_TEXT_PT);
  sizeNum.max = "400";
  sizeNum.step = "1";
  sizeNum.placeholder = MIXED_MARK;
  sizeNum.style.cssText = "width:56px;font-size: 11px;border:1px solid var(--border);border-radius:6px;padding:2px 4px;text-align:center;background:var(--bg-input);color:var(--text-primary);";
  const sizeUnit = document.createElement("span");
  sizeUnit.className = "insp-unit";
  sizeUnit.textContent = "pt";
  sizeRow.append(sizeLbl, sizeNum, sizeUnit);
  body.appendChild(sizeRow);

  function applyToTexts(prop, value) {
    const s = state.get();
    const ids = s.selectedIds || [];
    if (ids.length < 2) return;
    const snap = jsonClone(s.objects);
    state.update((s2) => {
      let changed = false;
      for (const id of s2.selectedIds || []) {
        const o = s2.objects.find((it) => it.id === id);
        if (!multiApplies(o, "text", s2.selectedIds) || o[prop] === value) continue;
        o[prop] = value;
        if (o.type === "text") o.textRuns = (o.text ?? "") ? [{ text: o.text, style: normalizeTextRunStyle(o, o) }] : [];
        changed = true;
      }
      if (!changed) return;
      s2.undoStack.push(snap);
      s2.redoStack = [];
    });
  }
  famSel.addEventListener("change", () => { if (famSel.value) applyToTexts("fontFamily", famSel.value); });
  sizeNum.addEventListener("change", () => {
    let v = parseFloat(sizeNum.value);
    if (!isFinite(v)) return;
    v = Math.min(400, Math.max(MIN_TEXT_PT, v));
    sizeNum.value = v;
    applyToTexts("fontSize", ptToMm(v));
  });
  sizeNum.addEventListener("keydown", (e) => { if (e.key === "Enter") sizeNum.blur(); });

  const secMultiFont = makeSection("글꼴", body);
  secMultiFont.dataset.inspMultiFont = "";
  const note = document.createElement("i");
  note.className = "insp-multi-note";
  secMultiFont.querySelector("summary").appendChild(note);

  /** populate()가 부른다. 글자가 섞인 여러 개 선택일 때만 보인다. */
  function syncMultiFont(selectedObjects) {
    const texts = selectedObjects.length > 1 ? selectedObjects.filter(isText) : [];
    secMultiFont.style.display = texts.length ? "" : "none";
    if (!texts.length) return;
    note.textContent = `글자 ${texts.length}개에만`;
    const fam = sameValue(texts, (o) => o.fontFamily || DEFAULT_TEXT_FONT);
    if (document.activeElement !== famSel) famSel.value = fam === MIXED ? "" : fam;
    const size = sameValue(texts, (o) => Math.round(mmToPt(o.fontSize ?? DEFAULT_TEXT_SIZE_MM) * 10) / 10);
    if (document.activeElement !== sizeNum) sizeNum.value = size === MIXED ? "" : String(size);
    const allLocked = texts.every((o) => o.locked);
    famSel.disabled = allLocked;
    sizeNum.disabled = allLocked;
  }

  return { secMultiFont, syncMultiFont };
}
