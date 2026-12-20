import { isGuide } from "../rope-pulley.js?v=1.7.0-four-session-integration";
import { ropePath } from "../mechanics/rope-route.js?v=1.7.0-four-session-integration";
import { wouldCycle } from "../mechanics/endpoint-links.js?v=1.7.0-four-session-integration";
import { nextObjectId } from "../tools/id.js?v=1.7.0-four-session-integration";
import { jsonClone } from "../json-clone.js?v=1.7.0-four-session-integration";

const kinds = { guideFixed: "고정", guideMoving: "이동", guideEdge: "모서리" };
export function routeEditor(body, state) {
  const box = document.createElement("div");
  box.id = "rope-route";
  body.append(box);
  let key;
  return function sync(o) {
    box.hidden = o.springStyle !== "line";
    if (box.hidden) return;
    const s = state.get(),
      route = o.ropeRoute || [];
    const wheels = s.objects.filter(isGuide);
    const invalid = ropePath(o).invalid;
    const fingerprint = JSON.stringify([
      o.id,
      o.locked,
      o.positionLocked,
      route.map((w) => [w.id, w.side]),
      wheels.map((w) => [w.id, w.variant, w.hidden]),
      o.ropeBreak,
      invalid,
    ]);
    if (key === fingerprint) return;
    key = fingerprint;
    box.replaceChildren();
    function change(fn) {
      state.update((s) => {
        const rope = s.objects.find((a) => a.id === o.id);
        if (!rope || rope.locked || rope.positionLocked) return;
        const before = jsonClone(s.objects);
        if (fn(rope, s) === false) return;
        s.undoStack.push(before);
        s.redoStack = [];
      });
    }
    function row(title) {
      const el = document.createElement("div");
      el.className = "insp-row";
      const label = document.createElement("span");
      label.className = "insp-field-label";
      label.textContent = title;
      el.append(label);
      box.append(el);
      return el;
    }
    function select(r, items, value) {
      const el = document.createElement("select");
      el.className = "insp-input";
      el.setAttribute("aria-label", r.firstChild.textContent);
      for (const [v, t] of items) el.add(new Option(t, v));
      el.value = value;
      el.style.cssText = "min-width:0;width:100%;flex:2";
      r.append(el);
      return el;
    }
    function button(r, title, fn) {
      const el = document.createElement("button");
      el.type = "button";
      el.textContent = title;
      el.className = "insp-input";
      el.style.cssText =
        "width:auto;flex:1;cursor:pointer;white-space:nowrap;text-align:center";
      el.onclick = () => change(fn);
      r.append(el);
    }
    const name = (w) => kinds[w.variant] + " " + (wheels.indexOf(w) + 1);
    route.forEach((w, i) => {
      const wheel = wheels.find((a) => a.id === w.id);
      if (!wheel) return;
      const r = row(i + 1 + " · " + name(wheel));
      const dir = select(
        r,
        [
          [1, "시계"],
          [-1, "반시계"],
        ],
        w.side,
      );
      dir.onchange = () =>
        change((rope) => {
          rope.ropeRoute[i].side = Number(dir.value);
        });
      button(r, "제외", (rope) => {
        rope.ropeRoute.splice(i, 1);
        if (rope.ropeBreak?.segment > i) rope.ropeBreak.segment--;
      });
    });
    const spans = Array.from({ length: route.length + 1 }, (_, i) => [
      i,
      i + 1 + "구간",
    ]);
    const at = select(row("삽입 위치"), spans, route.length);
    at.parentElement.style.display = route.length ? "" : "none";
    const choices = wheels.filter(
      (w) =>
        !w.hidden && !route.some((g) => g.id === w.id) && !wouldCycle(s, o, w),
    );
    const add = row("도르래");
    const pick = select(
      add,
      [
        ...choices.map((w) => [w.id, name(w)]),
        ...Object.entries(kinds).map(([v, t]) => [v, "새 " + t]),
      ],
      choices[0]?.id || "guideFixed",
    );
    button(add, "추가", (rope, s) => {
      const i = Number(at.value),
        list = rope.ropeRoute || [];
      let w = s.objects.find((w) => isGuide(w) && w.id === pick.value);
      const a = list[i - 1] || rope.p1,
        b = list[i] || rope.p2;
      if (!w) {
        if (!Object.hasOwn(kinds, pick.value)) return false;
        const r = Math.max(
          1.5,
          Math.min(5, Math.hypot(b.x - a.x, b.y - a.y) / 6),
        );
        const up = pick.value === "guideMoving" ? 1 : -1;
        const dx = b.x - a.x,
          dy = b.y - a.y;
        const offset =
          (up * 3 * r * (dx < 0 ? -1 : 1)) / (Math.hypot(dx, dy) || 1);
        w = {
          id: nextObjectId(),
          type: "apparatus",
          kind: "pulley",
          variant: pick.value,
          layerId: rope.layerId,
          order: Math.max(0, ...s.objects.map((a) => a.order || 0)) + 1,
          rotation: 0,
          lockAspect: true,
          x: (a.x + b.x) / 2 - dy * offset - r,
          y: (a.y + b.y) / 2 + (dx || dy ? dx * offset : up * 3 * r) - r,
          w: r * 2,
          h: r * 2,
          strokeWidth: rope.strokeWidth ?? 0.3,
          strokeLevel: rope.strokeLevel ?? 0,
        };
        s.objects.push(w);
      }
      if (wouldCycle(s, rope, w) || list.some((g) => g.id === w.id))
        return false;
      const cross =
        (b.x - a.x) * (w.y + w.h / 2 - a.y) -
        (b.y - a.y) * (w.x + w.w / 2 - a.x);
      list.splice(i, 0, { id: w.id, side: cross > 0 ? -1 : 1 });
      if (rope.ropeBreak?.segment > i) rope.ropeBreak.segment++;
      rope.ropeRoute = list;
    });
    const gap = select(
      row("끊어짐"),
      [[-1, "없음"], ...spans],
      o.ropeBreak?.segment ?? -1,
    );
    gap.onchange = () =>
      change((rope) => {
        if (gap.value === "-1") delete rope.ropeBreak;
        else
          rope.ropeBreak = {
            t: 0.5,
            gap: 3,
            ...rope.ropeBreak,
            segment: Number(gap.value),
          };
      });
    if (o.ropeBreak) {
      for (const [prop, label, mul, min, max] of [
        ["t", "위치 (%)", 100, 5, 95],
        ["gap", "간격 (mm)", 1, 0.5, 50],
      ]) {
        const input = document.createElement("input");
        input.type = "number";
        input.className = "insp-input";
        input.min = min;
        input.max = max;
        input.step = mul === 1 ? 0.5 : 1;
        input.value = o.ropeBreak[prop] * mul;
        input.onchange = () =>
          change((rope) => {
            rope.ropeBreak[prop] =
              Math.max(min, Math.min(max, Number(input.value))) / mul;
          });
        row(label).append(input);
      }
    }
    if (invalid) {
      const msg = document.createElement("small");
      msg.textContent = "도르래와 실 끝이 겹치지 않도록 간격을 넓혀 주세요.";
      box.append(msg);
    }
    for (const el of box.querySelectorAll("button,input,select"))
      el.disabled = !!(o.locked || o.positionLocked);
  };
}
