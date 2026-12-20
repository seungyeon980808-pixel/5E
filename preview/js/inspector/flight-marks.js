import { peakTime, riseOf, setRise } from "../mechanics/flight.js?v=1.7.0-four-session-integration";
import {
  limits,
  mark,
  normalizeMark,
  presets,
} from "../mechanics/flight-marks.js?v=1.7.0-four-session-integration";
import { jsonClone } from "../json-clone.js?v=1.7.0-four-session-integration";

const icons = {
  dot: '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  ball: '<circle cx="12" cy="12" r="8"/>',
  arrow: '<path d="M4 20 20 4M8 4h12v12"/>',
  path: '<path d="M2 19 Q12 -10 22 19" stroke-dasharray="3 3"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H3v13h2"/>',
};
const ico = (k) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  icons[k] +
  "</svg>";

const fmt = (n) => Number(n.toFixed(2));
const button = (key, label) =>
  `<button type="button" data-action="${key}">${label}</button>`;
function number(key, label, symbol, unit = "mm") {
  return `<label><span class="lbl" data-symbol="${symbol}" title="${label}">${label}</span>
 <span class="field"><input aria-label="${label}" data-key="${key}" type="number" step="any"><span class="unit">${unit}</span></span></label>`;
}
function toggle(key, label) {
  return `<div class="group">${label}<button type="button" class="switch" data-action="${key}" role="switch" aria-label="${label}"></button></div>`;
}
function fields(m, part) {
  if (part === "path") {
    const add = (kind, label) => button("add-" + kind, "＋ " + label);
    return (
      number("rise", "높이", "H") +
      number("strokeWidth", "선 굵기", "≡") +
      '<div class="cols">' +
      add("dot", "점") +
      add("gray", "공") +
      add("clear", "원") +
      "</div>" +
      toggle("snapCircles", "외부 원 중심 붙이기")
    );
  }
  if (part === "arrow")
    return (
      number("length", "길이", "↔") +
      number("head", "화살촉", "➤") +
      number("weight", "선 굵기", "≡") +
      toggle("reverse", "방향 반전")
    );
  const dot = m.kind === "dot";
  let html =
    number("t", "위치", "↦", "%") +
    '<div class="seg">' +
    ["출발점", "최고점", "도착점"]
      .map((name, i) => button("pos" + i, name))
      .join("") +
    "</div>" +
    number("radius", "반지름", "R");
  if (m.fill !== "none")
    html += `<label><span class="lbl" data-symbol="◩" title="색상">${dot ? "색상" : "채움 색"}</span><span class="pick"><input type="color" data-key="fill" aria-label="색상"><span></span></span></label>`;
  if (!dot) {
    html +=
      toggle("dashed", "점선 테두리") +
      toggle("center", "중심점") +
      toggle("velocity", "속도 화살표");
    if (m.velocity)
      html +=
        '<div class="cols">' + button("arrow", "화살표 편집 ↗") + "</div>";
  }
  return html;
}

