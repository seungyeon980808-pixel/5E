// 1.8.0 결정 D02·D03(12-11): image 화면에서 꼭 있어야 하지 않는 것은 설정 › image에서 끌 수 있다.
// 끈 것은 <html>에 img-hide-<id> 꼴 class를 달아 css/image-chrome-prefs.css가 숨긴다. 단축키·⌘K 길은 그대로 남는다.
// 값은 한 열쇠(JSON)에 둔다. 기본은 모두 켬, 레이어 칸만 끔(D02).
import { optionalStorage, previewStorage } from "./preview-storage.js?v=1.7.0-four-session-integration";

const KEY = "5e.image.chrome";
const store = optionalStorage(previewStorage);

export const IMAGE_CHROME_ITEMS = Object.freeze([
  { id: "ruler", label: "자", desc: "캔버스 위·왼쪽 눈금자예요. 끄면 자에서 끌어 내는 안내선도 숨어요", on: true, keys: "자 눈금자 안내선 ruler" },
  { id: "pageTabs", label: "페이지 탭", desc: "캔버스 아래 페이지 줄이에요. 끄면 지금 페이지만 보여요", on: true, keys: "페이지 탭 쪽" },
  { id: "workTools", label: "작업 도구", desc: "왼쪽 칸 아래 「이미지 객체화」 묶음이에요. 꺼도 ⌥B·⌘K로 열려요", on: true, keys: "작업 도구 이미지 객체화" },
  { id: "bottomTabs", label: "아래 탭", desc: "오브젝트·라이브러리·그래프·AI 이미지 탭이에요. 꺼도 ⌘F·⌥⌘L·⌥G·⌥I로 열려요", on: true, keys: "아래 탭 오브젝트 라이브러리 그래프 AI 이미지" },
  { id: "gridBtn", label: "격자 단추", desc: "머리줄 격자 켜기·끄기 단추예요. 격자 기본값은 위 「캔버스 격자」에서 정해요", on: true, keys: "격자 단추 그리드" },
  { id: "snapBtn", label: "자동 정렬 단추", desc: "머리줄 스냅 켜기·끄기 단추예요. 꺼도 지금 켜진 스냅은 그대로예요", on: true, keys: "스냅 자동 정렬 단추" },
  { id: "originBtn", label: "기준 좌표 단추", desc: "머리줄 「자유 이동 · 위치 고정」 단추예요", on: true, keys: "기준 좌표 고정 자유 이동" },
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
  // 자·페이지 탭·아래 탭이 들고 나면 캔버스 칸 크기가 바뀐다 — 그 자리에서 다시 맞추게 알린다.
  window.dispatchEvent(new Event("resize"));
}
