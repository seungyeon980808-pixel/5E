import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { TEMPLATES } from "./templates.js?v=1.7.0-four-session-integration";

// An explicit placement wins over the template's legacy subject. Keep the
// original ids so saved tools, keyboard shortcuts and documents stay valid.
const SUBJECTS = {
  p: {
    label: "물리",
    parts: [
      { name: "운동과 힘", cats: ["역학"] },
      { name: "실·용수철과 도르래", ids: ["rope_line", "spring", "pulley_guideFixed", "pulley_guideMoving", "pulley_guideEdge"] },
      { name: "전기 회로", cats: ["회로"] },
      { name: "전기와 자기", cats: ["전자기학"] },
      { name: "파동과 광학", ids: ["speaker"], cats: ["광학"] },
      { name: "열역학", cats: ["열역학"] },
      { name: "현대물리학", ids: ["phototube"], cats: ["현대물리학"] },
    ],
  },
  c: {
    label: "화학",
    parts: [
      { name: "원자와 주기율", cats: ["원자·주기율"] },
      { name: "결합과 분자", cats: ["결합·분자"] },
      { name: "물질의 상태와 반응", cats: ["물질의 상태", "반응·그래프"] },
    ],
  },
  b: {
    label: "생명과학",
    parts: [
      { name: "세포와 신경", cats: ["세포학", "동식물학"] },
      { name: "유전", cats: ["유전학"] },
    ],
  },
  e: {
    label: "지구과학",
    parts: [
      { name: "지질", cats: ["지질학"] },
      { name: "대기와 해양", cats: ["기상학", "해양학"] },
      { name: "천문", cats: ["천문학"] },
    ],
  },
};

export const EQUIPMENT = {
  label: "실험 장치",
  parts: [
    { name: "조립된 역학 장치", ids: ["cart_track", "pendulum_rig", "circular_motion", "mechanics_wheelset", "mechanics_cord", "pulley_rope"] },
    { name: "광학 실험", ids: ["optical_bench", "lens_model", "refraction_scene", "fringe_pattern"] },
    { name: "용기와 수조", ids: ["vessel_beaker", "vessel_flask", "vessel_round_flask", "vessel_tube", "vessel_cylinder", "vessel_tank", "vessel_round", "vessel_piston", "piston_gas"] },
    { name: "연결관과 부속", cats: ["실험 기구"], ids: ["lab_pipe_valve"] },
    { name: "측정과 고정", ids: ["scale", "spring_balance", "thermometer", "clamp"] },
  ],
};

// Accessible from the separate common-tool shortcuts, search and favorites.
export const SHARED_TOOLS = {
  draw: { label: "작도·주석", parts: [
    { name: "기본 작도", cats: ["공통"] },
    { name: "표시·주석", cats: ["표시·주석"], ids: ["scalebar"] },
    { name: "입체와 좌표축", ids: ["solid_group"] },
  ] },
  plot: { label: "그래프", parts: [
    { name: "그래프와 기호", ids: ["funcgraph", "chart_bar", "chart_pie", "axisbreak", "scatter", "scatter_o"] },
  ] },
};

// Older independent variants remain searchable without crowding the main shelf.
const alternatives = ["projectile_motion", "pendulum", "pulley", "pulley_ceiling", "cart"];
export function objectGroups() {
  const sections = { ...SUBJECTS, lab: EQUIPMENT, ...SHARED_TOOLS };
  const assigned = new Set([...alternatives, ...Object.values(sections)
    .flatMap(section => section.parts.flatMap(part => part.ids || []))]);
  const groups = [], seen = new Set();
  function add(code, part, ids, auxiliary = false) {
    const items = [];
    for (const id of ids) {
      const def = TEMPLATES[id];
      if (!def) continue;
      for (const item of def.kind === "group" ? def.variants : [id]) {
        if (!TEMPLATES[item] || seen.has(item)) continue;
        items.push(item);
        seen.add(item);
      }
    }
    if (items.length) groups.push({ code, part, ids: items, auxiliary });
  }
  for (const [code, section] of Object.entries(sections)) {
    for (const part of section.parts) {
      const ids = Object.keys(TEMPLATES).filter(id => !assigned.has(id)
        && !TEMPLATES[id].hidden && part.cats?.includes(TEMPLATES[id].category));
      add(code, part.name, [...(part.ids || []), ...ids], !!SHARED_TOOLS[code]);
    }
  }
  add("other", "다른 형태", alternatives, true);
  return groups;
}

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