export function buildFlightInspector({
  state,
  root,
  panelRight,
  applyArtboard,
}) {
  const actions = panelRight?.querySelector("#image-props-actions");
  if (!root || !actions) return () => {};
  const host = document.createElement("div");
  host.id = "flight-inspector";
  host.hidden = true;
  root.append(host);
  let schema = "",
    canvasOpen = false,
    current = null;
  function actionButton(key, text) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "insp-act";
    b.dataset.flightAction = key;
    b.innerHTML = text;
    b.onclick = () => act(key);
    actions.append(b);
  }
  function sync(o) {
    const visible =
      o?.kind === "mechanics_flight" && o.flightMarks?.length > 0 && !o.locked;
    if (!visible && !current) return;
    panelRight.toggleAttribute("data-flight-selected", visible);
    host.hidden = !visible;
    const s = state.get(),
      edit = s.flightEdit?.id === o?.id ? s.flightEdit : null;
    const index = visible
      ? Math.max(0, Math.min(edit?.index ?? 0, o.flightMarks.length - 1))
      : 0;
    const m = visible ? normalizeMark(o.flightMarks[index]) : null;
    const part =
      edit?.placing || !edit || edit.part === "path"
        ? "path"
        : edit.part === "arrow" && m?.velocity
          ? "arrow"
          : "body";
    const next = visible
      ? JSON.stringify([
          o.id,
          index,
          part,
          m.kind,
          m.fill === "none",
          m.velocity,
          o.flightMarks.length > 1,
          edit?.placing,
        ])
      : "";
    current = visible ? { id: o.id, index, part } : null;
    if (schema !== next) {
      schema = next;
      actions
        .querySelectorAll("[data-flight-action]")
        .forEach((b) => b.remove());
      host.replaceChildren();
      if (!visible) return;
      const path = part === "path",
        arrow = part === "arrow";
      const icon = path
        ? "path"
        : arrow
          ? "arrow"
          : m.kind === "dot"
            ? "dot"
            : "ball";
      const title = path ? "궤도" : arrow ? "속도 화살표" : presets[m.kind][0];
      // Only fixed labels and icons are inserted as markup. Document values use DOM properties.
      host.innerHTML = `<header>포물선 운동<span>›</span><strong>${ico(icon)}${title}</strong></header>
    <section>${fields(m, part)}</section>
    <details class="canvas"><summary>캔버스<small></small></summary><section>${number("w", "너비", "W")}${number("h", "높이", "H")}</section></details>`;
      const canvas = host.querySelector("details");
      canvas.open = canvasOpen;
      canvas.ontoggle = () => {
        if (canvas.isConnected) canvasOpen = canvas.open;
      };
      if (path) {
        if (edit?.placing) actionButton("cancel", "추가 취소 (Esc)");
      } else if (arrow) {
        actionButton("body", "‹ " + presets[m.kind][0]);
        actionButton("velocity", ico("trash") + "화살표 삭제");
      } else {
        // The title doubles as the shape selector without adding a permanent row.
        const select = document.createElement("select");
        select.setAttribute("aria-label", "모양");
        select.title = "모양 변경";
        for (const [kind, [label]] of Object.entries(presets))
          select.add(new Option(label, kind));
        select.value = m.kind;
        select.dataset.key = "kind";
        host.querySelector("strong").append(select);
        actionButton("copy", ico("copy") + "복제");
        if (o.flightMarks.length > 1)
          actionButton("delete", ico("trash") + "삭제");
      }
      root.scrollTop = 0;
    }
    if (!visible) return;
    const values = {
      ...m,
      t: m.t * 100,
      rise: riseOf(o),
      strokeWidth: o.strokeWidth ?? 0.3,
      snapCircles: o.snapCircles,
      ...s.artboard,
    };
    for (const input of host.querySelectorAll("input")) {
      const key = input.dataset.key,
        v = values[key];
      const display = key === "fill" ? v : String(fmt(v));
      if (document.activeElement !== input || input.dataset.synced !== display)
        input.value = display;
      input.dataset.synced = display;
      if (key === "fill")
        input.nextElementSibling.textContent = v.toUpperCase();
    }
    for (const b of host.querySelectorAll("[data-action]")) {
      const key = b.dataset.action;
      if (b.getAttribute("role") === "switch")
        b.setAttribute("aria-checked", String(!!values[key]));
      if (key.startsWith("pos"))
        b.setAttribute(
          "aria-pressed",
          String(Math.abs(m.t - [0, peakTime(o), 1][Number(key[3])]) < 1e-5),
        );
      if (key.startsWith("add-"))
        b.setAttribute("aria-pressed", String(edit?.placing === key.slice(4)));
    }
    host.querySelector("summary small").textContent =
      s.artboard.w + " × " + s.artboard.h + " mm";
  }
  function change(fn) {
    if (!current) return;
    const { id, index, part } = current;
    const s = state.get(),
      o = s.objects.find((v) => v.id === id);
    if (
      o?.locked ||
      !o?.flightMarks?.[index] ||
      s.selectedIds.length !== 1 ||
      s.selectedIds[0] !== id
    )
      return;
    const m = normalizeMark(o.flightMarks[index]);
    const edit = { id, index, part };
    const patch = fn(o, m, edit);
    const changed =
      patch &&
      Object.keys(patch).some(
        (k) => JSON.stringify(patch[k]) !== JSON.stringify(o[k]),
      );
    state.update((draft) => {
      if (changed) {
        draft.undoStack.push(jsonClone(draft.objects));
        draft.redoStack = [];
        Object.assign(
          draft.objects.find((v) => v.id === id),
          patch,
        );
      }
      draft.flightEdit = edit;
    });
  }
  function updateMark(o, m, index) {
    return {
      flightMarks: o.flightMarks.map((raw, i) =>
        i === index ? normalizeMark(m) : raw,
      ),
    };
  }
  function act(key) {
    change((o, m, edit) => {
      if (key === "arrow" || key === "body") {
        edit.part = key;
        return;
      }
      if (key === "cancel") return;
      if (key.startsWith("add-")) {
        const kind = key.slice(4);
        if (state.get().flightEdit?.placing !== kind) edit.placing = kind;
        return;
      }
      if (key === "snapCircles") return { snapCircles: !o.snapCircles };
      if (key === "copy") {
        edit.index = o.flightMarks.length;
        const t = m.t + (m.t > 0.86 ? -0.12 : 0.12);
        return { flightMarks: [...o.flightMarks, { ...m, t }] };
      }
      if (key === "delete" && o.flightMarks.length > 1) {
        const flightMarks = o.flightMarks.filter((_, i) => i !== edit.index);
        edit.index = 0;
        edit.part = "path";
        return { flightMarks };
      }
      if (key.startsWith("pos")) m.t = [0, peakTime(o), 1][Number(key[3])];
      else if (["velocity", "center", "dashed", "reverse"].includes(key))
        m[key] = !m[key];
      if (key === "velocity" && !m.velocity) edit.part = "body";
      return updateMark(o, m, edit.index);
    });
  }
  host.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-action]");
    if (b) act(b.dataset.action);
  });
  host.addEventListener("focusin", (e) => {
    if (e.target.type === "number") e.target.select();
  });
  host.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.type === "number") {
      e.preventDefault();
      e.target.blur();
    }
  });
  host.addEventListener("change", (e) => {
    const field = e.target,
      key = field.dataset.key;
    if (!key || !current) return;
    const v = field.type === "number" ? field.valueAsNumber : field.value;
    if (field.type === "number" && !Number.isFinite(v)) {
      field.value = field.dataset.synced;
      return;
    }
    if (key === "w" || key === "h") {
      const size = { ...state.get().artboard, [key]: v };
      applyArtboard(size.w, size.h);
      field.value = state.get().artboard[key];
      return;
    }
    change((o, m, edit) => {
      if (key === "rise") return setRise(o, Math.max(0, v));
      if (key === "strokeWidth")
        return { strokeWidth: Math.min(2, Math.max(0.1, v)) };
      if (key === "kind") {
        const preset = mark(v);
        if (v === "dot" || m.kind === "dot") m.radius = preset.radius;
        Object.assign(m, {
          kind: v,
          fill: preset.fill,
          dashed: preset.dashed,
          center: preset.center,
        });
      } else if (key === "fill" || Object.hasOwn(limits, key))
        m[key] = key === "t" ? v / 100 : v;
      return updateMark(o, m, edit.index);
    });
    if (field.type === "number") field.value = field.dataset.synced;
  });
  return sync;
}
