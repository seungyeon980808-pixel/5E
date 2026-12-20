// 설정 › AI 연결 · 기능별 설정 · 일반(이름) — 12-14 개편 시안(5E-개편비교.html 「설정」).
// AI 연결은 회사(ChatGPT·Claude·Gemini·DeepSeek·Grok)를 고르고 「계정 연결 / API 연결」을 고른다.
// 키 입력·연결 확인 같은 실제 동작은 settings.js가 예전 id 그대로 배선한다. 여기서는 겉모습과
// 회사·방식 고르기, 연결 상태 점, 기능별 모델·생각 깊이(하네스와 같은 저장 열쇠)만 맡는다.
import { escapeHtml } from "./html-escape.js?v=1.7.0-four-session-integration";
import {
  BRANDS, MODE_NAMES, DEPTH_LABELS, connectTarget, brandOfRoute,
  readProfiles, setModeModel, setModeDepth,
} from "../assets/harness/model-catalog.js";

export const USER_NAME_KEY = "5e.userName";
const DEFAULT_NAME = "선생님";

export function ensureSettingsAiStyles() {
  if (document.getElementById("settings-ai-styles")) return;
  const link = document.createElement("link");
  link.id = "settings-ai-styles";
  link.rel = "stylesheet";
  const url = new URL("../css/settings-ai.css", import.meta.url);
  url.search = new URL(import.meta.url).search;
  link.href = url.href;
  document.head.append(link);
}

/* ----- 이름 ----- */
export function getUserName(storage) {
  try { return (storage.getItem(USER_NAME_KEY) || "").trim().slice(0, 20) || DEFAULT_NAME; } catch { return DEFAULT_NAME; }
}
export function setUserName(storage, value) {
  const name = String(value || "").replace(/\s+/g, " ").trim().slice(0, 20);
  try { if (name && name !== DEFAULT_NAME) storage.setItem(USER_NAME_KEY, name); else storage.removeItem(USER_NAME_KEY); } catch { return getUserName(storage); }
  const shown = getUserName(storage);
  window.dispatchEvent(new CustomEvent("5e:user-name-change", { detail: { name: shown } }));
  return shown;
}
export function userNameRow(prefRow, storage) {
  const name = getUserName(storage);
  return prefRow('<label for="pref-user-name">이름</label>', "설정 왼쪽 아래와 대화 화면에 보이는 이름이에요",
    `<input id="pref-user-name" class="modal-input" type="text" maxlength="20" autocomplete="off" spellcheck="false" placeholder="${DEFAULT_NAME}" value="${escapeHtml(name === DEFAULT_NAME ? "" : name)}">`,
    { keys: "이름 바꾸기 사용자 선생님 프로필 닉네임" });
}
export function wireUserName(overlay, storage) {
  const input = overlay.querySelector("#pref-user-name");
  const paint = (name) => {
    const me = overlay.querySelector(".ag-me");
    if (!me) return;
    me.querySelector("b").textContent = name;
    me.querySelector(".av").textContent = Array.from(name)[0] || "선";
  };
  paint(getUserName(storage));
  input?.addEventListener("change", () => {
    const name = setUserName(storage, input.value);
    input.value = name === DEFAULT_NAME ? "" : name;
    paint(name);
  });
}

