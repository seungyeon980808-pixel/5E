// 1.7.3 A5(밤샘 F008): 속성 칸에서 아트보드 크기를 바꾸는 것은 실행 취소에 넣지 않는다.
// 그런데 기록에 아무것도 없으면 바로 뒤 ⌘Z가 그 앞의 다른 편집(옮기기 등)을 되돌려, 크기를 되돌리려던 사용자가 앞 작업을 잃었다.
// 크기를 바꿀 때 「지금 객체 그대로」인 기록 한 칸(경계)을 올려 둔다 — 그 칸의 ⌘Z는 객체를 지금 모습으로 두므로 아무것도 바뀌지 않고,
// 아트보드도 건드리지 않는다(객체 배열 기록은 objects만 되돌림, js/transform.js restoreHistoryEntry). 그 다음 ⌘Z부터 앞 편집이 되돌아간다.
// 크기를 잇달아 여러 번 바꾸면 경계는 한 칸만 둔다.
import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";

export function pushArtboardHistoryBarrier(s) {
  const top = s.undoStack[s.undoStack.length - 1];
  if (top && top.artboardBarrier === true) return false;
  const barrier = jsonClone(s.objects);
  Object.defineProperty(barrier, "artboardBarrier", { value: true, enumerable: false });
  s.undoStack.push(barrier);
  s.redoStack = [];
  return true;
}
