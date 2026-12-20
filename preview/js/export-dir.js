/* ===== EXPORT DIR (내보내기 저장 폴더 — 한 번 연결하면 계속 쓴다) =====
 *
 * 왜 따로 떼어 놓나: 폴더 핸들을 쓰는 곳이 둘이다 —
 *   · js/export-batch.js  (페이지 일괄 내보내기)
 *   · js/svg-export.js    (단일 이미지 내보내기)
 * 그런데 export-batch 는 svg-export 를 import 한다. 폴더 코드를 둘 중 하나에 두면
 * import 가 순환한다. 그래서 아무것도 import 하지 않는 이 모듈에 모아 둔다.
 *
 * 동작: File System Access API(showDirectoryPicker)로 폴더를 한 번 고르면 그 핸들을
 * IndexedDB 에 넣어 다음 세션에도 기억한다. 권한은 만료될 수 있으므로 쓰기 직전에
 * 다시 확인한다(사용자 제스처 안에서). 지원하지 않는 브라우저(Firefox/Safari)에서는
 * 이 모듈이 조용히 '없음'을 돌려주고, 부르는 쪽은 기존 다운로드 경로로 떨어진다 —
 * 기능이 사라지지는 않는다.
 */

import { idbAvailable, idbGet, idbSet, idbDel } from "./idb-store.js?v=1.7.0-four-session-integration";

const DIR_CONFIG = {
  export: { key: "export-dir-handle", id: "5e-export" },
  project: { key: "project-dir-handle", id: "5e-project" },
};

export const FS_DIR_SUPPORTED =
  typeof window !== "undefined" && !!window.showDirectoryPicker;

const dirHandles = { export: null, project: null };

function configFor(kind) { return DIR_CONFIG[kind] || DIR_CONFIG.export; }

async function loadSavedHandle(kind) {
  if (dirHandles[kind] || !FS_DIR_SUPPORTED || !idbAvailable()) return dirHandles[kind];
  try {
    const h = await idbGet(configFor(kind).key);
    if (h && typeof h.queryPermission === "function") dirHandles[kind] = h;
  } catch (_) { }
  return dirHandles[kind];
}

async function pickHandle(kind) {
  if (!FS_DIR_SUPPORTED) return null;
  try {
    const h = await window.showDirectoryPicker({ id: configFor(kind).id, mode: "readwrite" });
    if (!h) return null;
    dirHandles[kind] = h;
    if (idbAvailable()) { try { await idbSet(configFor(kind).key, h); } catch (_) {} }
    return h;
  } catch (_) {
    return null;
  }
}

async function clearHandle(kind) {
  dirHandles[kind] = null;
  if (idbAvailable()) { try { await idbDel(configFor(kind).key); } catch (_) {} }
}

/* 폴더에 이미 같은 이름이 있으면 「이름_2.png」, 「이름_3.png」… 처음 비는 이름을 돌려준다.
 * 내보내기 기본 이름은 분 단위 시각이라 같은 분에 두 번 내보내면 이름이 겹친다 —
 * 묻지 않고 덮어쓰면 앞 그림이 사라지므로(F086·F140) 번호를 붙여 둘 다 남긴다. */
async function freeName(dir, filename) {
  const dot = filename.lastIndexOf(".");
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  const ext = dot > 0 ? filename.slice(dot) : "";
  for (let n = 1; n < 1000; n++) {
    const candidate = n === 1 ? filename : `${stem}_${n}${ext}`;
    try { await dir.getFileHandle(candidate); }
    catch (e) { if (e && e.name === "NotFoundError") return candidate; throw e; }
  }
  throw new Error("같은 이름의 파일이 너무 많습니다.");
}

/* 성공하면 실제로 쓴 파일 이름, 실패하면 false. unique면 있던 파일을 덮지 않고 번호를 붙인다. */
async function writeToSavedDir(kind, filename, blob, { unique = false } = {}) {
  const h = await loadSavedHandle(kind);
  if (!h || !(await ensureDirPermission(h))) return false;
  try {
    const name = unique ? await freeName(h, filename) : filename;
    const fh = await h.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(blob);
    await w.close();
    return name;
  } catch (_) {
    return false;
  }
}

/* 저장해 둔 폴더 핸들을 되살린다(권한 요청은 하지 않는다 — 제스처가 없으므로). */
export async function loadSavedDir() {
  return loadSavedHandle("export");
}

export function currentDir() { return dirHandles.export; }
export function currentDirName() { return dirHandles.export ? (dirHandles.export.name || "") : ""; }

export async function ensureDirPermission(handle = dirHandles.export) {
  if (!handle || typeof handle.queryPermission !== "function") return false;
  try {
    if (await handle.queryPermission({ mode: "readwrite" }) === "granted") return true;
    return await handle.requestPermission({ mode: "readwrite" }) === "granted";
  } catch (_) { return false; }
}

/* 폴더 고르기. 사용자 제스처(클릭) 안에서 불러야 한다. */
export async function pickDir() {
  return pickHandle("export");
}

/* 연결 해제 — 다음 내보내기부터는 다시 '저장 위치 묻기'로 돌아간다. */
export async function clearDir() {
  return clearHandle("export");
}

/* 연결된 폴더에 파일 하나를 쓴다. 성공하면 실제로 쓴 파일 이름(같은 이름이 있으면 _2, _3…을 붙인 이름).
 * 폴더가 없거나 권한이 거절되면 false — 부르는 쪽이 다운로드로 떨어지면 된다. */
export async function writeToDir(filename, blob) {
  return writeToSavedDir("export", filename, blob, { unique: true });
}

export async function loadSavedProjectDir() { return loadSavedHandle("project"); }
export function currentProjectDirName() { return dirHandles.project ? (dirHandles.project.name || "") : ""; }
export async function pickProjectDir() { return pickHandle("project"); }
export async function clearProjectDir() { return clearHandle("project"); }
export async function writeProjectToDir(filename, blob) { return !!(await writeToSavedDir("project", filename, blob)); }
