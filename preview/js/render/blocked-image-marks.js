// 1.7.3 시안 30 2절(안 B): 보안 때문에 불러오지 않은 바깥 그림 자리 — 빗금 칸 + 「바깥 그림 · 불러오지 않음」 꼬리표.
// 편집 화면(#scene)에만 그린다. 내보내기(SVG·PNG·인쇄·한글로 보내기)는 renderObject로 따로 그리므로 여기 것이 들어가지 않는다.
// 표시 조건: 객체에 blockedSrc(js/image-src-policy.js가 바깥 주소를 비울 때 붙임)가 있고 src가 아직 비어 있을 때.
// 다른 그림을 넣어 src가 생기거나 객체를 지우면 표시도 없어진다.
const SVG_NS = "http://www.w3.org/2000/svg";
export const BLOCKED_IMAGE_TAG = "바깥 그림 · 불러오지 않음";

export function isBlockedImage(obj) {
  return !!obj && (obj.type === "image" || obj.type === "svgAsset") && obj.blockedSrc === true && !obj.src
    && Number.isFinite(obj.x) && Number.isFinite(obj.y) && obj.w > 0 && obj.h > 0;
}

// zoom: 화면 화소 / 월드 단위(mm). 빗금 간격·꼬리표 글자는 화면에서 같은 크기로 보이게 한다.
export function blockedImageMark(obj, zoom = 1) {
  const px = value => value / Math.max(zoom || 1, 1e-6);
  const g = document.createElementNS(SVG_NS, "g");
  g.dataset.ui = "blocked-image";
  g.dataset.blockedFor = obj.id || "";
  g.setAttribute("pointer-events", "none");
  const rot = obj.rotation ?? 0;
  if (rot) g.setAttribute("transform", `rotate(${rot},${obj.x + obj.w / 2},${obj.y + obj.h / 2})`);
  const patternId = `blocked-image-hatch-${String(obj.id || "x").replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const defs = document.createElementNS(SVG_NS, "defs");
  const pattern = document.createElementNS(SVG_NS, "pattern");
  pattern.id = patternId;
  pattern.setAttribute("patternUnits", "userSpaceOnUse");
  const step = px(8);
  pattern.setAttribute("width", step); pattern.setAttribute("height", step);
  pattern.setAttribute("patternTransform", "rotate(45)");
  const line = document.createElementNS(SVG_NS, "line");
  line.setAttribute("x1", 0); line.setAttribute("y1", 0); line.setAttribute("x2", 0); line.setAttribute("y2", step);
  line.setAttribute("stroke", "#9aa4b2"); line.setAttribute("stroke-width", px(1.5));
  pattern.append(line); defs.append(pattern); g.append(defs);
  const box = document.createElementNS(SVG_NS, "rect");
  box.setAttribute("x", obj.x); box.setAttribute("y", obj.y); box.setAttribute("width", obj.w); box.setAttribute("height", obj.h);
  box.setAttribute("fill", `url(#${patternId})`);
  box.setAttribute("fill-opacity", "0.55");
  box.setAttribute("stroke", "#8a94a3"); box.setAttribute("stroke-width", px(1)); box.setAttribute("stroke-dasharray", `${px(4)} ${px(3)}`);
  g.append(box);
  // 꼬리표: 칸 왼쪽 위 안쪽. 칸이 아주 작으면 칸 위에 붙인다.
  const fontSize = px(11), padX = px(6), tagH = px(18);
  const tagW = px(BLOCKED_IMAGE_TAG.length * 10.5 + 12);
  const inside = obj.w >= tagW + px(8) && obj.h >= tagH + px(8);
  const tx = inside ? obj.x + px(4) : obj.x, ty = inside ? obj.y + px(4) : obj.y - tagH - px(2);
  const tag = document.createElementNS(SVG_NS, "rect");
  tag.setAttribute("x", tx); tag.setAttribute("y", ty); tag.setAttribute("width", tagW); tag.setAttribute("height", tagH);
  tag.setAttribute("rx", px(4)); tag.setAttribute("fill", "#3a4250"); tag.setAttribute("fill-opacity", "0.92");
  const text = document.createElementNS(SVG_NS, "text");
  text.setAttribute("x", tx + padX); text.setAttribute("y", ty + tagH / 2);
  text.setAttribute("dominant-baseline", "central");
  text.setAttribute("font-size", fontSize);
  text.setAttribute("font-family", "\"IBM Plex Sans KR\", system-ui, sans-serif");
  text.setAttribute("fill", "#f2f4f7");
  text.textContent = BLOCKED_IMAGE_TAG;
  g.append(tag, text);
  return g;
}
