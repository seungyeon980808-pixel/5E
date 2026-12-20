/* Angle-v2 projection. Legacy objects stay in annotations until explicitly edited. */
import { SVG_NS, grayHex, makeArrowHead, markHeadOptions, applyDash } from './core.js?v=1.7.0-four-session-integration';
import { dimensionLabel } from '../dimension-label.js?v=1.7.0-four-session-integration';
const num = (v, fallback) => Number.isFinite(v) ? v : fallback;
const node = (tag, attrs = {}) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
};

export function renderAngleMark(obj) {
  const g = node('g', { 'data-angle-version': 2 });
  if (obj.id) g.dataset.id = obj.id;
  const x = num(obj.x, 0), y = num(obj.y, 0);
  const r = Math.max(.0001, num(obj.radius, 0));
  const start = num(obj.startAngle, 0), sweep = Math.max(-360, Math.min(360, num(obj.sweepAngle, 0)));
  const mode = obj.arcMode || 'normal';
  const count = Math.max(1, Math.min(3, Math.round(num(obj.arcCount, mode === 'equal' ? 2 : 1))));
  const gap = Math.max(0, num(obj.arcGap, 1));
  const outer = r + (count - 1) * gap;
  const sw = Math.max(0, num(obj.strokeWidth, .2)), color = grayHex(obj.strokeLevel);
  const point = (radius, angle) => {
    const a = angle * Math.PI / 180;
    return { x: x + radius * Math.cos(a), y: y - radius * Math.sin(a) };
  };
  // Split at half turns: SVG's single elliptical arc cannot represent full turns.
  const arcPath = radius => {
    const p = point(radius, start);
    let d = `M ${p.x} ${p.y}`;
    const steps = Math.max(1, Math.ceil(Math.abs(sweep) / 180));
    for (let i = 1; i <= steps; i++) {
      const q = point(radius, start + sweep * i / steps);
      d += ` A ${radius} ${radius} 0 0 ${sweep >= 0 ? 0 : 1} ${q.x} ${q.y}`;
    }
    return d;
  };
  const p0 = point(outer, start);
  // Keep the transparent sector in the rendered/exported SVG for selection.
  g.appendChild(node('path', { d: `M ${x} ${y} L ${p0.x} ${p0.y}` + arcPath(outer).replace(/^M [^A]+/, '') + ' Z',
    fill: 'transparent', stroke: 'none', 'data-angle-part': 'body' }));
  const heads = obj.arcHeads ?? (mode === 'rotation' ? 'end' : 'none');
  const opts = markHeadOptions({ arrowShape: 'exam', ...obj });
  for (let i = 0; i < count; i++) {
    const radius = r + i * gap;
    const arc = node('path', { d: arcPath(radius), fill: 'none', stroke: color,
      'stroke-width': sw, 'data-angle-part': 'arc' });
    applyDash(arc, obj); g.appendChild(arc);
    for (const end of ['start', 'end']) {
      if (heads !== end && heads !== 'both') continue;
      const angle = start + (end === 'end' ? sweep : 0), a = angle * Math.PI / 180;
      const sign = (sweep >= 0 ? 1 : -1) * (end === 'end' ? 1 : -1);
      const tip = point(radius, angle);
      const head = makeArrowHead(tip.x, tip.y, -Math.sin(a) * sign, -Math.cos(a) * sign, sw, color, opts);
      head.setAttribute('data-angle-part', 'head'); g.appendChild(head);
    }
  }
  const text = obj.arcMeasure ? `${Math.round(Math.abs(sweep) * 100) / 100}°` : obj.label;
  if (obj.showLabel !== false && text != null && String(text) !== '') {
    const size = Math.max(.1, num(obj.labelSize, 3.4));
    const label = dimensionLabel({ ...obj, dimensionLabelSize: size, markFont: obj.markFont ?? 'hwp', color }, String(text));
    const pos = obj.arcLabelPos || (mode === 'small' ? 'leader' : 'outside');
    const mid = start + sweep / 2, a = mid * Math.PI / 180;
    const clearance = Math.hypot(label.w, label.h) / 2 + .8;
    const lr = pos === 'inside' ? Math.max(0, r - clearance) : outer + clearance;
    const anchor = point(lr, mid);
    if (pos === 'leader') {
      const side = sweep < 0 ? -1 : 1;
      anchor.x += -Math.sin(a) * (size * 2 + 2) * side;
      anchor.y += -Math.cos(a) * (size * 2 + 2) * side;
    }
    anchor.x += num(obj.arcLabelX, 0); anchor.y += num(obj.arcLabelY, 0);
    if (pos === 'leader') {
      const from = point(outer, mid), dx = anchor.x - from.x, dy = anchor.y - from.y;
      const distance = Math.hypot(dx, dy), ux = dx / (distance || 1), uy = dy / (distance || 1);
      const trim = Math.min(Math.abs(ux) > 1e-9 ? (label.w / 2 + .6) / Math.abs(ux) : Infinity,
        Math.abs(uy) > 1e-9 ? (label.h / 2 + .6) / Math.abs(uy) : Infinity);
      if (distance > trim) {
        const to = { x: anchor.x - ux * trim, y: anchor.y - uy * trim };
        const bend = num(obj.arcLeaderBend, 2);
        g.appendChild(node('path', { d: `M ${from.x} ${from.y} Q ${(from.x + to.x) / 2 - uy * bend * 2} ${(from.y + to.y) / 2 + ux * bend * 2} ${to.x} ${to.y}`,
          fill: 'none', stroke: color, 'stroke-width': sw, 'data-angle-part': 'leader' }));
      }
    }
    label.el.setAttribute('data-angle-label', 'true');
    label.el.setAttribute('transform', `translate(${anchor.x} ${anchor.y})`);
    g.appendChild(label.el);
  }
  return g;
}
