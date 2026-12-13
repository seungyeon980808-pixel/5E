// 12-11: 하네스 대화 공급자 Antigravity(agy acp 다리)·DeepSeek(공식 API 어댑터) 검사 — 가짜 agy·가짜 서버로만.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { createAntigravityAgent, findAgy, toolResultContent } = require("./antigravity-agent.cjs");

const root = path.resolve(__dirname, "..");
const esm = rel => import(pathToFileURL(path.join(root, rel)).href);
const memStore = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// 가짜 agy: ACP stdio 서버 흉내. 차례마다 ① 말 한 조각 ② 5E MCP 도구 권한 묻기 ③ 셸 권한 묻기 ④ MCP로 도구 부르기 ⑤ 결과를 말하고 끝.
const FAKE_AGY = String.raw`
const rl = require("readline").createInterface({ input: process.stdin });
let selected = "default"; let id = 1000; const waits = new Map(); let mcp = null;
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
const ask = (method, params) => new Promise(r => { const i = ++id; waits.set(i, r); send({ id: i, method, params }); });
const say = (sessionId, text) => send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } } } });
async function mcpPost(body) {
  const h = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  for (const x of mcp.headers) h[x.name.toLowerCase()] = x.value;
  const r = await fetch(mcp.url, { method: "POST", headers: h, body: JSON.stringify(body) });
  return r.status === 202 ? null : r.json();
}
rl.on("line", async line => {
  const m = JSON.parse(line);
  if (m.id != null && !m.method) { waits.get(m.id)?.(m); waits.delete(m.id); return; }
  if (m.method === "initialize") return send({ id: m.id, result: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: true } } } });
  if (m.method === "session/new") { mcp = m.params.mcpServers[0]; process.stderr.write("cwd=" + m.params.cwd + "\n"); return send({ id: m.id, result: { sessionId: "S1", models:{currentModelId:"default",availableModels:[{modelId:"default"},{modelId:"gemini-4-neon-high"}]} } }); }
  if (m.method === "session/set_model") { selected = m.params.modelId; return send({id:m.id,result:{}}); }
  if (m.method === "session/cancel") return;
  if (m.method === "session/prompt") {
    const sid = m.params.sessionId, prompt = m.params.prompt[0].text;
    if(prompt.includes("성취기준 하나") && selected!=="gemini-4-neon-high") throw Error("지정된 모델이 아님");
    say(sid, "찾아볼게요.");
    const p1 = await ask("session/request_permission", { sessionId: sid, toolCall: { toolCallId: "t1", title: "MCP Tool find_standard", kind: "execute" }, options: [{ optionId: "a1", name: "Allow", kind: "allow_once" }, { optionId: "r1", name: "Reject", kind: "reject_once" }] });
    const p2 = await ask("session/request_permission", { sessionId: sid, toolCall: { toolCallId: "t2", title: "Run command: ls", kind: "execute" }, options: [{ optionId: "a2", name: "Allow", kind: "allow_once" }, { optionId: "r2", name: "Reject", kind: "reject_once" }] });
    await mcpPost({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fake" } } });
    await mcpPost({ jsonrpc: "2.0", method: "notifications/initialized" });
    const list = await mcpPost({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const out = await mcpPost({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "find_standard", arguments: { query: "운동" } } });
    say(sid, " 결과:" + out.result.content[0].text + " | 권한:" + p1.result.outcome.optionId + "," + p2.result.outcome.optionId + " | 도구:" + list.result.tools.map(t => t.name).join(",") + " | 규칙:" + (prompt.includes("[5E 규칙") ? "있음" : "없음"));
    return send({ id: m.id, result: { stopReason: "end_turn" } });
  }
  send({ id: m.id, error: { code: -32601, message: "no" } });
});
`;

test("findAgy: PATH가 비어도 ~/.local/bin을 찾는다, 없으면 null", () => {
  const home = "/Users/t";
  assert.equal(findAgy({ env: { PATH: "" }, home, platform: "darwin", exists: p => p === "/Users/t/.local/bin/agy" }), "/Users/t/.local/bin/agy");
  assert.equal(findAgy({ env: { PATH: "/x" }, home, platform: "darwin", exists: () => false }), null);
});

