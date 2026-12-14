// 출제 하네스 엔진(harness-agent.cjs) 복구 검사: 연결 실패·중단·시간 초과·늦게 온 이벤트·재시도 경합에서
// 유료 요청이 겹치거나 지난 차례의 이벤트가 새 차례를 끝내지 않는지 본다. 가짜 앱 서버를 쓴다.
const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { PassThrough, Writable } = require("node:stream");
const { createHarnessAgent } = require("./harness-agent.cjs");

const TOOL = { name: "read_note", description: "시험용 메모 읽기", inputSchema: { type: "object", properties: {} } };
const tick = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, ms = 2000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = check(); if (v) return v; await tick(); } throw new Error("조건이 채워지지 않았습니다"); };

function fakeChild() {
  const child = new EventEmitter();
  child.sent = [];
  let buffer = "";
  child.stdin = new Writable({
    write(chunk, _enc, done) {
      buffer += chunk.toString();
      let at;
      while ((at = buffer.indexOf("\n")) >= 0) { const line = buffer.slice(0, at); buffer = buffer.slice(at + 1); child.sent.push(JSON.parse(line)); }
      done();
    },
  });
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = 1;
  child.killed = false;
  child.kill = () => { child.killed = true; setImmediate(() => child.emit("exit", null, "SIGTERM")); return true; };
  child.push = message => child.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  child.all = method => child.sent.filter(m => m.method === method);
  child.waitFor = (method, count = 1) => until(() => child.all(method).length >= count && child.all(method)[count - 1]);
  return child;
}

// 서버는 initialize·thread/start·thread/resume만 자동으로 답한다. turn/start 등은 시험이 직접 답한다.
function setup({ autoInit = true, limits = {} } = {}) {
  const events = [], children = [];
  const agent = createHarnessAgent({
    invocation: async args => ({ file: "fake-codex", args }),
    emit: event => events.push(event),
    cwd: path.join(os.tmpdir(), "5e-harness-agent-recovery-test"),
    limits,
    spawnProcess: () => {
      const child = fakeChild();
      children.push(child);
      const n = children.length;
      const origWrite = child.stdin.write.bind(child.stdin);
      child.stdin.write = (chunk, ...rest) => {
        const r = origWrite(chunk, ...rest);
        for (const line of String(chunk).split("\n").filter(Boolean)) {
          const m = JSON.parse(line);
          if (autoInit && m.method === "initialize") setImmediate(() => child.push({ id: m.id, result: {} }));
          if (m.method === "thread/start") setImmediate(() => child.push({ id: m.id, result: { thread: { id: "thr-" + n } } }));
          if (m.method === "thread/resume") setImmediate(() => child.push({ id: m.id, result: { thread: { id: m.params.threadId } } }));
        }
        return r;
      };
      return child;
    },
  });
  const start = (extra = {}) => agent.call({ action: "start", conversation: "c1", text: "메모를 읽어 줘", instructions: "도구로만 일하세요.", tools: [TOOL], toolsVersion: "v1", ...extra });
  const replyTurn = (child, id, turnId) => child.push({ id, result: { turn: { id: turnId } } });
  return { agent, events, children, start, replyTurn };
}
const doneEvents = h => h.events.filter(e => e.kind === "done");

test("같은 대화에 시작 요청이 겹쳐도 turn/start(유료 요청)는 한 번만 보낸다", async t => {
  const h = setup(); t.after(() => h.agent.stop());
  const first = h.start();
  const second = h.start();
  const rejected = await second.then(() => null, e => e);
  assert.equal(rejected?.code, "HARNESS_TURN_ACTIVE");
  const child = h.children[0];
  const turn = await child.waitFor("turn/start");
  h.replyTurn(child, turn.id, "turn-1");
  assert.equal((await first).turnId, "turn-1");
  assert.equal(child.all("turn/start").length, 1);
  assert.equal(child.all("thread/start").length, 1);
});

test("turn/start 답을 기다리는 중 중단하면, 늦게 온 답의 차례를 서버에서도 중단한다", async t => {
  const h = setup(); t.after(() => h.agent.stop());
  const first = h.start();
  const child = await until(() => h.children[0]);
  const turn = await child.waitFor("turn/start");
  assert.deepEqual(await h.agent.call({ action: "interrupt", conversation: "c1" }), { ok: true });
  h.replyTurn(child, turn.id, "turn-1");
  const rejected = await first.then(() => null, e => e);
  assert.equal(rejected?.code, "HARNESS_INTERRUPTED");
  const interrupt = await child.waitFor("turn/interrupt");
  assert.deepEqual(interrupt.params, { threadId: "thr-1", turnId: "turn-1" });
  assert.deepEqual(await h.agent.call({ action: "status" }), { ok: true, running: true, active: [] });
});

