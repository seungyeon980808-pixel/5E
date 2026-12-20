// 12-11: 하네스 대화 공급자 Claude — 내 맥의 Claude Code 다리(claude-agent.cjs)·Anthropic API 키 어댑터 검사. 가짜 claude·가짜 서버로만.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { createClaudeAgent, findClaude, claudeEnv, claudeArgs, resolveClaudeModel, resolveClaudeEffort, isExpectedClaudeModel } = require("./claude-agent.cjs");

const root = path.resolve(__dirname, "..");
const esm = rel => import(pathToFileURL(path.join(root, rel)).href);
const memStore = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// 가짜 claude: `auth status`는 FAKE_LOGGED_IN에 따라 JSON, `-p`는 stream-json 흉내.
// 차례마다 ① init(--mcp-config의 5E 도구 목록) ② 말 조각 ③ MCP로 도구 부르기 ④ 결과 말하고 result.
const FAKE_CLAUDE = String.raw`
const args = process.argv.slice(2);
if (args[0] === "auth") { process.stdout.write(JSON.stringify({ loggedIn: process.env.FAKE_LOGGED_IN === "1", authMethod: "claude.ai" })); process.exit(0); }
const val = name => args[args.indexOf(name) + 1];
const cfg = JSON.parse(val("--mcp-config")).mcpServers.fivee;
const send = m => process.stdout.write(JSON.stringify(m) + "\n");
const flags = ["--setting-sources=" + JSON.stringify(val("--setting-sources")), "tools=" + JSON.stringify(val("--tools")), "strict=" + args.includes("--strict-mcp-config"), "perm=" + val("--permission-mode"), "allow=" + val("--allowedTools"), "model=" + val("--model"), "effort=" + val("--effort"),
  "mds=" + process.env.CLAUDE_CODE_DISABLE_CLAUDE_MDS, "mem=" + process.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, "parent=" + (process.env.CLAUDECODE || "-"), "cwdEmpty=" + (require("fs").readdirSync(process.cwd()).length === 0)].join(" ");
let n = 0;
async function mcp(body) { const r = await fetch(cfg.url, { method: "POST", headers: { "content-type": "application/json", authorization: cfg.headers.Authorization }, body: JSON.stringify(body) }); return r.status === 202 ? null : r.json(); }
const delta = text => send({ type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } } });
require("readline").createInterface({ input: process.stdin }).on("line", async line => {
  const m = JSON.parse(line);
  if (m.type === "control_request") { send({ type: "control_response", response: { subtype: "success", request_id: m.request_id } }); send({ type: "result", subtype: "error_during_execution", is_error: true, result: "interrupted" }); return; }
  if (m.type !== "user") return;
  n += 1;
  const text = m.message.content[0].text;
  if (process.env.FAKE_MODE === "login") { send({ type: "assistant", message: { content: [{ type: "text", text: "Not logged in · Please run /login" }] }, error: "authentication_failed" }); send({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" }); return; }
  if (process.env.FAKE_MODE === "hang") { delta("기다려요"); return; }
  if (process.env.FAKE_MODE === "stall_once" && process.env.FAKE_STALL_FILE) {
    const fs = require("fs");
    if (!fs.existsSync(process.env.FAKE_STALL_FILE)) { fs.writeFileSync(process.env.FAKE_STALL_FILE, "1"); return; }
  }
  if (process.env.FAKE_MODE === "hang_once" && process.env.FAKE_STALL_FILE) {
    const fs = require("fs");
    if (!fs.existsSync(process.env.FAKE_STALL_FILE)) { fs.writeFileSync(process.env.FAKE_STALL_FILE, "1"); delta("기다려요"); return; }
  }
  if (process.env.FAKE_MODE === "leak") { send({ type: "stream_event", event: { type: "content_block_start", index: 0, content_block: { type: "tool_use", name: "Bash" } } }); return; }
  await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fake" } } });
  const list = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  const initModel = process.env.FAKE_INIT_MODEL || val("--model");
  if (n === 1) send({ type: "system", subtype: "init", session_id: "S1", tools: list.result.tools.map(t => "mcp__fivee__" + t.name), mcp_servers: [{ name: "fivee", status: "connected" }], plugins: [], model: initModel });
  send({ type: "stream_event", event: { type: "content_block_start", index: 0, content_block: { type: "thinking" } } });
  delta("찾아볼게요.");
  send({ type: "stream_event", event: { type: "content_block_start", index: 1, content_block: { type: "tool_use", name: "mcp__fivee__find_standard" } } });
  const out = await mcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "find_standard", arguments: { query: "운동" } } });
  send({ type: "assistant", message: { content: [{ type: "text", text: "찾아볼게요." }, { type: "tool_use", name: "mcp__fivee__find_standard", input: { query: "운동" } }] } });
  send({ type: "stream_event", event: { type: "content_block_start", index: 0, content_block: { type: "text" } } });
  delta("결과:" + out.result.content[0].text + " | 차례:" + n + " | 맥락:" + (text.includes("[5E가 넣은") ? "있음" : "없음") + " | " + flags);
  send({ type: "assistant", message: { content: [{ type: "text", text: "(이미 조각으로 보냄)" }] } });
  send({ type: "result", subtype: "success", is_error: false, result: "ok", num_turns: 2, total_cost_usd: 0.01, usage: { input_tokens: 10, output_tokens: 5 } });
});
`;
const TOOLS = [{ name: "find_standard", description: "성취기준 찾기", inputSchema: { type: "object", properties: { query: { type: "string" } } } }];

