// 12-02: 캔버스(svg#canvas) 안의 변경 기록 거르기.
// 장면은 state.update마다 통째로 다시 그려진다. body 전체를 보는 MutationObserver(단추 꾸미기·모달·iframe·슬라이더 찾기 등)는
// 캔버스 그림과 관계가 없는데도 그 기록을 모두 받아 노드마다 matches·querySelector를 돌았다.
// 콜백 맨 앞에서 캔버스 안 기록을 빼고, 남은 것이 없으면 아무것도 하지 않는다.
const CANVAS = "svg#canvas";

export function isCanvasRecord(record) {
  const target = record?.target;
  const element = target?.nodeType === 1 ? target : target?.parentElement;
  return !!element?.closest?.(CANVAS);
}

export function withoutCanvasRecords(records) {
  let kept = null;
  for (let index = 0; index < records.length; index += 1) {
    if (isCanvasRecord(records[index])) kept ??= records.slice(0, index);
    else kept?.push(records[index]);
  }
  return kept ?? records;
}
