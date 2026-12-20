import {followEndpoints} from "./mechanics/endpoint-links.js?v=1.7.0-four-session-integration";
import {flightSnapshot,constrainCircles} from "./mechanics/attachments.js?v=1.7.0-four-session-integration";
import { createStore } from "./store.js?v=1.7.0-four-session-integration";

export function constrainImageToArtboard(image, artboard) {
  if (image.type !== "image" || image.locked || !(image.w > 0 && image.h > 0)) return;
  const angle = (image.rotation || 0) * Math.PI / 180;
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  let width = image.w * c + image.h * s;
  let height = image.w * s + image.h * c;
  let cx = image.x + image.w / 2, cy = image.y + image.h / 2;
  const scale = Math.min(1, artboard.w / width, artboard.h / height);
  image.w *= scale; image.h *= scale;
  width *= scale; height *= scale;
  cx = Math.max(-artboard.w / 2 + width / 2, Math.min(artboard.w / 2 - width / 2, cx));
  cy = Math.max(-artboard.h / 2 + height / 2, Math.min(artboard.h / 2 - height / 2, cy));
  image.x = cx - image.w / 2; image.y = cy - image.h / 2;
}

const geometry = image => [image.x, image.y, image.w, image.h, image.rotation].join(",");

// 1.7.3(사용자 12-01 결정): 되돌리기·다시 하기 이력은 50개까지 — 오래 작업하면 이력이 끝없이 쌓여 메모리가 불었다.
// 상태를 바꾸는 모든 길이 이 update를 지나므로 여기서 한 번에 자른다(오래된 것부터).
export const UNDO_LIMIT = 50;
function trimHistory(s) {
  if (Array.isArray(s.undoStack) && s.undoStack.length > UNDO_LIMIT) s.undoStack.splice(0, s.undoStack.length - UNDO_LIMIT);
  if (Array.isArray(s.redoStack) && s.redoStack.length > UNDO_LIMIT) s.redoStack.splice(0, s.redoStack.length - UNDO_LIMIT);
}
export function createCanvasStore(initial) {
  const store = createStore(initial);
  return { ...store, update(updater, change) {
    store.update(s => { try { applyUpdate(s); } finally { trimHistory(s); } }, change);
    function applyUpdate(s) {
      const enabled = s.constrainImagesToArtboard;
      const previous = enabled ? new Map(s.objects.filter(o => o.type === "image").map(o => [o.id, geometry(o)])) : null;
      const undoCount = s.undoStack.length, redoCount = s.redoStack.length;
      const objects = s.objects, pages = s.pages, page = s.activePageId;
      const circles=flightSnapshot(s);
      updater(s);
      // Restoring history or changing pages must retain the recorded geometry.
      const restoringRedo = s.objects !== objects && s.redoStack.length < redoCount && s.undoStack.length > undoCount;
      if (circles && s.pages===pages && page===s.activePageId && !restoringRedo && s.undoStack.length>=undoCount && s.redoStack.length<=redoCount)constrainCircles(s,circles);
      followEndpoints(s);
      if (s.pages !== pages || restoringRedo || !enabled || !s.constrainImagesToArtboard || s.undoStack.length < undoCount || page !== s.activePageId) return;
      for (const image of s.objects) {
        if (image.type === "image" && previous.get(image.id) !== geometry(image)) constrainImageToArtboard(image, s.artboard);
      }
    }
  } };
}