function fakeAgent({ mode = "", loggedIn = "1", dir, events, logs = [], onTool, extraEnv = {}, timeouts = {} }) {
  const script = path.join(dir, "fake-claude.cjs");
  fs.writeFileSync(script, FAKE_CLAUDE);
  let agent;
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, FAKE_MODE: mode, FAKE_LOGGED_IN: loggedIn, CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "x", ...extraEnv };
  agent = createClaudeAgent({
    cwd: path.join(dir, "work"), baseEnv: env, timeouts,
    claudePath: () => process.execPath,
    spawnProcess: (file, args, opts) => spawn(process.execPath, [script, ...args], opts),
    log: entry => logs.push(entry),
    emit: e => { events.push(e); if (e.kind === "tool") onTool?.(agent, e); },
  });
  return agent;
}
const waitDone = (events, n = 1) => new Promise(resolve => { const t = setInterval(() => { const d = events.filter(e => e.kind === "done"); if (d.length >= n) { clearInterval(t); resolve(d[n - 1]); } }, 10); });

test("findClaude: PATH가 비어도 ~/.local/bin을 찾는다, 없으면 null", () => {
  assert.equal(findClaude({ env: { PATH: "" }, home: "/Users/t", platform: "darwin", exists: p => p === "/Users/t/.local/bin/claude" }), "/Users/t/.local/bin/claude");
  assert.equal(findClaude({ env: { PATH: "/x" }, home: "/Users/t", platform: "darwin", exists: () => false }), null);
});

