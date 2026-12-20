import { endpointKeys, fixedAnchorOnly } from "../mechanics/endpoint-links.js?v=1.7.0-four-session-integration";
import { visible } from "../mechanics/anchor-geometry.js?v=1.7.0-four-session-integration";
import { initAnchorPreview } from "../render/anchors.js?v=1.7.0-four-session-integration";

const labels = {
  p1: "시작점",
  p2: "끝점",
  left: "왼쪽 실",
  right: "오른쪽 실",
};
function relationships(s) {
  const sel =
    s.selectedIds?.length === 1 &&
    s.objects.find((o) => o.id === s.selectedIds[0]);
  if (!sel || !visible(s, sel) || !["V", "rotate"].includes(s.activeTool))
    return [];
  const rows = [];
  for (const o of s.objects) {
    if (!o.anchorMount || !visible(s, o)) continue;
    const host = s.objects.find((t) => t.id === o.anchorMount.host.id);
    if (!host || !visible(s, host) || (o !== sel && host !== sel)) continue;
    rows.push({
      id: o.id,
      key: "mount",
      fixedOnly: true,
      contact: !!o.anchorMount.contact,
      label: o.anchorMount.contact ? "면 결합" : "직접 부착",
      name: "부착점",
      locked: !!(o.locked || o.positionLocked),
    });
  }
  for (const o of endpointKeys(sel).length ? [sel] : s.objects) {
    if (!o.ropeLinks || !visible(s, o)) continue;
    for (const key of endpointKeys(o)) {
      const link = o.ropeLinks[key];
      if (!link || (o !== sel && link.id !== sel.id)) continue;
      const target = o === sel ? s.objects.find((t) => t.id === link.id) : sel;
      if (!target || !visible(s, target)) continue;
      const shape =
        target.type === "ellipse"
          ? link.center
            ? "원 중심"
            : "원 둘레"
          : target.type === "rect"
            ? "사각형"
            : "물체";
      rows.push({
        id: o.id,
        key,
        fixedOnly: fixedAnchorOnly(o, target),
        auto: !fixedAnchorOnly(o, target) && link.mode === "auto",
        label: labels[key],
        name:
          o === sel
            ? shape
            : o.type === "line"
              ? "직선"
              : o.type === "spring"
                ? o.springStyle === "line"
                  ? "실"
                  : "용수철"
                : "도르래",
        locked: !!(o.locked || o.positionLocked),
      });
    }
  }
  return rows;
}
export function initAnchorInspector(state, svg) {
  initAnchorPreview(state, svg);
  const content = document.getElementById("inspector-content");
  if (!content) return;
  const panel = document.createElement("section");
  panel.id = "anchor-links";
  panel.hidden = true;
  content.before(panel);
  let signature = "";
  function edit(row, value) {
    state.update((s) => {
      const o = s.objects.find((t) => t.id === row.id);
      if (
        !o ||
        o.locked ||
        o.positionLocked ||
        !(row.key === "mount" ? o.anchorMount : o.ropeLinks?.[row.key])
      )
        return;
      s.undoStack.push(JSON.parse(JSON.stringify(s.objects)));
      s.redoStack = [];
      if (row.key === "mount") delete o.anchorMount;
      else if (value === "detach") delete o.ropeLinks[row.key];
      else o.ropeLinks[row.key].mode = value;
    });
    svg.focus();
  }
  function sync(s) {
    const rows = relationships(s),
      next = JSON.stringify(rows);
    if (signature === next) return;
    signature = next;
    panel.hidden = !rows.length;
    panel.replaceChildren();
    if (!rows.length) return;
    const title = document.createElement("h3");
    title.textContent = "앵커 연결";
    panel.append(title);
    for (const r of rows) {
      const div = document.createElement("div");
      div.className = "anchor-row";
      div.dataset.mode = r.auto ? "auto" : "fixed";
      div.innerHTML =
        '<span></span><select><option value="fixed">지점 고정</option><option value="auto">자동 연결</option></select><button type="button">해제</button>';
      const [label, select, button] = div.children;
      label.textContent = r.label;
      label.title = r.name;
      select.value = div.dataset.mode;
      select.disabled = button.disabled = r.locked;
      select.setAttribute("aria-label", r.label + " 연결 방식");
      button.setAttribute("aria-label", r.label + " 연결 해제");
      if (r.fixedOnly) {
        const status = document.createElement("small");
        status.textContent = r.contact ? "면 밀착" : "지점 고정";
        status.className = "anchor-fixed-status";
        select.replaceWith(status);
      } else select.onchange = () => edit(r, select.value);
      button.onclick = () => edit(r, "detach");
      panel.append(div);
    }
    const info = document.createElement("p");
    info.textContent = rows.some((r) => r.contact)
      ? "붙인 물체를 끌면 접촉면을 따라 이동합니다."
      : rows.every((r) => r.fixedOnly)
        ? "물체를 옮기거나 돌려도 연결한 지점은 그대로 유지됩니다."
        : "지점 고정은 같은 위치를 유지합니다. 자동 연결은 반대쪽을 향해 움직입니다.";
    panel.append(info);
  }
  state.subscribe(sync);
  sync(state.get());
}
