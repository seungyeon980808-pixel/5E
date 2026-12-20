// 1.7.3: 클립보드 그림을 문서(5E_hwp)에 넣을 때의 실제 크기(mm).
// 항목에 적힌 실제 크기(5E 복사가 적는 mm) → PNG pHYs(미터당 화소) 순서로 보고, 둘 다 없으면 null(부르는 쪽이 기본값을 정한다).
export function pngPhysicalSize(bytes, width, height) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b.length < 33 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = 8; at + 12 <= b.length;) {
    const size = view.getUint32(at), kind = String.fromCharCode(b[at + 4], b[at + 5], b[at + 6], b[at + 7]);
    if (at + size + 12 > b.length) break;
    if (kind === 'pHYs' && size === 9 && b[at + 16] === 1) {
      const x = view.getUint32(at + 8), y = view.getUint32(at + 12);
      return x && y ? { widthMm: width / x * 1000, heightMm: height / y * 1000 } : null;
    }
    if (kind === 'IDAT' || kind === 'IEND') break;
    at += size + 12;
  }
  return null;
}

export function clipPhysicalSize(item, bytes, width, height) {
  const mm = item?.mm;
  if (Number(mm?.w) > 0 && Number(mm?.h) > 0) return { widthMm: Number(mm.w), heightMm: Number(mm.h) };
  return pngPhysicalSize(bytes, width, height);
}
