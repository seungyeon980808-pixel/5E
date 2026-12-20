"use strict";
// 1.7.3(11-30): js/ai-model-fallback.js와 같은 표 — 설치판이 Codex에 요청을 보내는 길목(thread/start·turn/start·직접 그림·글 읽기)에서
// 그 컴퓨터의 Codex 모델 목록에 없는 모델을 같은 계열의 있는 모델로 바꾼다. 화면 쪽 여러 곳에 적힌 이름(gpt-6.1-sol 등)을 한곳에서 받는다.
const MODEL_FAMILIES = Object.freeze({
  sol: Object.freeze(["gpt-6.2-sol", "gpt-6.1-sol", "gpt-6-sol", "gpt-5.6-sol"]),
  luna: Object.freeze(["gpt-6-luna", "gpt-5.6-luna"]),
  terra: Object.freeze(["gpt-6.1-terra", "gpt-5.6-terra"]),
  astra: Object.freeze(["gpt-6.2-astra", "gpt-6-astra"]),
});
function modelFamily(model) {
  if (typeof model !== "string") return null;
  const m = /^gpt-[\d.]+-(sol|luna|terra|astra)$/.exec(model.trim());
  return m ? m[1] : null;
}
function familyFallback(model, available) {
  const ids = new Set((available || []).filter(id => typeof id === "string"));
  if (!model || ids.has(model)) return null;
  const pinned=/^gpt-(\d+)\.(\d+)-(sol|astra)$/.exec(model);
  if(pinned&&(+pinned[1]>6||+pinned[1]===6&&+pinned[2]>=2))return null;
  const family = modelFamily(model);
  if (!family) return null;
  const known = MODEL_FAMILIES[family].find(id => id !== model && ids.has(id));
  if (known) return known;
  const rank = id => (id.match(/^gpt-([\d.]+)-/)?.[1] || "0").split(".").map(Number);
  const newer = [...ids].filter(id => modelFamily(id) === family).sort((a, b) => { const x = rank(a), y = rank(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; } return 0; });
  return newer[0] || null;
}
/** model/list 응답 → 보이는 모델 ID 배열 */
function catalogIds(response) {
  const entries = Array.isArray(response) ? response : response?.data;
  return Array.isArray(entries) ? entries.filter(e => e && e.hidden !== true).map(e => e.model || e.id).filter(id => typeof id === "string" && id) : [];
}
/** 목록이 있으면 없는 모델을 같은 계열로 바꾼다. 목록을 모르면(아직 못 받음) 그대로. */
function modelForCatalog(model, ids) {
  if (!model || !Array.isArray(ids) || !ids.length || ids.includes(model)) return { model, from: null };
  const to = familyFallback(model, ids);
  return to ? { model: to, from: model } : { model, from: null };
}
module.exports = { MODEL_FAMILIES, modelFamily, familyFallback, catalogIds, modelForCatalog };