/* ----- AI 연결 ----- */
// 회사마다 두 방식의 줄. 입력칸·단추 id는 예전 그대로 둬서 settings.js 배선과 검사가 이어진다.
export function aiConnectHtml({ prefRow, sec, rows }) {
  const tabs = BRANDS.map((b) => `<button type="button" class="ai-brand-tab" role="tab" data-brand="${b.id}" aria-selected="false">${b.label}<i class="ai-dot" aria-hidden="true"></i></button>`).join("");
  const methodSeg = (brand) => `<span class="ag-seg ai-methods" role="group" aria-label="${brand} 연결 방식"><button type="button" class="pref-scale-btn" data-method="account" aria-pressed="false">계정 연결<i class="ai-dot" aria-hidden="true"></i></button><button type="button" class="pref-scale-btn" data-method="api" aria-pressed="false">API 연결<i class="ai-dot" aria-hidden="true"></i></button></span>`;
  const panel = (brand, method, conn, body) => `<div class="ag-c ai-method-panel" data-method-panel="${method}"${conn ? ` data-conn="${conn}"` : ""} hidden>${body}</div>`;
  const brandSec = (b, account, api) => `<section class="ag-sec ai-brand" data-brand="${b.id}" role="tabpanel" aria-label="${b.label}" hidden>
      <h3 class="ag-h2"><span class="crumbs"></span>${b.label}<span class="provider-status"></span></h3>
      <div class="ai-method-row">${methodSeg(b.label)}</div>
      ${account}${api}</section>`;
  const none = (text, keys) => prefRow(text, "", "", { keys });
  const [chatgpt, claude, gemini, deepseek, grok] = BRANDS;
  return `
    ${sec("기본 AI", rows.provider + rows.status)}
    <div class="ai-brand-tabs" role="tablist" aria-label="AI 회사">${tabs}</div>
    ${brandSec(chatgpt,
      panel("chatgpt", "account", "codex", rows.codex + rows.codexModels),
      panel("chatgpt", "api", "", none("OpenAI API 키 연결은 아직 지원하지 않아요. 계정 연결을 써 주세요", "openai chatgpt gpt api 키")))}
    ${brandSec(claude,
      panel("claude", "account", "claude-code", rows.claudeCode),
      panel("claude", "api", "claude", rows.claudeKey + rows.claudeModel))}
    ${brandSec(gemini,
      panel("gemini", "account", "antigravity", rows.agy),
      panel("gemini", "api", "gemini", rows.geminiKey + rows.geminiModel))}
    ${brandSec(deepseek,
      panel("deepseek", "account", "", none("DeepSeek는 API 키로만 연결해요", "deepseek 딥시크 계정")),
      panel("deepseek", "api", "deepseek", rows.deepseekKey + rows.deepseekModel))}
    ${brandSec(grok,
      panel("grok", "account", "", none("Grok 연결은 준비 중이에요. 아직 대화에 쓸 수 없어요", "grok 그록 xai 계정")),
      panel("grok", "api", "", none("Grok API 키 연결은 준비 중이에요", "grok 그록 xai api 키")))}`;
}

// 기본으로 펼칠 회사·방식: 진입점이 넘긴 service > 지금 고른 기본 AI.
export function initialConnectTarget(service, { provider, claudeMode, hasGeminiKey }) {
  const explicit = connectTarget(service);
  if (explicit) return explicit;
  if (provider === "claude") return { brand: "claude", method: claudeMode === "code" ? "account" : "api" };
  if (provider === "auto" && hasGeminiKey) return { brand: "gemini", method: "api" };
  return connectTarget(provider) || { brand: "chatgpt", method: "account" };
}