test("지난 차례의 늦은 완료·도구 부름이 turnId를 아직 모르는 새 차례를 끝내거나 오염시키지 않는다", async t => {
  const h = setup(); t.after(() => h.agent.stop());
  const first = h.start();
  const child = await until(() => h.children[0]);
  h.replyTurn(child, (await child.waitFor("turn/start")).id, "turn-1");
  await first;
  child.push({ method: "turn/completed", params: { threadId: "thr-1", turn: { id: "turn-1", status: "completed" } } });
  await until(() => doneEvents(h).length === 1);
  const second = h.start();
  const turn2 = await child.waitFor("turn/start", 2);
  // 새 차례의 turnId가 오기 전에 지난 차례의 이벤트가 늦게 도착한다.
  child.push({ method: "turn/completed", params: { threadId: "thr-1", turn: { id: "turn-1", status: "completed" } } });
  child.push({ id: 90, method: "item/tool/call", params: { threadId: "thr-1", turnId: "turn-1", callId: "late", tool: "read_note", arguments: {} } });
  await tick(30);
  assert.equal(doneEvents(h).length, 1, "지난 차례 완료가 새 차례를 끝냈다");
  assert.equal(h.events.filter(e => e.kind === "tool").length, 0, "지난 차례 도구 부름이 새 차례로 넘어갔다");
  const refused = await until(() => child.sent.find(m => m.id === 90 && !m.method));
  assert.equal(refused.result.success, false);
  h.replyTurn(child, turn2.id, "turn-2");
  assert.equal((await second).turnId, "turn-2");
  assert.deepEqual(await h.agent.call({ action: "status" }), { ok: true, running: true, active: ["c1"] });
});

test("turn/start 시간 초과 뒤에는 늦은 답을 중단하고 그때까지 재시도를 막는다(중복 유료요청 없음)", async t => {
  const h = setup({ limits: { turnStartMs: 40 } }); t.after(() => h.agent.stop());
  const first = h.start();
  const child = await until(() => h.children[0]);
  const turn = await child.waitFor("turn/start");
  const rejected = await first.then(() => null, e => e);
  assert.equal(rejected?.code, "HARNESS_RPC_TIMEOUT");
  const retry = await h.start().then(() => null, e => e);
  assert.equal(retry?.code, "HARNESS_TURN_PENDING");
  assert.equal(child.all("turn/start").length, 1);
  h.replyTurn(child, turn.id, "turn-1");
  const interrupt = await child.waitFor("turn/interrupt");
  assert.deepEqual(interrupt.params, { threadId: "thr-1", turnId: "turn-1" });
  const again = h.start();
  const turn2 = await child.waitFor("turn/start", 2);
  h.replyTurn(child, turn2.id, "turn-2");
  assert.equal((await again).turnId, "turn-2");
});

test("서버가 도중에 죽으면 한 번만 실패로 알리고, 다시 보내면 같은 스레드를 이어 받는다", async t => {
  const h = setup(); t.after(() => h.agent.stop());
  const first = h.start();
  const child = await until(() => h.children[0]);
  h.replyTurn(child, (await child.waitFor("turn/start")).id, "turn-1");
  await first;
  child.emit("exit", 1, null);
  const done = await until(() => doneEvents(h)[0]);
  assert.equal(done.status, "failed");
  assert.equal(done.code, "HARNESS_SERVER_STOPPED");
  child.emit("exit", 1, null);
  assert.equal(doneEvents(h).length, 1);
  const second = h.start();
  const child2 = await until(() => h.children[1]);
  const resume = await child2.waitFor("thread/resume");
  assert.equal(resume.params.threadId, "thr-1");
  h.replyTurn(child2, (await child2.waitFor("turn/start")).id, "turn-2");
  assert.equal((await second).fresh, false);
});

