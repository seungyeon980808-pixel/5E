// 1.7.3 밤샘 F133: 자르기(상자 지우기·잘라내기·직선 자르기)가 객체를 조각으로 바꾼 뒤 그룹 기록(s.groups)을 실제 조각의 groupId에 맞춘다.
// 조각은 원래 객체의 그룹에 남고(inheritGroup), 그룹에 하나만 남으면 그룹을 푼다. 없어진 id를 가리키는 그룹 기록이 남지 않게 한다.
import { rebuildGroups } from './transform.js?v=1.7.0-four-session-integration';

export const inheritGroup = (piece, source) => { if (source?.groupId) piece.groupId = source.groupId; return piece; };

export function syncGroupsAfterCut(s) {
  rebuildGroups(s);
  const loose = new Set(s.groups.filter(g => g.memberIds.length < 2).map(g => g.id));
  if (!loose.size) return;
  for (const o of s.objects) if (loose.has(o.groupId)) delete o.groupId;
  s.groups = s.groups.filter(g => !loose.has(g.id));
}
