// 11-29 시안 3: 축 이름 방향(가로·세로·돌림). 그래프 창에서 고른 값은 평면의 labelXOrient·labelYOrient에 두고,
// 복원·변환 그래프(reconstruction.axes)에도 같이 적는다. 고른 적이 없으면 복원 결과의 방향, 그것도 없으면 가로.
export const AXIS_TITLE_ORIENTATIONS = ['horizontal', 'vertical', 'rotate'];
export const AXIS_TITLE_ORIENTATION_LABELS = { horizontal: '가로', vertical: '세로', rotate: '돌림' };

const KEY = { x: 'labelXOrient', y: 'labelYOrient' };
const valid = value => AXIS_TITLE_ORIENTATIONS.includes(value);

export function axisTitleOrientation(plane, which) {
  const own = plane?.[KEY[which]];
  if (valid(own)) return own;
  const restored = plane?.reconstruction?.axes?.[which]?.orientation;
  return valid(restored) ? restored : 'horizontal';
}

// 고른 방향을 평면에 적는다. 복원 그래프면 reconstruction.axes에도 같은 값을 남긴다.
export function setAxisTitleOrientation(plane, which, value) {
  if (!plane || !KEY[which] || !valid(value)) return plane;
  plane[KEY[which]] = value;
  const axis = plane.reconstruction?.axes?.[which];
  if (axis && typeof axis === 'object') axis.orientation = value;
  return plane;
}

// 세로 축 이름의 크기(배치 계산용): 한 줄에 한 덩어리씩 쌓는다.
export function axisTitleBox(metric, orientation, size, units = 1) {
  if (orientation === 'vertical') return { w: size * 1.05, h: size * 1.05 * Math.max(1, units) };
  if (orientation === 'rotate') return { w: metric.h, h: metric.w };
  return { w: metric.w, h: metric.h };
}