export function wireAiConnect(overlay, { target, onMethod }) {
  const tabs = [...overlay.querySelectorAll(".ai-brand-tab")];
  const brands = [...overlay.querySelectorAll(".ai-brand")];
  const chosen = {};
  const show = (brandId, method) => {
    if (!brands.some((b) => b.dataset.brand === brandId)) brandId = "chatgpt";
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.brand === brandId)));
    brands.forEach((sec) => {
      const on = sec.dataset.brand === brandId;
      sec.hidden = !on;
      if (!on) return;
      const m = method || chosen[brandId] || (sec.querySelector('[data-method-panel="account"][data-conn]') ? "account" : "api");
      chosen[brandId] = m;
      sec.querySelectorAll("[data-method]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.method === m)));
      sec.querySelectorAll("[data-method-panel]").forEach((p) => { p.hidden = p.dataset.methodPanel !== m; });
    });
  };
  tabs.forEach((t) => t.addEventListener("click", () => show(t.dataset.brand)));
  overlay.querySelectorAll(".ai-brand [data-method]").forEach((b) => b.addEventListener("click", () => {
    const brand = b.closest(".ai-brand").dataset.brand;
    show(brand, b.dataset.method);
    onMethod?.(brand, b.dataset.method);
  }));
  // 회사 고르개는 좌우 방향키로 옮긴다.
  overlay.querySelector(".ai-brand-tabs")?.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    next.focus(); show(next.dataset.brand);
  });
  show(target?.brand, target?.method);
  return {
    show,
    // 찾기·명령 찾기로 칸을 열 때 그 칸이 든 회사·방식을 편다.
    reveal(node) {
      const sec = node?.closest?.(".ai-brand");
      if (sec) show(sec.dataset.brand, node.closest("[data-method-panel]")?.dataset.methodPanel);
    },
    // 방식마다 연결 상태 점을 칠하고, 회사 칸에는 한 방식이라도 되면 점을 켠다.
    paint(okByConn) {
      for (const sec of brands) {
        let any = false;
        sec.querySelectorAll("[data-method-panel]").forEach((p) => {
          const ok = !!(p.dataset.conn && okByConn[p.dataset.conn]);
          any ||= ok;
          sec.querySelector(`[data-method="${p.dataset.methodPanel}"] .ai-dot`)?.classList.toggle("is-ok", ok);
        });
        overlay.querySelector(`.ai-brand-tab[data-brand="${sec.dataset.brand}"] .ai-dot`)?.classList.toggle("is-ok", any);
        const status = sec.querySelector(".provider-status");
        status.textContent = sec.dataset.brand === "grok" ? "준비 중" : any ? "연결됨" : "연결 안 됨";
        status.classList.toggle("ok", any);
      }
    },
  };
}

/* ----- 기능별 설정: 기능마다 모델 · 생각 깊이 ----- */
const BRAND_ORDER = ["chatgpt", "claude", "gemini", "deepseek"];
function modelOptions(list, current) {
  const groups = new Map(BRAND_ORDER.map((b) => [b, []]));
  const head = [];
  list.forEach((m, n) => {
    const opt = `<option value="${n}" data-route="${m.route || ""}"${n === current ? " selected" : ""}>${escapeHtml(m.label)}</option>`;
    if (!m.route) head.push(opt); else groups.get(brandOfRoute(m.route))?.push(opt);
  });
  return head.join("") + BRAND_ORDER.filter((b) => groups.get(b).length)
    .map((b) => `<optgroup label="${BRANDS.find((x) => x.id === b).label}">${groups.get(b).join("")}</optgroup>`).join("");
}
const modelSelect = (state, mode, col, rank, label) => {
  const list = state.lists[col], cur = state.prefs[mode][col][rank];
  return `<select class="modal-select ai-model-select" data-feature-mode="${mode}" data-feature-col="${col}" data-feature-rank="${rank}" aria-label="${escapeHtml(label)}">${rank ? `<option value="-1"${cur == null ? " selected" : ""}>사용 안 함</option>` : ""}${modelOptions(list, cur ?? -1)}</select>`;
};
const depthSelect = (state, mode) => `<select class="modal-select ai-depth-select" data-feature-depth="${mode}" aria-label="${escapeHtml(MODE_NAMES[mode])} 생각 깊이">${DEPTH_LABELS.map((t, n) => `<option value="${n}"${n === state.prefs[mode][2] ? " selected" : ""}>${t}</option>`).join("")}</select>`;
const FEATURE_DESC = ["질문에 빠르게 답해요", "수업 흐름과 활동을 짜요", "문항 초안을 만들고 고쳐요", "성취기준에 맞춰 설계하고 정답을 검토해요"];

