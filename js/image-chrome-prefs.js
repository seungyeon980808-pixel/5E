// 1.8.0 결정 D02·D03(12-11): image 화면에서 꼭 있어야 하지 않는 것은 설정 › image에서 끌 수 있다.
// 끈 것은 <html>에 img-hide-<id> 꼴 class를 달아 css/image-chrome-prefs.css가 숨긴다. 단축키·⌘K 길은 그대로 남는다.
// 값은 한 열쇠(JSON)에 둔다. 기본은 모두 켬, 레이어 칸만 끔(D02).
// 1.8.0 개편(12-11): 페이지 탭·작업 도구·아래 탭·격자/스냅/기준 좌표 단추는 화면에서 빠져(머리줄 「페이지 ▾」·도구 줄·설정 › 캔버스 스위치) 목록에서도 뺐다.
import { optionalStorage, previewStorage } from "./preview-storage.js?v=1.7.0-four-session-integration";

const KEY = "5e.image.chrome";
const store = optionalStorage(previewStorage);

export const IMAGE_CHROME_ITEMS = Object.freeze([
  { id: "ruler", label: "자", desc: "캔버스 위·왼쪽 눈금자예요. 끄면 자에서 끌어 내는 안내선도 숨어요", on: true, keys: "자 눈금자 안내선 ruler" },
  { id: "layers", label: "레이어 칸", desc: "속성 칸 맨 아래 레이어 목록이에요. 끈 동안에는 모든 것이 지금 레이어에 그려져요", on: false, keys: "레이어 층" },
]);

function readAll() {
  let saved = {};
  try { saved = JSON.parse(store.getItem(KEY) || "{}") || {}; } catch { saved = {}; }
  const out = {};
  for (const item of IMAGE_CHROME_ITEMS) out[item.id] = typeof saved[item.id] === "boolean" ? saved[item.id] : item.on;
  return out;
}

export function imageChromeShown(id) { return readAll()[id] !== false; }

export function applyImageChrome() {
  const all = readAll(), root = document.documentElement;
  for (const item of IMAGE_CHROME_ITEMS) root.classList.toggle(`img-hide-${item.id}`, !all[item.id]);
}

export function setImageChromeShown(id, shown) {
  if (!IMAGE_CHROME_ITEMS.some((item) => item.id === id)) return;
  const all = readAll();
  all[id] = Boolean(shown);
  store.setItem(KEY, JSON.stringify(all));
  applyImageChrome();
  window.dispatchEvent(new CustomEvent("5e:image-chrome-change", { detail: { id, shown: Boolean(shown) } }));
  // 자가 들고 나면 캔버스 칸 크기가 바뀐다 — 그 자리에서 다시 맞추게 알린다.
  window.dispatchEvent(new Event("resize"));
}
