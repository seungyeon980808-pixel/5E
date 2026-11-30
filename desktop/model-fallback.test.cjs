"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const cjs = require("./model-fallback.cjs");

test("모델 계열 대체: 없는 모델만, 같은 계열 안에서만, 새 판 먼저", () => {
  const winPc = ["gpt-6-astra", "gpt-6-luna", "gpt-5.6-sol"];
  assert.equal(cjs.familyFallback("gpt-6.1-sol", winPc), "gpt-5.6-sol");
  assert.equal(cjs.familyFallback("gpt-6.1-sol", ["gpt-6.2-sol", "gpt-6-sol"]), "gpt-6.2-sol");
  assert.equal(cjs.familyFallback("gpt-6.1-sol", ["gpt-6.1-sol", "gpt-6.2-sol"]), null, "있으면 그대로");
  assert.equal(cjs.familyFallback("gpt-6-luna", ["gpt-6-astra"]), null, "계열 밖으로는 바꾸지 않음");
  assert.equal(cjs.familyFallback("gpt-6.1-sol", ["gpt-6.3-sol", "gpt-6-astra"]), "gpt-6.3-sol", "표에 없는 새 판도 같은 계열이면");
  assert.equal(cjs.familyFallback("anthropic/claude", ["gpt-6.1-sol"]), null);
  assert.deepEqual(cjs.modelForCatalog("gpt-6.1-sol", cjs.catalogIds({ data: [{ model: "gpt-6.2-sol" }, { model: "gpt-6.1-sol", hidden: true }] })), { model: "gpt-6.2-sol", from: "gpt-6.1-sol" });
  assert.deepEqual(cjs.modelForCatalog("gpt-6.1-sol", []), { model: "gpt-6.1-sol", from: null }, "목록을 모르면 그대로");
});

test("화면(js)과 설치판(desktop)의 계열 표가 같다", async () => {
  const esm = await import(pathToFileURL(path.join(__dirname, "../js/ai-model-fallback.js")));
  assert.deepEqual(JSON.parse(JSON.stringify(esm.MODEL_FAMILIES)), JSON.parse(JSON.stringify(cjs.MODEL_FAMILIES)));
  for (const [m, ids] of [["gpt-6.1-sol", ["gpt-5.6-sol"]], ["gpt-6-luna", ["gpt-5.6-luna", "gpt-6-astra"]], ["gpt-6.1-sol", ["gpt-6.9-sol", "gpt-6.2-sol"]]])
    assert.equal(esm.familyFallback(m, ids), cjs.familyFallback(m, ids));
});
