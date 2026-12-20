import { MARK_HEADS } from "./mark-stroke.js?v=1.7.0-four-session-integration";
// Keep mode-dependent defaults (bar styles, arrow ends, dash) implicit.
export function dimensionDefaults() {
  return {
    dimVersion: 2, lineMode: 'lengthArrow', lineStyle: 'dimensionArrow',
    arrowHead: 'none', dimensionVariant: 'bothBars',
    dimensionLabel: 'L', dimensionLabelSize: 3.4, strokeWidth: 0.15,
    markFont: 'hwp', ...MARK_HEADS.exam, dimKind: 'auto', dimGap: 0.9,
  };
}
