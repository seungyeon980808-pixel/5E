import { markFontPicker } from "../mark-typography.js?v=1.7.0-four-session-integration";
import { MARK_HEADS as PRESETS } from "../mark-stroke.js?v=1.7.0-four-session-integration";
import { jsonClone } from "../json-clone.js?v=1.7.0-four-session-integration";

// 선택만으로 구형 객체에 새 속성을 기록하지 않는다.
const modeOf = o => o?.lineMode ?? o?.lineStyle ?? ((o?.arrowHead ?? "none") === "none" ? "solid" : "arrow");
const isArrow = o => o?.type === "polyline"
  ? (o.arrowHead ?? "none") !== "none"
  : o?.type === "line" && ["arrow", "middleArrow", "midInward", "wavyArrow"].includes(modeOf(o));
const isLabel = o => o?.type === "line" && !["lengthArrow", "dimensionArrow", "scaleBar"].includes(modeOf(o));

export function buildMarkControls({ state }) {
  const el = document.createElement("div");
  el.dataset.markControls = "";
  const controls = {};
  let shownId = null;
  const selected = () => {
    const s = state.get();
    return s.selectedIds?.length === 1 ? s.objects.find(o => o.id === s.selectedIds[0]) : null;
  };
  function row(key, label, options) {
    const wrap = document.createElement("div");
    wrap.className = "insp-row";
    const title = document.createElement("label");
    title.className = "insp-field-label";
    title.textContent = label;
    const input = document.createElement(options ? "select" : "input");
    input.className = "insp-input";
    input.dataset.markControl = key;
    input.setAttribute("aria-label", label);
    if (options) for (const [value, text] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      input.appendChild(option);
    }
    wrap.append(title, input);
    el.appendChild(wrap);
    controls[key] = { wrap, input };
    return input;
  }
  const shape = row("arrowShape", "화살촉 모양", [["exam", "기출형"], ["basic", "기본형"]]);
  function commit(patch, accepts) {
    const o = selected();
    if (!o || o.id !== shownId || o.locked || !accepts(o)) { sync(); return; }
    if (Object.entries(patch).every(([key, value]) => o[key] === value)) return;
    const id = o.id;
    state.update(s => {
      const target = s.objects.find(item => item.id === id);
      if (s.selectedIds?.length !== 1 || s.selectedIds[0] !== id || !target || target.locked || !accepts(target)) return;
      s.undoStack.push(jsonClone(s.objects));
      s.redoStack = [];
      Object.assign(target, patch);
    });
  }
  shape.addEventListener("change", () => {
    if (PRESETS[shape.value]) commit(PRESETS[shape.value], isArrow);
  });
  for (const [key, label, min, max, step] of [
    ["arrowLenMul", "촉 길이 배수", 0.1, 50, 0.01],
    ["dimHeadWidth", "촉 폭 배수", 0.1, 10, 0.01],
    ["dimNotch", "촉 패임 배수", 0, 0.95, 0.01],
  ]) {
    const input = row(key, label);
    input.type = "number";
    input.min = String(min); input.max = String(max); input.step = String(step);
    input.addEventListener("change", () => {
      const value = input.value.trim() === "" ? NaN : Number(input.value);
      if (!Number.isFinite(value)) { sync(); return; }
      commit({ arrowShape: shape.value, [key]: Math.min(max, Math.max(min, value)) }, isArrow);
      sync();
    });
  }
  const font = row("markFont", "라벨 글꼴", [["hwp", "한글 수식"], ["legacy", "기존"]]);
  font.addEventListener("change", () => {
    if (["hwp", "legacy"].includes(font.value)) commit({ markFont: font.value }, isLabel);
  });
  const picker = markFontPicker(() => state.update(() => {}));
  el.appendChild(picker.row);
  function sync() {
    const o = selected();
    shownId = o?.id ?? null;
    const arrow = isArrow(o), label = isLabel(o);
    picker.sync(label && o.markFont === "hwp");
    el.style.display = arrow || label ? "" : "none";
    const defaults = PRESETS[o?.arrowShape === "exam" ? "exam" : "basic"];
    for (const [key, { wrap, input }] of Object.entries(controls)) {
      const visible = key === "markFont" ? label : arrow;
      wrap.style.display = visible ? "" : "none";
      input.disabled = !visible || !!o?.locked;
      input.value = String(key === "markFont" ? (o?.markFont === "hwp" ? "hwp" : "legacy") : (o?.[key] ?? defaults[key]));
    }
  }
  const unsubscribe = state.subscribe(sync);
  sync();
  return { el, sync, destroy: () => unsubscribe?.() };
}