test("이어 받는 중 서버가 죽으면 새 스레드로 갈아타지 않고(다시 유료 맥락 시작 방지) 실패로 알린다", async t => {
  const h = setup(); t.after(() => h.agent.stop());
  const first = h.start();
  const child = await until(() => h.children[0]);
  h.replyTurn(child, (await child.waitFor("turn/start")).id, "turn-1");
  await first;
  child.push({ method: "turn/completed", params: { threadId: "thr-1", turn: { id: "turn-1", status: "completed" } } });
  await until(() => doneEvents(h).length === 1);
  child.emit("exit", 1, null);
  const second = h.start();
  const child2 = await until(() => h.children[1]);
  await child2.waitFor("thread/resume");
  child2.emit("exit", 1, null);
  const rejected = await second.then(() => null, e => e);
  assert.equal(rejected?.code, "HARNESS_SERVER_STOPPED");
  assert.equal(child2.all("thread/start").length, 0);
});

test("시작 중 서버가 안 뜨면(initialize 시간 초과) 서버를 끄고, 다음 시도는 새로 띄운다", async t => {
  const h = setup({ autoInit: false, limits: { rpcMs: 40 } }); t.after(() => h.agent.stop());
  const rejected = await h.start().then(() => null, e => e);
  assert.equal(rejected?.code, "HARNESS_RPC_TIMEOUT");
  assert.equal(h.children[0].killed, true);
  assert.deepEqual(await h.agent.call({ action: "status" }), { ok: true, running: false, active: [] });
  const retry = h.start().then(() => null, e => e);
  await until(() => h.children[1]);
  assert.equal(h.children.length, 2);
  await retry;
});

test("차례가 끝나면 열려 있던 도구 부름에도 서버에 답해 서버가 매달리지 않게 한다", async t => {
  const h = setup({ limits: { turnMs: 60 } }); t.after(() => h.agent.stop());
  const first = h.start();
  const child = await until(() => h.children[0]);
  h.replyTurn(child, (await child.waitFor("turn/start")).id, "turn-1");
  await first;
  child.push({ id: 55, method: "item/tool/call", params: { threadId: "thr-1", turnId: "turn-1", callId: "open", tool: "read_note", arguments: {} } });
  await until(() => h.events.find(e => e.kind === "tool"));
  const done = await until(() => doneEvents(h)[0]);
  assert.equal(done.status, "timeout");
  const answer = await until(() => child.sent.find(m => m.id === 55 && !m.method));
  assert.equal(answer.result.success, false);
  assert.deepEqual(await h.agent.call({ action: "tool-reply", conversation: "c1", callId: "open", result: {} }), { ok: false, code: "HARNESS_NO_SUCH_CALL" });
});

test("시작 준비 중(서버 띄우는 동안)에 중단하면 서버에 유료 요청을 보내지 않는다", async t => {
  const h = setup({ autoInit: false }); t.after(() => h.agent.stop());
  const first = h.start();
  const child = await until(() => h.children[0]);
  const init = await child.waitFor("initialize");
  await h.agent.call({ action: "interrupt", conversation: "c1" });
  child.push({ id: init.id, result: {} });
  const rejected = await first.then(() => null, e => e);
  assert.equal(rejected?.code, "HARNESS_INTERRUPTED");
  await tick(30);
  assert.equal(child.all("turn/start").length, 0);
  assert.equal(child.all("thread/start").length, 0);
});

test("한 대화의 응답 확인 기한이 지나도 다른 대화가 실행 중이면 공유 서버를 유지한다", async t => {
  const h = setup({limits:{turnStartMs:80, unconfirmedMs:60}});
  t.after(() => h.agent.stop());
  await assert.rejects(h.start(), {code:"HARNESS_RPC_TIMEOUT"});
  const child = h.children[0];
  const other = h.start({conversation:'c2'});
  h.replyTurn(child,(await child.waitFor('turn/start',2)).id,'other');
  await other;
  await tick(100);
  assert.equal(child.killed,false);
  assert.deepEqual((await h.agent.call({action:'status'})).active,['c2']);
  await assert.rejects(h.agent.call({action:'forget',conversation:'c1'}),{code:'HARNESS_TURN_PENDING'});
});

test("두 대화 모두 초기 연결 확인이 끝날 때까지 기다린다", async t => {
  const h = setup({autoInit:false});
  t.after(() => h.agent.stop());
  const first = h.start();
  const child = await until(() => h.children[0]);
  const init = await child.waitFor('initialize');
  const other = h.start({conversation:'c2'});
  await tick(15);
  const premature = child.all('thread/start').length;
  child.push({id:init.id,result:{}});
  await child.waitFor('turn/start',2);
  child.all('turn/start').forEach((m,i)=>h.replyTurn(child,m.id,'t'+i));
  await Promise.all([first,other]);
  assert.equal(premature,0);
});
