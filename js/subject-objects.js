import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { TEMPLATES } from "./templates.js?v=1.7.0-four-session-integration";

const SUBJECTS = {
  p: {
    label: "물리",
    parts: [
      { name: "역학", cats: ["역학"] },
      { name: "전기자기학", cats: ["회로", "전자기학"] },
      { name: "파동 및 광학", cats: ["광학"] },
      { name: "열역학", cats: ["열역학"] },
      { name: "현대물리학", cats: ["현대물리학"] },
      { name: "표시·주석", cats: ["표시·주석"] },
    ],
  },
  c: {
    label: "화학",
    parts: [
      { name: "원자와 주기율", cats: ["원자·주기율"] },
      { name: "화학 결합과 분자", cats: ["결합·분자"] },
      { name: "물질의 상태", cats: ["물질의 상태"] },
      { name: "반응과 그래프", cats: ["반응·그래프"] },
      { name: "실험 기구", cats: ["실험 기구"] },
      { name: "표시·주석", cats: ["표시·주석"] },
    ],
  },
  b: {
    label: "생명",
    parts: [
      { name: "세포학", cats: ["세포학"] },
      { name: "동식물학", cats: ["동식물학"] },
      { name: "유전학", cats: ["유전학"] },
      { name: "생태학" },
      { name: "표시·주석", cats: ["표시·주석"] },
    ],
  },
  e: {
    label: "지구",
    parts: [
      { name: "지질학", cats: ["지질학"] },
      { name: "해양학", cats: ["해양학"] },
      { name: "기상학", cats: ["기상학"] },
      { name: "천문학", cats: ["천문학"] },
      { name: "표시·주석", cats: ["표시·주석"] },
    ],
  },
};

const SUBJECT_KEY = "5e.subject";
const BROWSER_KEY = "5e.objectBrowser.v1";
const FAVORITES_KEY = "5e.objectFavorites.v1";

const readJson = (key, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value ?? fallback;
  } catch (_) {
    return fallback;
  }
};

const writeJson = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
};

function validIds(ids) {
  return Array.isArray(ids) ? ids.filter((id) => TEMPLATES[id]) : [];
}

// 오브젝트 창(10-24 시안 20 「도구」 탭)이 쓰는 과목·단원 목록과 별표(왼쪽 칸 「즐겨찾기」와 같은 저장 칸).
export const OBJECT_SUBJECTS = SUBJECTS;
export function objectFavorites() { return validIds(readJson(FAVORITES_KEY, [])); }
export function toggleObjectFavorite(id) {
  const list = objectFavorites(), next = list.includes(id) ? list.filter((x) => x !== id) : [id, ...list];
  writeJson(FAVORITES_KEY, next);
  window.dispatchEvent(new CustomEvent("5e:object-favorites-changed"));
  return next.includes(id);
}
// 1.8.0 E04: 왼쪽 칸 「오브젝트」 구역(과목 전환·즐겨찾기·최근·단원 목록, 늘 숨어 있던 것)은 뺐다 — 오브젝트 창 하나로 본다.
// 남은 일: 마지막으로 고른 과목을 <html data-subject>에 걸어 둔다(내 오브젝트 목록이 이 값을 읽는다).
export function initSubjectObjects() {
  const savedBrowser = readJson(BROWSER_KEY, {});
  let legacySubject = null;
  try { legacySubject = localStorage.getItem(SUBJECT_KEY); } catch (_) {}
  const subject = SUBJECTS[savedBrowser.subject] ? savedBrowser.subject : (SUBJECTS[legacySubject] ? legacySubject : "p");
  document.documentElement.setAttribute("data-subject", subject);
  window.dispatchEvent(new CustomEvent("5e:subject-changed", { detail: { subject } }));
}