test("toolResultContent: 그림은 MCP image로, 실패는 isError", () => {
  const out = toolResultContent({ ok: false, result: { error: "안 됨", __images: ["data:image/png;base64,AAAA"] } });
  assert.equal(out.isError, true);
  assert.deepEqual(out.content[1], { type: "image", mimeType: "image/png", data: "AAAA" });
  assert.ok(!out.content[0].text.includes("__images"));
});

test("Antigravity 다리: ACP 한 차례 · 5E 도구만 허락 · MCP 왕복 · 끝남", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-agy-test-"));
  const script = path.join(dir, "fake-agy.cjs");
  fs.writeFileSync(script, FAKE_AGY);
  const events = [];
  let agent;
  const finished = new Promise(resolve => {
    agent = createAntigravityAgent({
      cwd: path.join(dir, "work"),
      agyPath: () => process.execPath,
      spawnProcess: (file, args, opts) => spawn(process.execPath, [script, ...args], opts),
      emit: e => {
        events.push(e);
        if (e.kind === "tool") setTimeout(() => agent.call({ action: "tool-reply", conversation: e.conversation, callId: e.callId, ok: true, result: { code: "[9과03-01]" } }), 10);
        if (e.kind === "done") resolve(e);
      },
    });
  });
  try {
    const started = await agent.call({ action: "start", conversation: "exam:1", text: "성취기준 하나", antigravityModel:"gemini-4-neon-high", instructions: "규칙", tools: [{ name: "find_standard", description: "성취기준 찾기", inputSchema: { type: "object", properties: { query: { type: "string" } } } }] });
    assert.equal(started.fresh, true);
    assert.equal(started.threadId, "S1");
    const done = await finished;
    assert.equal(done.status, "completed");
    assert.equal(done.turnId, started.turnId);
    const text = events.filter(e => e.kind === "delta").map(e => e.text).join("");
    assert.match(text, /\[9과03-01\]/);
    assert.match(text, /권한:a1,r2/, "5E MCP 도구는 허락, 셸 명령은 거절");
    assert.match(text, /도구:find_standard/);
    assert.match(text, /규칙:있음/);
    const tool = events.find(e => e.kind === "tool");
    assert.deepEqual(tool.arguments, { query: "운동" });
    assert.equal(tool.turnId, started.turnId);
  } finally { agent.stop(); }
});

test("Antigravity 다리: agy가 없으면 ANTIGRAVITY_MISSING(설치 안내)", async () => {
  const agent = createAntigravityAgent({ emit: () => {}, agyPath: () => null, cwd: fs.mkdtempSync(path.join(os.tmpdir(), "5e-agy-none-")) });
  await assert.rejects(agent.call({ action: "start", conversation: "c", text: "안녕", tools: [{ name: "a_b", description: "d", inputSchema: { type: "object" } }] }), e => e.code === "ANTIGRAVITY_MISSING" && /설치/.test(e.message));
  assert.deepEqual(await agent.call({ action: "status" }), { ok: true, installed: false, running: false });
  agent.stop();
});

function fakeFetch(responses, seen) {
  return async (url, init) => {
    seen.push({ url, init, body: JSON.parse(init.body) });
    const r = responses.shift();
    return { ok: r.status === 200, status: r.status, json: async () => r.body };
  };
}