test("claudeEnv·claudeArgs: 부모 CLAUDE* 변수는 빼고 잠금 변수·잠금 인수를 넣는다(--bare 없음)", () => {
  const env = claudeEnv({ PATH: "/bin", CLAUDECODE: "1", CLAUDE_CODE_SIMPLE: "1", ANTHROPIC_API_KEY: "mine" });
  assert.equal(env.CLAUDECODE, undefined);
  assert.equal(env.CLAUDE_CODE_SIMPLE, undefined);
  assert.equal(env.ANTHROPIC_API_KEY, "mine", "사용자 자신의 CLI 설정은 그대로 둔다(5E가 넣지 않음)");
  assert.equal(env.CLAUDE_CODE_DISABLE_CLAUDE_MDS, "1");
  assert.equal(env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, "1");
  const args = claudeArgs({ model: "sonnet", systemPrompt: "규칙", mcpConfig: { mcpServers: {} } });
  assert.ok(!args.includes("--bare"));
  for (const flag of ["--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"]) assert.ok(args.includes(flag), flag);
  assert.equal(args[args.indexOf("--setting-sources") + 1], "");
  assert.equal(args[args.indexOf("--tools") + 1], "");
  assert.equal(args[args.indexOf("--permission-mode") + 1], "dontAsk");
  assert.match(args[args.indexOf("--disallowedTools") + 1], /Bash.*Edit.*Write.*Read/);
  assert.equal(args[args.indexOf("--model") + 1], "claude-sonnet-5-5");
  assert.equal(args[args.indexOf("--effort") + 1], "medium");
  const opusArgs = claudeArgs({ model: "opus", systemPrompt: "", mcpConfig: {} });
  assert.equal(opusArgs[opusArgs.indexOf("--model") + 1], "claude-opus-5-5", "opus 별칭 대신 명시적 Opus 5.5 모델 ID를 전달한다");
  assert.equal(opusArgs[opusArgs.indexOf("--effort") + 1], "medium", "기본 effort는 medium");
  const fallbackArgs = claudeArgs({ model: "gpt", effort: "high", systemPrompt: "", mcpConfig: {} });
  assert.equal(fallbackArgs[fallbackArgs.indexOf("--model") + 1], "claude-opus-5-5");
  assert.equal(fallbackArgs[fallbackArgs.indexOf("--effort") + 1], "high");
  assert.equal(resolveClaudeModel("opus"), "claude-opus-5-5");
  assert.equal(resolveClaudeModel("claude-opus-5-5"), "claude-opus-5-5");
  assert.equal(resolveClaudeEffort("unknown"), "medium");
  assert.equal(isExpectedClaudeModel("claude-opus-5-5", "claude-opus-5-5"), true);
  assert.equal(isExpectedClaudeModel("claude-opus-5-5", "claude-opus-5-5-20260701"), true);
  assert.equal(isExpectedClaudeModel("claude-opus-5-5", "claude-opus-4-6"), false);
  assert.equal(isExpectedClaudeModel("sonnet", "claude-sonnet-5-5"), true);
});

test("Claude Code 다리: 한 차례 · MCP 왕복 · 잠금 · 지연 로그 · 두 번째 차례는 같은 프로세스", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-test-"));
  const events = [], logs = [];
  const agent = fakeAgent({ dir, events, logs, onTool: (a, e) => setTimeout(() => a.call({ action: "tool-reply", conversation: e.conversation, callId: e.callId, ok: true, result: { code: "[9과03-01]" } }), 10) });
  try {
    const started = await agent.call({ action: "start", conversation: "exam:1", text: "성취기준 하나", instructions: "규칙", context: "시험지 1번", claudeModel: "haiku", tools: TOOLS });
    assert.equal(started.fresh, true);
    const done = await waitDone(events);
    assert.equal(done.status, "completed");
    assert.equal(done.turnId, started.turnId);
    assert.equal(done.toolCalls, 1);
    assert.equal(done.costUsd, 0.01);
    const text = events.filter(e => e.kind === "delta").map(e => e.text).join("");
    assert.match(text, /\[9과03-01\]/);
    assert.match(text, /맥락:있음/);
    assert.match(text, /--setting-sources="" tools="" strict=true perm=dontAsk allow=mcp__fivee model=haiku effort=medium mds=1 mem=1 parent=- cwdEmpty=true/);
    assert.ok(!text.includes("(이미 조각으로 보냄)"), "조각으로 받은 말은 다시 보내지 않는다");
    assert.ok(events.some(e => e.kind === "item" && e.itemType === "reasoning"));
    assert.ok(events.some(e => e.kind === "item" && e.itemType === "agentMessage"), "도구 뒤 새 말은 문단을 나눈다");
    assert.deepEqual(events.find(e => e.kind === "tool").arguments, { query: "운동" });
    const startedLog = logs.find(l => l.event === "claude-started");
    const initLog = logs.find(l => l.event === "claude-init");
    const deltaLog = logs.find(l => l.event === "claude-first-delta");
    const doneLog = logs.find(l => l.event === "claude-turn-done");
    assert.equal(startedLog?.effort, "medium");
    assert.equal(typeof startedLog?.spawnMs, "number");
    assert.equal(initLog?.modelMismatch, false);
    assert.equal(typeof initLog?.initMs, "number");
    assert.equal(typeof deltaLog?.firstDeltaMs, "number");
    assert.equal(typeof doneLog?.latency?.firstEventMs, "number");
    assert.equal(typeof doneLog?.latency?.firstThinkingMs, "number");
    assert.equal(typeof doneLog?.latency?.toolWaitMs, "number");
    assert.ok(doneLog.latency.toolWaitMs >= 5, "도구 대기 시간을 기록한다");
    const second = await agent.call({ action: "start", conversation: "exam:1", text: "하나 더", instructions: "규칙", claudeModel: "haiku", tools: TOOLS });
    assert.equal(second.fresh, false);
    assert.equal(second.threadId, started.threadId);
    await waitDone(events, 2);
    assert.match(events.filter(e => e.kind === "delta").map(e => e.text).join(""), /차례:2/);
  } finally { agent.stop(); }
});

