// 11-29 시안 4: 해상도는 300·600 두 개, 처음 값 600. 예전에 고른 200·400은 가까운 쪽으로 옮긴다.
export const EXPORT_DPIS = [300, 600];
export const DEFAULT_EXPORT_DPI = 600;
const DPI_KEY = "5e.export.dpi";
export function nearestExportDpi(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_EXPORT_DPI;
  // 거리가 같으면 큰 쪽(화질을 낮추지 않음)
  return EXPORT_DPIS.reduce((best, d) => (Math.abs(d - n) < Math.abs(best - n) || (Math.abs(d - n) === Math.abs(best - n) && d > best)) ? d : best);
}
export function loadExportDpi(storage = globalThis.localStorage) {
  try { const raw = storage?.getItem(DPI_KEY); return raw == null ? DEFAULT_EXPORT_DPI : nearestExportDpi(raw); } catch { return DEFAULT_EXPORT_DPI; }
}
export function saveExportDpi(dpi, storage) { try { (storage ?? globalThis.localStorage)?.setItem(DPI_KEY, String(nearestExportDpi(dpi))); } catch {} }
