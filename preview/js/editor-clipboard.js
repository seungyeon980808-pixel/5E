import { OBJECT_TYPE_IDS, SIZE_TYPES, TEXT_MEASURED_TYPES, ENDPOINT_HANDLE_TYPES } from "./object-types.js?v=1.7.0-four-session-integration";
import { blocksCanvasShortcut } from "./platform.js?v=1.7.0-four-session-integration";
import { showAlert } from "./ui-dialogs.js?v=1.7.0-four-session-integration";
import { ownObjectsForPaste } from "./clip-copy.js?v=1.7.0-four-session-integration";
import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";
import { blankOutsideImageSources } from "./image-src-policy.js?v=1.7.0-four-session-integration";

const MIME = "application/x-5e-objects+json";
const FORMAT = "5e-clipboard";
let cloneSequence = 0;
// 5E 클립보드(11-14): ⌘C·⌘X로 고른 객체를 클립보드 저장소에도 넣고(작은 그림 + 객체 원본), ⌘X로 넣은 것은 붙이면 클립보드에서 뺀다.
let clipHook = null, insertRef = null;
export function setClipboardHook(hook) { clipHook = hook; }
// 캔버스 밖에서 만든 객체(그래프 편집기 「클립보드에 넣기」 등)를 ⌘C와 같은 길로 클립보드에 넣는다(11-14).
export function copyObjectsToClip(objects, state) { if (!clipHook || !objects?.length) return false; clipHook.copied(JSON.parse(JSON.stringify(objects)), { cutting: false, clipRef: null, state }); return true; }
// 클립보드 「넣기」: 저장해 둔 5E 객체를 지금 캔버스(마우스 자리 또는 가운데)에 넣는다.
export function insertClipObjects(objects) { if (!insertRef) throw new Error('캔버스가 아직 준비되지 않았습니다.'); insertRef(JSON.parse(JSON.stringify(objects))); }

export function cloneClipboardObjects(objects) {
  const stamp = `${Date.now().toString(36)}_${++cloneSequence}`;
  const ids = new Map(objects.map((obj, i) => [obj.id, `obj_${stamp}_${i}`]));
  const groups = new Map();
  const copies = objects.map((source) => {
    const obj = JSON.parse(JSON.stringify(source));
    // 붙여 넣은 글자·가져온 「내 오브젝트」로 들어온 바깥 그림 주소는 비운다(객체는 남는다).
    blankOutsideImageSources([obj]);
    obj.id = ids.get(source.id);
    if (source.groupId) {
      if (!groups.has(source.groupId)) groups.set(source.groupId, `grp_${stamp}_${groups.size}`);
      obj.groupId = groups.get(source.groupId);
    }
    // A graph copied with its plane stays attached; a standalone graph keeps
    // baked geometry without retaining a reference into the source document.
    if (obj.anchorMount) {
      const {own,host} = obj.anchorMount;
      if (ids.has(host.id)) {
        host.id = ids.get(host.id);
        own.id = obj.id;
      } else delete obj.anchorMount;
    }
    if (obj.ropeRoute) obj.ropeRoute = obj.ropeRoute.filter(w => ids.has(w.id)).map(w => ({...w,id:ids.get(w.id)}));
    if (obj.ropeLinks) {
      for (const [end, link] of Object.entries(obj.ropeLinks)) {
        if (ids.has(link?.id)) link.id = ids.get(link.id);
        else delete obj.ropeLinks[end];
      }
      if (!Object.keys(obj.ropeLinks).length) delete obj.ropeLinks;
    }
    if (source.planeId != null) {
      if (ids.has(source.planeId)) obj.planeId = ids.get(source.planeId);
      else delete obj.planeId;
    }
    if (source.aiParentImageId != null) {
      if (ids.has(source.aiParentImageId)) obj.aiParentImageId = ids.get(source.aiParentImageId);
      else delete obj.aiParentImageId;
    }
    if (obj.type === "line" && (obj.dimVersion === 2 || obj.vectorVersion === 2)) {
      for (const key of ["dimAnchor1", "dimAnchor2"]) {
        if (!obj[key]) continue;
        if (ids.has(obj[key].id)) obj[key].id = ids.get(obj[key].id);
        else delete obj[key];
      }
    }
    return obj;
  });
  // 구형 직접 편집 그림은 잠금 해제 여부와 무관하게 배경·라벨 그룹을 복구한다.
  const backgrounds = new Map(copies.filter(o => o.type === 'image' && o.aiLabelEditingBackground
    && o.aiEditableLabelPlan?.labels?.length).map(o => [o.id, o]));
  for (const label of copies) {
    const image = backgrounds.get(label.aiParentImageId);
    if (!image || !label.aiAutoLabel) continue;
    image.imageSelectionLocked = false;
    image.groupId ||= image.id + '_image_labels';
    label.groupId = image.groupId;
  }
  return copies;
}

function blocked(event) {
  // 1.7.3: 클립보드 띠에 초점이 있으면 ⌘C·⌘V는 띠의 것(고른 카드 복사)이다.
  return blocksCanvasShortcut(event) || !!event.target?.closest?.(
    "#inspector, .text-editor-overlay, .font-modal-overlay, .text-ctx-menu, .cbs, .cbs-menu");
}