test("Claude Code 다리: opus 별칭 → claude-opus-5-5 medium 전달 및 초기화 모델 불일치 검증", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-model-"));
  const events = [], logs = [];
  const agent = fakeAgent({
    dir, events, logs,
    extraEnv: { FAKE_INIT_MODEL: "claude-opus-4-6" },
    onTool: (a, e) => setTimeout(() => a.call({ action: "tool-reply", conversation: e.conversation, callId: e.callId, ok: true, result: { ok: true } }), 5),
  });
  try {
    await agent.call({ action: "start", conversation: "c-opus", text: "검증", claudeModel: "opus", tools: TOOLS });
    const done = await waitDone(events);
    assert.equal(done.status, "completed");
    const text = events.filter(e => e.kind === "delta").map(e => e.text).join("");
    assert.match(text, /model=claude-opus-5-5 effort=medium/);
    const initLog = logs.find(l => l.event === "claude-init");
    assert.equal(initLog?.requestedModel, "claude-opus-5-5");
    assert.equal(initLog?.model, "claude-opus-4-6");
    assert.equal(initLog?.modelMismatch, true);
    assert.ok(logs.some(l => l.event === "claude-model-mismatch" && l.requestedModel === "claude-opus-5-5" && l.actualModel === "claude-opus-4-6"));
    const warn = events.find(e => e.kind === "warning");
    assert.match(warn?.message || "", /claude-opus-5-5.*claude-opus-4-6/);
    assert.equal(logs.find(l => l.event === "claude-turn-done")?.modelMismatch, true);
  } finally { agent.stop(); }
});