/* ----- 고급 모델 설정: 단계별 모델(roles) · 독립 풀이 모델(solvers) ----- */
const PROFILE_KEY = "5e.harness.profiles.v1";
const ROLE_KEYS = [["analysis", "자료 분석"], ["design", "문항 설계"], ["draft", "문항 생성"], ["correction", "문항 교정"]];
const SOLVER_DEFAULT = [7, 6, 5];
const SOLVER_LABELS = ["풀이 ①", "풀이 ②", "불일치 시 재검증"];
const isSolverCandidate = (m) => !!m.route && (/^gpt-/.test(m.id) || m.id === "opus" || m.id === "sonnet" || m.id === "gemini-3.8-flash" || m.id.startsWith("agy:"));
const roleChoices = (list) => list.filter((m) => m.route && m.id !== "default");
function readSolvers(state) {
  const list = state.lists[0], s = state.saved?.solvers;
  const ok = Array.isArray(s) && s.length === 3 && s.every((n) => Number.isInteger(n) && list[n] && isSolverCandidate(list[n])) && new Set(s).size === 3;
  return ok ? s.slice() : SOLVER_DEFAULT.slice();
}
function readRoles(state) {
  const ids = new Set(roleChoices(state.lists[0]).map((m) => m.id));
  const r = state.saved?.roles, out = {};
  if (r && typeof r === "object") for (const [k] of ROLE_KEYS) if (typeof r[k] === "string" && ids.has(r[k])) out[k] = r[k];
  return out;
}
function roleSelect(state, key, label) {
  const cur = readRoles(state)[key] || "";
  const opts = roleChoices(state.lists[0]).map((m) => `<option value="${escapeHtml(m.id)}" data-route="${m.route}"${m.id === cur ? " selected" : ""}>${escapeHtml(m.label)}</option>`).join("");
  return `<select class="modal-select ai-role-select" data-role-key="${key}" aria-label="${escapeHtml(label)} 모델"><option value=""${cur ? "" : " selected"}>기본 모델 따름</option>${opts}</select>`;
}
function solverSelect(state, slot) {
  const cur = readSolvers(state)[slot];
  const opts = state.lists[0].map((m, n) => isSolverCandidate(m) ? `<option value="${n}" data-route="${m.route}"${n === cur ? " selected" : ""}>${escapeHtml(m.label)}</option>` : "").join("");
  return `<select class="modal-select ai-solver-select" data-solver-slot="${slot}" aria-label="독립 풀이 ${escapeHtml(SOLVER_LABELS[slot])} 모델">${opts}</select>`;
}
function writeAdvanced(storage, patch) {
  const state = readProfiles(storage);
  storage.setItem(PROFILE_KEY, JSON.stringify({ ...state.saved, prefs: state.prefs, ...patch(state) }));
}

export function featuresHtml({ prefRow, sec, storage = globalThis.localStorage }) {
  const state = readProfiles(storage);
  const advanced = ROLE_KEYS.map(([key, name]) => prefRow(name, "", roleSelect(state, key, name),
    { keys: `${name} 단계 모델 고급`, cls: "ai-feature-row" })).join("")
    + SOLVER_LABELS.map((name, n) => prefRow(name, "", solverSelect(state, n),
      { keys: `독립 풀이 ${name} 모델 불일치 재검증 고급`, cls: "ai-feature-row" })).join("");
  const main = MODE_NAMES.map((name, n) => prefRow(name, FEATURE_DESC[n],
    modelSelect(state, n, 0, 0, `${name} 모델`) + depthSelect(state, n),
    { keys: `${name} 모델 생각 깊이 노력 effort 기본값`, cls: "ai-feature-row" })).join("");
  const backup = MODE_NAMES.map((name, n) => prefRow(name, "",
    modelSelect(state, n, 0, 1, `${name} 2순위 모델`) + modelSelect(state, n, 0, 2, `${name} 3순위 모델`),
    { keys: `${name} 대체 모델 2순위 3순위`, cls: "ai-feature-row" })).join("");
  const images = MODE_NAMES.map((name, n) => prefRow(name, "", modelSelect(state, n, 1, 0, `${name} 이미지 모델`),
    { keys: `${name} 이미지 모델 그림`, cls: "ai-feature-row" })).join("");
  return `
    <section class="ag-sec" id="pref-feature-models"><h3 class="ag-h2"><span class="crumbs"></span>AI 모델<button type="button" class="ai-link" data-open-connect>연결 관리</button></h3>
      <div class="ag-c">${main}</div>
      <details class="ai-fold" id="pref-feature-backup"><summary>대체 모델 2·3순위</summary><p class="pref-note">1순위를 쓸 수 없을 때 차례로 써요. 연결하지 않은 회사의 모델은 고를 수 없어요.</p><div class="ag-c">${backup}</div></details>
      <details class="ai-fold" id="pref-feature-images"><summary>이미지 모델</summary><div class="ag-c">${images}</div></details>
      <details class="ai-fold" id="pref-feature-advanced"><summary>고급 모델 설정</summary><p class="pref-note">따로 지정하지 않은 단계는 해당 모드의 모델을 사용해요. 두 풀이가 다르면 세 번째 모델로 다시 검증해요.</p><div class="ag-c">${advanced}</div><button type="button" class="ai-link" data-advanced-reset>추천 설정 복원</button></details>
    </section>
    ${sec("화면 효과", `<div class="ai-slot" id="clip-motion-settings" data-settings-slot="clip-motion"></div>`)}`;
}

