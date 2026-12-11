/* ===== ASSET LIBRARY (에셋 라이브러리: 과목별 투명 PNG 에셋 검색·삽입) =====
 *
 * 정적 파일: assets/asset-library/manifest.json + 과목 폴더의 PNG. 서버·API 없음.
 * 기존 이미지 라이브러리(parts-library, SVG)와는 파일·코드를 공유하지 않는다.
 *
 * · 보이는 곳은 오브젝트 창 「그림」 탭(js/object-window.js) 하나다(1.8.0 E04).
 * · 클릭 한 번 = 뷰 중앙에 이미지 객체 1개(Undo 1스텝). 파일을 dataURL로 넣어
 *   저장 파일이 라이브러리 폴더 없이도 열린다.
 * · manifest는 그림 탭을 처음 열 때 1회만 불러온다(앱 시작 비용 0). */

import { insertImageFromSrc } from "./image-paste.js?v=1.7.0-four-session-integration";

const LIB_BASE = "assets/asset-library/";
const SUBJECTS = [["p", "물리"], ["c", "화학"], ["b", "생명"], ["e", "지구"]];
const DEFAULT_MM = 30;

let manifest = null;
let loading = null;

async function fetchJson(path) {
  const res = await fetch(LIB_BASE + path, { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status + " (" + path + ")");
  return res.json();
}

// manifest.json은 과목 묶음 파일 목록(parts)만 가진다. 과목 브랜치가 서로 다른 파일을 고치게 하려는 것.
function loadManifest() {
  loading ??= fetchJson("manifest.json")
    .then(async (data) => {
      if (!data || !Array.isArray(data.parts)) throw new Error("manifest.parts가 없습니다.");
      const parts = await Promise.all(data.parts.map(fetchJson));
      data.items = parts.flatMap((part) => (Array.isArray(part?.items) ? part.items : []));
      for (const item of data.items) {
        item._hay = [item.name, item.category, ...(item.keywords || [])].join(" ").toLowerCase();
        item._hayNs = item._hay.replace(/\s+/g, "");
      }
      manifest = data;
      return data;
    })
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("파일을 읽지 못했습니다."));
    reader.readAsDataURL(blob);
  });
}

async function insertItem(state, item) {
  const res = await fetch(LIB_BASE + item.file, { cache: "force-cache" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const src = await blobToDataUrl(await res.blob());
  const vb = state.get().viewBox;
  const center = { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
  const id = await insertImageFromSrc(state, src, {
    at: center,
    preserveBytes: true,
    sourceMetadata: {
      provider: "asset-library", itemId: item.id, title: item.name, fileName: item.file,
      sourceKind: "ai-generated", locator: item.referenceExam || "",
    },
  });
  const [w, h] = Array.isArray(item.defaultMm) ? item.defaultMm : [DEFAULT_MM, DEFAULT_MM];
  // 삽입 직전 스냅샷이 이미 undo에 들어가 있어 크기 보정은 같은 Undo 1스텝에 포함된다.
  state.update((s) => {
    const obj = s.objects.find((o) => o.id === id);
    if (!obj) return;
    Object.assign(obj, { name: item.name, x: center.x - w / 2, y: center.y - h / 2, w, h });
  });
}

// 오브젝트 창(10-24 시안 20 「그림」 탭)이 쓰는 목록 · 미리보기 주소 · 넣기.
let _assetState = null;
export async function assetLibraryItems() { await loadManifest(); return manifest.items; }
export const assetThumbUrl = (item) => LIB_BASE + (item.thumb || item.file);
export function insertAssetItem(item) {
  if (!_assetState) return Promise.reject(new Error("캔버스가 준비되지 않았습니다."));
  return insertItem(_assetState, item);
}
// 1.8.0 E04: 왼쪽 칸 「에셋 라이브러리」 구역(늘 숨어 있던 것)은 뺐다 — 에셋은 오브젝트 창 「그림」 탭 하나로 본다.
export function initAssetLibrary(state) {
  _assetState = state;
}