test("Claude Code 다리: 초기 무응답은 새 프로세스로 자동 복구하고, 스트림 중 무응답은 초기화 후 다음 차례 복구", async () => {
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-stall1-"));
  const stallFile1 = path.join(dir1, "stalled");
  const events1 = [], logs1 = [];
  const agent1 = fakeAgent({
    dir: dir1, events: events1, logs: logs1, mode: "stall_once",
    extraEnv: { FAKE_STALL_FILE: stallFile1 },
    timeouts: { firstEventMs: 600, stallMs: 250, maxStallRetries: 1 },
    onTool: (a, e) => setTimeout(() => a.call({ action: "tool-reply", conversation: e.conversation, callId: e.callId, ok: true, result: { ok: true } }), 5),
  });
  try {
    const started = await agent1.call({ action: "start", conversation: "c-recover", text: "복구해줘", claudeModel: "opus", tools: TOOLS });
    const done = await waitDone(events1);
    assert.equal(done.status, "completed");
    assert.equal(done.turnId, started.turnId);
    assert.ok(logs1.some(l => l.event === "claude-stall-recover" && l.attempt === 1));
    assert.ok(events1.some(e => e.kind === "warning" && /다시 시작/.test(e.message)));
    assert.equal(logs1.find(l => l.event === "claude-turn-done")?.retries, 1);
  } finally { agent1.stop(); }

  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-stall2-"));
  const stallFile2 = path.join(dir2, "hung");
  const events2 = [], logs2 = [];
  const agent2 = fakeAgent({
    dir: dir2, events: events2, logs: logs2, mode: "hang_once",
    extraEnv: { FAKE_STALL_FILE: stallFile2 },
    timeouts: { firstEventMs: 600, stallMs: 500, maxStallRetries: 1 },
    onTool: (a, e) => setTimeout(() => a.call({ action: "tool-reply", conversation: e.conversation, callId: e.callId, ok: true, result: { ok: true } }), 5),
  });
  try {
    await agent2.call({ action: "start", conversation: "c-hang", text: "첫 시도", claudeModel: "opus", tools: TOOLS });
    const d1 = await waitDone(events2);
    assert.equal(d1.status, "timeout");
    assert.equal(d1.code, "CLAUDE_STALLED");
    assert.ok(logs2.some(l => l.event === "claude-stall-timeout"));
    const next = await agent2.call({ action: "start", conversation: "c-hang", text: "다시 시도", claudeModel: "opus", tools: TOOLS });
    assert.equal(next.fresh, true, "무응답으로 닫힌 뒤 다음 차례는 새 프로세스로 복구된다");
    const d2 = await waitDone(events2, 2);
    assert.equal(d2.status, "completed");
  } finally { agent2.stop(); }
});

test("Claude Code 다리: 도구 실행 대기 중에는 무응답으로 끊지 않는다", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-toolwait-"));
  const events = [], logs = [];
  const agent = fakeAgent({
    dir, events, logs,
    timeouts: { firstEventMs: 150, stallMs: 100, maxStallRetries: 0 },
    onTool: (a, e) => setTimeout(() => a.call({ action: "tool-reply", conversation: e.conversation, callId: e.callId, ok: true, result: { slow: true } }), 220),
  });
  try {
    await agent.call({ action: "start", conversation: "c-tool", text: "느린 도구", claudeModel: "opus", tools: TOOLS });
    const done = await waitDone(events);
    assert.equal(done.status, "completed");
    assert.ok(!logs.some(l => l.event === "claude-stall-timeout"));
    const doneLog = logs.find(l => l.event === "claude-turn-done");
    assert.ok(doneLog.latency.toolWaitMs >= 180);
  } finally { agent.stop(); }
});

test("Claude Code 다리: 로그인 안 됨 — 시작 전 확인(auth status)에서 CLAUDE_LOGIN", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-login-"));
  const agent = fakeAgent({ dir, events: [], loggedIn: "0" });
  await assert.rejects(agent.call({ action: "start", conversation: "c", text: "안녕", tools: TOOLS }), e => e.code === "CLAUDE_LOGIN" && /로그인/.test(e.message) && /설정 › 연결/.test(e.message));
  const st = await agent.call({ action: "status" });
  assert.equal(st.installed, true); assert.equal(st.loggedIn, false);
  agent.stop();
});

test("Claude Code 다리: 차례 중 로그인 오류도 CLAUDE_LOGIN으로 끝낸다", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-login2-"));
  const events = [];
  const agent = fakeAgent({ dir, events, mode: "login" });
  await agent.call({ action: "start", conversation: "c", text: "안녕", tools: TOOLS });
  const done = await waitDone(events);
  assert.equal(done.status, "failed"); assert.equal(done.code, "CLAUDE_LOGIN");
  assert.ok(!events.some(e => e.kind === "delta"), "로그인 안내 원문을 답으로 흘리지 않는다");
  agent.stop();
});

