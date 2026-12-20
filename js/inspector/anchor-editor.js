const names = {
  rect: "사각형",
  ellipse: "원",
  line: "직선",
  spring: "용수철",
  mechanics_slope: "빗면",
  mechanics_mass: "물체",
  mechanics_flight: "포물선",
  mechanics_coil: "용수철",
  mechanics_wheelset: "도르래",
  pulley: "도르래",
};
const labels = {
  left: "왼쪽 실",
  right: "오른쪽 실",
  axis: "회전축",
  pin: "고정점",
  leftTouch: "왼쪽 접점",
  rightTouch: "오른쪽 접점",
  p1: "시작점",
  p2: "끝점",
  mount: "부착점",
  path: "경로",
  base: "바닥",
};
const edges = ["위쪽", "오른쪽", "아래쪽", "왼쪽"];
function name(o) {
  return o.springStyle === "line"
    ? "실"
    : o.lineMode === "arrow"
      ? "화살표"
      : names[o.kind || o.type] || "물체";
}
function site(l) {
  if (l.center) return "중심";
  if (l.angle != null) return "둘레";
  return edges[l.edge] || labels[l.site] || "연결점";
}
export function anchorPanel(actions) {
  const right = document.querySelector("#panel-right"),
    root = document.createElement("section");
  root.id = "anchor-editor";
  document.querySelector("#inspector").append(root);
  let signature = "";
  function add(tag, text, parent = root) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function field(label, tag) {
    const row = add("label", "");
    add("span", label, row);
    const el = add(tag, "", row);
    el.setAttribute("aria-label", label);
    return el;
  }
  function select(label, list, i, action) {
    const el = field(label, "select");
    list.forEach((v, j) => el.add(new Option(v, j)));
    el.selectedIndex = i;
    el.onchange = () => action(el.selectedIndex);
    return el;
  }
  function number(label, value, max, action) {
    const el = field(label, "input");
    el.type = "number";
    el.step = "any";
    el.min = 0;
    el.max = max;
    el.value = Number(value.toFixed(2));
    el.onchange = () => {
      if (el.value === "") el.value = value;
      else action(Math.min(max, Math.max(0, el.valueAsNumber)));
    };
    el.onkeydown = (e) => {
      if (e.key === "Enter") el.blur();
    };
    return el;
  }
  return (data) => {
    if (!data && root.hidden) return;
    right.toggleAttribute("data-anchor-tool", !!data);
    root.hidden = !data;
    if (!data) {
      signature = "";
      return;
    }
    const { start, surface, current: c, find, message, links, locked } = data;
    const next = JSON.stringify(data);
    if (signature === next) return;
    signature = next;
    root.replaceChildren();
    const head = add("header", "");
    add("strong", "앵커", head);
    add("button", "완료", head).onclick = actions.exit;
    const legend = add("div", "");
    legend.className = "anchor-legend";
    for (const v of ["연결 가능", "연결됨", "선택됨"]) add("span", v, legend);
    if (c) {
      add("h3", c.contact ? "면 결합 편집" : "연결 편집");
      const list = links.map(
        (v, i) => i + 1 + " · " + name(find(v.id)) + " " + labels[v.key],
      );
      select(
        "연결",
        list,
        links.findIndex((v) => v.id === c.id && v.key === c.key),
        (i) => actions.select(links[i]),
      );
      const l = c.host;
      const target = add("label", "");
      add("span", "고정 대상", target);
      add("b", name(find(l.id)) + " · " + site(l), target);
      if (l.edge != null)
        select("변", edges, l.edge, (edge) =>
          actions.adjust({ edge }),
        ).disabled = locked;
      if (l.t != null)
        number("위치 (%)", l.t * 100, 100, (t) =>
          actions.adjust({ t: t / 100 }),
        ).disabled = locked;
      if (l.angle != null)
        number("각도 (°)", ((l.angle * 180) / Math.PI + 360) % 360, 360, (v) =>
          actions.adjust({ angle: (v * Math.PI) / 180 }),
        ).disabled = locked;
      add(
        "p",
        message ||
          (locked
            ? "잠긴 물체입니다."
            : c.contact
              ? "선택 도구로 물체를 끌면 면을 따라 이동합니다. Delete로 분리하세요."
              : "새 지점을 클릭해 옮기거나 Delete로 연결만 해제하세요."),
      );
      const row = add("div", "");
      row.className = "anchor-actions";
      add("button", "선택 취소", row).onclick = actions.reset;
      const b = add("button", "연결 해제", row);
      b.disabled = locked;
      b.onclick = actions.detach;
    } else {
      add(
        "h3",
        surface ? "지지면 선택" : start ? "붙일 위치 선택" : "점과 면 붙이기",
      );
      if (start) {
        const row = add("label", "");
        add("span", "시작점", row);
        add("b", name(find(start.id)) + " · " + site(start), row);
      }
      const hint = surface
        ? "받칠 변이나 빗면을 찍으세요."
        : start
          ? "기준이 될 물체의 점을 찍으세요."
          : "파란 점을 찍으면 그 지점이 고정됩니다. 점 사이의 변이나 원 둘레를 찍고 지지면을 선택하세요. 점 위에서는 Option을 누르면 면이 선택됩니다.";
      add("p", message || hint);
      if (start) add("button", "선택 취소").onclick = actions.reset;
      else if (links.length) {
        add("h3", "연결 관리");
        select(
          "편집",
          [
            "초록색 점 선택",
            ...links.map(
              (v, i) => i + 1 + " · " + name(find(v.id)) + " " + labels[v.key],
            ),
          ],
          0,
          (i) => {
            if (i) actions.select(links[i - 1]);
          },
        );
      }
    }
  };
}
