import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";
import { snapshotFingerprint, sameFingerprint } from "./project-status.js?v=1.7.0-four-session-integration";

export const DOCUMENT_HISTORY_KIND = "document";

// 기록 한 칸은 구조만 새로 만들고 글자열(그림 data URL 등)은 상태와 함께 쓴다(F022·F045).
// JSON.parse(JSON.stringify())로 복제하면 그림 수십 MB를 기록 한 칸마다 새로 만들었다.
const clone = jsonClone;

export function captureDocumentSnapshot(state) {
  return {
    kind: DOCUMENT_HISTORY_KIND,
    objects: clone(state.objects),
    guides: clone(state.guides || []),
    artboard: clone(state.artboard),
    layers: clone(state.layers || []),
  };
}

export function isDocumentSnapshot(value) {
  return value?.kind === DOCUMENT_HISTORY_KIND
    && Array.isArray(value.objects)
    && Array.isArray(value.guides)
    && value.artboard !== null
    && typeof value.artboard === "object"
    && Array.isArray(value.layers);
}

// 같은지 견줄 때도 그림 src는 옮겨 적지 않고 참조로 견준다(지문이 같으면 JSON 결과도 같다).
function documentFingerprint(value) {
  return snapshotFingerprint({
    objects: value.objects,
    guides: value.guides || [],
    artboard: value.artboard,
    layers: value.layers || [],
  });
}

export function commitDocumentHistory(state, snapshot) {
  if (!isDocumentSnapshot(snapshot)) return false;
  if (sameFingerprint(documentFingerprint(state), documentFingerprint(snapshot))) return false;
  state.undoStack.push(snapshot);
  state.redoStack = [];
  return true;
}