function validGeometry(obj) {
  const point = value => value && Number.isFinite(value.x) && Number.isFinite(value.y);
  if (SIZE_TYPES.has(obj.type)) return point(obj) && Number.isFinite(obj.w) && obj.w > 0 && Number.isFinite(obj.h) && obj.h > 0;
  if (ENDPOINT_HANDLE_TYPES.has(obj.type)) return point(obj.p1) && point(obj.p2);
  if (["polyline", "curve", "funcgraph"].includes(obj.type)) return Array.isArray(obj.points) && obj.points.length > 0 && obj.points.every(point);
  if (TEXT_MEASURED_TYPES.has(obj.type)) return point(obj);
  if (obj.type === "anglearc") return point(obj) && Number.isFinite(obj.radius) && obj.radius > 0;
  if (obj.type === "rightangle") return point(obj) && Number.isFinite(obj.size) && obj.size > 0;
  return false;
}

function readObjects(data) {
  const raw = data.getData(MIME) || data.getData("text/plain");
  if (!raw) return null;
  let payload;
  try { payload = JSON.parse(raw); } catch { return null; }
  if (payload?.format !== FORMAT || payload.version !== 1 || !Array.isArray(payload.objects)) return null;
  const objects = payload.objects;
  if (!objects.length || objects.some(obj => !obj || typeof obj.id !== "string" || !OBJECT_TYPE_IDS.includes(obj.type))) return null;
  if (new Set(objects.map(obj => obj.id)).size !== objects.length) return null;
  if (!objects.every(validGeometry)) throw new Error("invalid clipboard geometry");
  objects.clipRef = typeof payload.clipRef === "string" ? payload.clipRef : null;
  return objects;
}

export function initObjectClipboard(state, insert, rebuildGroups) {
  insertRef = insert;
  const copy = (event, cutting) => {
    if (blocked(event)) return;
    const s = state.get();
    const selected = new Set(s.selectedIds || []);
    const planes = new Set(s.objects.filter(obj => selected.has(obj.id) && obj.type === "coordplane" && (!cutting || !obj.locked)).map(obj => obj.id));
    if (cutting) {
      for (const obj of s.objects) {
        if (obj.locked && planes.has(obj.planeId)) {
          selected.delete(obj.planeId);
          planes.delete(obj.planeId);
        }
      }
    }
    const objects = s.objects.filter(obj => (selected.has(obj.id) || planes.has(obj.planeId)) && (!cutting || !obj.locked));
    if (!objects.length) return;
    // Prevent native cut from removing DOM selections if writing is denied.
    event.preventDefault();
    try {
      if (!event.clipboardData) throw new Error("clipboard unavailable");
      const clipRef = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const payload = JSON.stringify({ format: FORMAT, version: 1, objects, clipRef });
      try { clipHook?.copied?.(objects, { cutting, clipRef, state: state.get() }); } catch { }
      event.clipboardData.setData("text/plain", payload);
      event.clipboardData.setData(MIME, payload);
    } catch {
      void showAlert("클립보드에 복사하지 못했습니다. 원본은 유지됩니다. 다시 시도해 주세요.", { title: "복사 실패" });
      return;
    }
    if (!cutting) return;
    const ids = new Set(objects.map(obj => obj.id));
    state.update(current => {
      current.undoStack.push(jsonClone(current.objects));
      current.redoStack = [];
      current.objects = current.objects.filter(obj => !ids.has(obj.id));
      current.selectedIds = (current.selectedIds || []).filter(id => !ids.has(id));
      current.targetedId = null;
      rebuildGroups(current);
    });
  };
  document.addEventListener("copy", event => copy(event, false));
  document.addEventListener("cut", event => copy(event, true));
  // 1.7.3: ⌘C는 맥 클립보드에 그림(+5E 전용 형식)을 쓴다 — 5E가 방금 쓴 그림이면 그림 붙이기(image-paste)보다 먼저 받아
  // 고칠 수 있는 객체로 붙인다. 글 자료(5E 형식 글)가 함께 있으면 아래 보통 길로.
  document.addEventListener("paste", event => {
    if (blocked(event) || !event.clipboardData || event.target?.closest?.("input,textarea,[contenteditable='true']")) return;
    let text = null; try { text = readObjects(event.clipboardData); } catch { }
    if (text) return;
    const own = ownObjectsForPaste(event.clipboardData);
    if (!own) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    insert(JSON.parse(JSON.stringify(own.objects)));
    if (own.clipRef) try { clipHook?.pasted?.(own.clipRef); } catch { }
  }, true);
  document.addEventListener("paste", event => {
    if (blocked(event) || !event.clipboardData) return;
    try {
      const objects = readObjects(event.clipboardData);
      if (!objects) return;
      event.preventDefault();
      insert(objects);
      if (objects.clipRef) try { clipHook?.pasted?.(objects.clipRef); } catch { }
    } catch {
      event.preventDefault();
      void showAlert("복사한 객체 데이터가 올바르지 않습니다. 원본에서 다시 복사해 주세요.", { title: "붙여넣기 실패" });
    }
  });
}
