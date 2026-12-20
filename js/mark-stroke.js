export const MARK_HEADS = {
  exam: { arrowShape: "exam", arrowLenMul: 10.68, dimHeadWidth: 1, dimNotch: 0.13 },
  basic: { arrowShape: "basic", arrowLenMul: 6.5, dimHeadWidth: 1, dimNotch: 0.16 },
};

// SVG dash arrays use world units (mm); false means no dash attribute.
// Keep this contract compatible with render/core normalizeDashPattern.
export function normalizeDashPattern(pattern) {
  if (!Array.isArray(pattern) || pattern.length < 2) return null;
  const nums = pattern.map(v => Number(v));
  if (nums.some(v => !Number.isFinite(v) || v < 0) || !nums.some(v => v > 0)) return null;
  return nums;
}

export function strokeDash(obj = {}) {
  const pattern = normalizeDashPattern(obj?.dashPattern);
  if (pattern) return pattern.join(' ');
  const length = obj?.dashLength ?? 0, gap = obj?.dashGap ?? 0;
  return length > 0 && gap > 0 ? `${length} ${gap}` : false;
}

export const MARK_STROKE_STYLES = [
  ['solid', '실선'], ['dash', '점선'], ['dashdot', '일점쇄선'], ['dashdotdot', '이점쇄선'],
];
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
function styledDash(style, length, gap) {
  if (style === 'solid') return false;
  const chain = style === 'dashdot' || style === 'dashdotdot';
  const dash = Math.max(.01, finite(length ?? (chain ? 2.4 : 1), 1));
  const space = Math.max(0, finite(gap ?? .6, .6));
  // The short .3mm mark matches the ordinary-line drafting presets.
  if (chain) return [dash, space, .3, space, ...(style === 'dashdotdot' ? [.3, space] : [])].join(' ');
  return `${dash} ${space}`;
}

export function dimensionDash(obj = {}) {
  const style = obj.dimStyle ?? ((obj.dimDashed ?? (obj.dimKind === 'curve')) ? 'dash' : 'solid');
  return styledDash(style, obj.dimDash, obj.dimDashGap);
}

// For mixed extensions this describes only the dashed half. The renderer keeps
// its existing split into a solid half and a dashed half.
export function extensionDash(s = {}) {
  return styledDash(s.style ?? 'solid', s.dash, s.gap);
}