// 연결 상태를 받아 연결 안 된 회사의 모델을 막는다(고른 값은 그대로 보이게 둔다).
export function paintFeatureAvailability(overlay, okByRoute) {
  overlay.querySelectorAll(".ai-model-select option[data-route], .ai-role-select option[data-route], .ai-solver-select option[data-route]").forEach((o) => {
    const route = o.dataset.route;
    if (!route) return;
    const ok = !!okByRoute[route];
    o.disabled = !ok && !o.selected;
    const base = o.textContent.replace(/ · 연결 필요$/, "");
    o.textContent = ok ? base : `${base} · 연결 필요`;
  });
}

export function wireFeatures(overlay, { storage = globalThis.localStorage, notify } = {}) {
  const sync = () => {
    const state = readProfiles(storage);
    overlay.querySelectorAll(".ai-model-select").forEach((s) => {
      const v = state.prefs[+s.dataset.featureMode][+s.dataset.featureCol][+s.dataset.featureRank];
      s.value = String(v ?? -1);
    });
    overlay.querySelectorAll(".ai-depth-select").forEach((s) => { s.value = String(state.prefs[+s.dataset.featureDepth][2]); });
    const roles = readRoles(state), solvers = readSolvers(state);
    overlay.querySelectorAll(".ai-role-select").forEach((s) => { s.value = roles[s.dataset.roleKey] || ""; });
    overlay.querySelectorAll(".ai-solver-select").forEach((s) => { s.value = String(solvers[+s.dataset.solverSlot]); });
  };
  const emit = () => window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key: PROFILE_KEY } }));
  overlay.querySelectorAll(".ai-role-select").forEach((s) => s.addEventListener("change", () => {
    writeAdvanced(storage, (state) => {
      const roles = readRoles(state);
      if (s.value) roles[s.dataset.roleKey] = s.value; else delete roles[s.dataset.roleKey];
      return { roles };
    });
    sync(); emit();
  }));
  overlay.querySelectorAll(".ai-solver-select").forEach((s) => s.addEventListener("change", () => {
    const slot = +s.dataset.solverSlot, value = Number(s.value);
    writeAdvanced(storage, (state) => {
      const solvers = readSolvers(state), old = solvers[slot], dup = solvers.indexOf(value);
      if (dup >= 0 && dup !== slot) solvers[dup] = old;
      solvers[slot] = value;
      return { solvers };
    });
    sync(); emit();
  }));
  overlay.querySelector("[data-advanced-reset]")?.addEventListener("click", () => {
    writeAdvanced(storage, () => ({ roles: {}, solvers: SOLVER_DEFAULT.slice() }));
    sync(); emit();
  });
  overlay.querySelectorAll(".ai-model-select").forEach((s) => s.addEventListener("change", () => {
    const ok = setModeModel(+s.dataset.featureMode, +s.dataset.featureCol, +s.dataset.featureRank, Number(s.value), storage);
    if (!ok) notify?.("1순위는 비울 수 없어요. 먼저 다른 모델을 1순위로 골라 주세요.");
    sync();
    window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key: "5e.harness.profiles.v1" } }));
  }));
  overlay.querySelectorAll(".ai-depth-select").forEach((s) => s.addEventListener("change", () => {
    setModeDepth(+s.dataset.featureDepth, Number(s.value), storage);
    sync();
    window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key: "5e.harness.profiles.v1" } }));
  }));
  // 다른 창(하네스 모델 고르개)에서 바꾼 값도 따라간다.
  const onStorage = (e) => { if (e.key === "5e.harness.profiles.v1") sync(); };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