test("Claude Code 다리: claude가 없으면 CLAUDE_MISSING(설정 › 연결 안내)", async () => {
  const agent = createClaudeAgent({ emit: () => {}, claudePath: () => null, cwd: fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-none-")) });
  await assert.rejects(agent.call({ action: "start", conversation: "c", text: "안녕", tools: TOOLS }), e => e.code === "CLAUDE_MISSING" && /설치/.test(e.message));
  assert.deepEqual(await agent.call({ action: "status" }), { ok: true, installed: false, loggedIn: null, running: 0 });
  agent.stop();
});

test("Claude Code 다리: 멈추기(interrupt) · 5E 밖 도구는 leak로 멈춘다", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-int-"));
  const events = [];
  const agent = fakeAgent({ dir, events, mode: "hang" });
  await agent.call({ action: "start", conversation: "c", text: "안녕", tools: TOOLS });
  await new Promise(r => setTimeout(r, 200));
  await agent.call({ action: "interrupt", conversation: "c" });
  assert.equal((await waitDone(events)).status, "interrupted");
  agent.stop();
  const events2 = [];
  const agent2 = fakeAgent({ dir: fs.mkdtempSync(path.join(os.tmpdir(), "5e-claude-leak-")), events: events2, mode: "leak" });
  await agent2.call({ action: "start", conversation: "c", text: "안녕", tools: TOOLS });
  const done = await waitDone(events2);
  assert.equal(done.status, "interrupted");
  assert.equal(events2.find(e => e.kind === "leak")?.itemType, "Bash");
  agent2.stop();
});

function fakeFetch(responses, seen) {
  return async (url, init) => {
    seen.push({ url, init, body: JSON.parse(init.body) });
    const r = responses.shift();
    return { ok: r.status === 200, status: r.status, json: async () => r.body };
  };
}

test("Claude API 어댑터: 공식 헤더 · 도구 왕복 · 생각 블록 보존 · 그림은 image 블록", async () => {
  const { createClaudeHarnessAgent, setClaudeApiKey, setClaudeModel } = await esm("js/claude-harness-agent.js");
  const storage = memStore(); setClaudeApiKey("sk-ant-test-0123456789", storage); setClaudeModel("sonnet", storage);
  const seen = [];
  const thinking = { type: "thinking", thinking: "", signature: "sig-1" };
  const fetchImpl = fakeFetch([
    { status: 200, body: { stop_reason: "tool_use", usage: { input_tokens: 100, output_tokens: 20 }, content: [thinking, { type: "text", text: "찾아볼게요." }, { type: "tool_use", id: "toolu_1", name: "find_standard", input: { query: "운동" } }] } },
    { status: 200, body: { stop_reason: "end_turn", usage: { input_tokens: 150, output_tokens: 10, cache_read_input_tokens: 90 }, content: [{ type: "text", text: "[9과03-01]입니다." }] } },
  ], seen);
  const agent = createClaudeHarnessAgent({ fetchImpl, storage, delays: [] });
  const events = [];
  agent.onEvent(e => { events.push(e); if (e.kind === "tool") setTimeout(() => agent.call({ action: "tool-reply", conversation: e.conversation, callId: e.callId, ok: true, result: { code: "[9과03-01]", __images: ["data:image/png;base64,AAAA"] } }), 5); });
  const started = await agent.call({ action: "start", conversation: "c1", text: "성취기준 하나", instructions: "규칙", context: "상태", tools: TOOLS });
  const done = await waitDone(events);
  assert.equal(done.status, "completed"); assert.equal(done.toolCalls, 1);
  assert.equal(done.usage.input_tokens, 250); assert.equal(done.usage.cache_read_input_tokens, 90);
  assert.equal(seen[0].url, "https://api.anthropic.com/v1/messages");
  const h = seen[0].init.headers;
  assert.equal(h["x-api-key"], "sk-ant-test-0123456789"); assert.equal(h["anthropic-version"], "2023-06-01");
  assert.equal(seen[0].body.model, "claude-sonnet-5-5");
  assert.equal(seen[0].body.system[0].text, "규칙");
  assert.deepEqual(seen[0].body.tools[0], { name: "find_standard", description: "성취기준 찾기", input_schema: TOOLS[0].inputSchema });
  assert.ok(!("temperature" in seen[0].body), "새 모델은 temperature를 받지 않는다");
  assert.match(seen[0].body.messages[0].content[0].text, /\[5E가 넣은 지금 상태[\s\S]*\[선생님\]\n성취기준 하나/);
  const second = seen[1].body.messages;
  assert.deepEqual(second[1].content[0], thinking, "생각 블록을 바꾸지 않고 돌려보낸다");
  const result = second[2].content[0];
  assert.equal(result.type, "tool_result"); assert.equal(result.tool_use_id, "toolu_1");
  assert.deepEqual(result.content[1], { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } });
  assert.ok(!result.content[0].text.includes("__images"));
  assert.equal(events.filter(e => e.kind === "delta").map(e => e.text).join(""), "찾아볼게요.[9과03-01]입니다.");
  assert.equal(started.fresh, true);
});

test("Claude API 어댑터: 키 오류는 CLAUDE_API_AUTH, 거절은 CLAUDE_REFUSAL, 모델 ID는 최신", async () => {
  const { createClaudeHarnessAgent, setClaudeApiKey, setClaudeModel, claudeApiModelId, getClaudeMode, setClaudeMode } = await esm("js/claude-harness-agent.js");
  assert.equal(claudeApiModelId("opus"), "claude-opus-5-5"); assert.equal(claudeApiModelId("haiku"), "claude-haiku-5-5"); assert.equal(claudeApiModelId("x"), "claude-opus-5-5");
  const storage = memStore(); setClaudeApiKey("sk-ant-bad-0123456789", storage); setClaudeModel("haiku", storage);
  assert.equal(getClaudeMode(storage, { desktop: false }), "api", "웹판 기본은 API 키");
  assert.equal(getClaudeMode(storage, { desktop: true }), "code", "설치판 기본은 내 맥의 Claude Code");
  setClaudeMode("code", storage); assert.equal(getClaudeMode(storage, { desktop: false }), "api", "웹판은 Claude Code 방식을 못 쓴다");
  const seen = [];
  const agent = createClaudeHarnessAgent({ storage, delays: [], fetchImpl: fakeFetch([{ status: 401, body: { error: { message: "invalid x-api-key" } } }, { status: 200, body: { stop_reason: "refusal", content: [] } }], seen) });
  const events = []; agent.onEvent(e => events.push(e));
  await agent.call({ action: "start", conversation: "c", text: "안녕", tools: TOOLS });
  const d1 = await waitDone(events);
  assert.equal(d1.code, "CLAUDE_API_AUTH");
  assert.equal(seen[0].body.model, "claude-haiku-5-5");
  assert.ok(!seen[0].body.fallbacks, "Haiku에는 서버 대체 모델 설정을 붙이지 않는다");
  await agent.call({ action: "start", conversation: "c", text: "다시", tools: TOOLS });
  const d2 = await waitDone(events, 2);
  assert.equal(d2.code, "CLAUDE_REFUSAL");
});

test("구형 Claude 링크는 호환되는 최신 설치본으로 대체하고 최신 링크는 유지한다", () => {
  const opts = {platform:"darwin",home:"/tmp/mock",env:{PATH:"/bin"},
    exists:p=>p==="/bin/claude" || p.endsWith("/claude.app/Contents/MacOS/claude"),
    readDir:p=>p.endsWith("claude-code")?["2.1.90","2.1.280","2.1.335"]:["mock"]};
  assert.match(findClaude({...opts,realpath:()=>"2.1.90"}),/2\.1\.335\/mock\//);
  assert.equal(findClaude({...opts,realpath:()=>"2.1.300"}),"/bin/claude");
});