test("DeepSeek 어댑터: 도구 호출 왕복 · reasoning_content 보존 · 그림 빼기", async () => {
  const { createDeepSeekHarnessAgent, setDeepSeekApiKey } = await esm("js/deepseek-harness-agent.js");
  const storage = memStore(); setDeepSeekApiKey("sk-test-0123456789", storage);
  const seen = [];
  const fetchImpl = fakeFetch([
    { status: 200, body: { choices: [{ message: { role: "assistant", content: "", reasoning_content: "생각", tool_calls: [{ id: "call_1", type: "function", function: { name: "find_standard", arguments: "{\"query\":\"운동\"}" } }] } }] } },
    { status: 200, body: { choices: [{ message: { role: "assistant", content: "[9과03-01]입니다." } }] } },
  ], seen);
  const agent = createDeepSeekHarnessAgent({ fetchImpl, storage, delays: [] });
  const events = [];
  const done = new Promise(resolve => agent.onEvent(e => {
    events.push(e);
    if (e.kind === "tool") void agent.call({ action: "tool-reply", conversation: e.conversation, callId: e.callId, ok: true, result: { code: "[9과03-01]", __images: ["data:image/png;base64,AA"] } });
    if (e.kind === "done") resolve(e);
  }));
  const started = await agent.call({ action: "start", conversation: "c1", text: "하나만", instructions: "규칙", context: "상태", tools: [{ name: "find_standard", description: "찾기", inputSchema: { type: "object", properties: { query: { type: "string" } } } }] });
  const end = await done;
  assert.equal(end.status, "completed");
  assert.equal(end.turnId, started.turnId);
  assert.equal(seen[0].url, "https://api.deepseek.com/chat/completions");
  assert.equal(seen[0].init.headers.Authorization, "Bearer sk-test-0123456789");
  assert.equal(seen[0].body.model, "deepseek-flash");
  assert.equal(seen[0].body.tools[0].function.name, "find_standard");
  assert.equal(seen[0].body.messages[0].role, "system");
  const second = seen[1].body.messages;
  const asst = second.find(m => m.role === "assistant");
  assert.equal(asst.reasoning_content, "생각", "생각 모드의 reasoning_content를 되돌려 보낸다");
  const toolMsg = second.find(m => m.role === "tool");
  assert.equal(toolMsg.tool_call_id, "call_1");
  assert.match(toolMsg.content, /9과03-01/);
  assert.match(toolMsg.content, /그림 1장/);
  assert.ok(!toolMsg.content.includes("base64"));
  assert.deepEqual(events.find(e => e.kind === "tool").arguments, { query: "운동" });
  assert.equal(events.filter(e => e.kind === "delta").map(e => e.text).join(""), "[9과03-01]입니다.");
});

test("DeepSeek 어댑터: 키가 틀리면 DEEPSEEK_AUTH로 끝남", async () => {
  const { createDeepSeekHarnessAgent, setDeepSeekApiKey } = await esm("js/deepseek-harness-agent.js");
  const storage = memStore(); setDeepSeekApiKey("sk-bad-0123456789", storage);
  const agent = createDeepSeekHarnessAgent({ fetchImpl: fakeFetch([{ status: 401, body: { error: { message: "Authentication Fails" } } }], []), storage, delays: [] });
  const done = new Promise(resolve => agent.onEvent(e => { if (e.kind === "done") resolve(e); }));
  await agent.call({ action: "start", conversation: "c2", text: "안녕", tools: [] });
  const end = await done;
  assert.equal(end.status, "failed");
  assert.equal(end.code, "DEEPSEEK_AUTH");
});

test("공급자: Antigravity·DeepSeek는 대화만 — 그림은 자동과 같은 길", async () => {
  const g = await esm("js/gemini-provider.js");
  const s = memStore();
  g.setGeminiApiKey("AIzaSy-test-key-0123", s);
  for (const p of ["antigravity", "deepseek"]) {
    g.setAiProvider(p, s);
    assert.equal(g.getAiProvider(s), p);
    assert.equal(g.useGeminiText(s), false);
    assert.equal(g.useGeminiImage(s), true);
  }
  g.setAiProvider("nope", s);
  assert.equal(g.getAiProvider(s), "auto");
  assert.equal(g.useGeminiText(s), true);
});

test("Antigravity 설치와 로그인을 구분하고 로그인 직후 다시 확인한다", async () => {
  const calls = [], codes = [1, 0, 0, 2];
  const agent = createAntigravityAgent({
    emit() {}, agyPath: () => "agy",
    spawnProcess(file, args, options) {
      calls.push([file, ...args, options.stdio]);
      const proc = new (require("node:events").EventEmitter)();
      queueMicrotask(() => proc.emit("close", codes.shift()));
      return proc;
    },
  });
  try {
    assert.equal((await agent.call({ action: "status" })).loggedIn, false);
    assert.equal((await agent.call({ action: "login" })).loggedIn, true);
    assert.equal((await agent.call({ action: "status" })).loggedIn, null);
    const check = ["agy", "login", "--status", "ignore"];
    assert.deepEqual(calls, [check, ["agy", "login", "ignore"], check, check]);
  } finally { agent.stop(); }
});
