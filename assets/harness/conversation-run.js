// 대화마다 별도 실행 대기열을 둔다. 기다리는 말은 입력칸을 다시 읽지 않고 원래 문항으로 보낸다.
import {createAgentEngine} from './agent.js';

export function createTurnQueue({send, render}) {
  const pending = [];
  let busy = 0;
  const begin = () => { busy++; };
  function end() {
    busy--;
    if (busy || !pending.length) return;
    const {target, text} = pending.shift();
    void send(target, text);
  }
  async function withBusy(fn) {
    begin();
    try { return await fn(); }
    finally {
      end();
      render();
    }
  }
  return {
    begin, end, withBusy,
    enqueue: (target, text) => pending.push({target, text}),
    get busy() { return busy; },
    get waiting() { return pending.length; },
  };
}

// 본창의 연결만 공유한다. 시험지마다 자기 엔진, 스레드와 진행 중인 차례를 보관한다.
export function createConversationAgent({work, client, toolsFor, rulesFor, toolsVersion, save, toolLabel, note}) {
  const engines = new Map();
  let active = null;

  function engineFor(kind,suffix='') {
    const key = kind + suffix + '|' + !!work.sources?.folder;
    if (engines.has(key)) return engines.get(key);
    const slot = (kind === 'exam' ? 'agentThread' : 'agentThread:' + kind)+suffix;
    const conversation = 'exam:' + work.projectId + (kind === 'exam' ? '' : ':' + kind)+suffix;
    const engine = createAgentEngine({
      client, conversation, tools: toolsFor(kind), toolsVersion: toolsVersion + '-' + kind,
      instructions: rulesFor(kind), thread: work.ui?.[slot] || null,
      hooks: {
        onThread(thread) {
          work.ui = {...work.ui, [slot]: thread};
          save();
        },
        onTool({tool, args}) {
          if (active?.engine === engine) active.startedTool=true;
          if (active?.engine === engine) active.begin(args, toolLabel(tool, args));
        },
        onToolDone({tool, args, result, ok, ms, late}) {
          if (late || active?.engine !== engine) return;
          active.end(args, toolLabel(tool, args, true, result) + (ok || result?.proposed ? '' : ' — 안 됨'), ms);
        },
        onDelta(delta, all) {
          if (active?.engine === engine) active.delta(all);
        },
      },
    });
    engines.set(key, engine);
    return engine;
  }
  function start(kind, sub, showProgress) {
    const engine = engineFor(kind);
    const progress = showProgress(() => { void engine.interrupt(); });
    progress.engine = engine;
    progress.sub = sub;
    active = progress;
    return progress;
  }
  function finish(run, result) {
    if (active === run) active = null;
    run.done(result);
  }
  async function steer(run, text) {
    try {
      const ok = await run.engine.steer(text);
      if (!ok || active !== run) return false;
      run.late(text);
      note('agent-steer', {n: text.length});
      return true;
    } catch (error) {
      note('agent-steer-fail', {error: error.message});
      return false;
    }
  }
  return {attach:run=>{active=run;},engineFor,start, finish, steer, get active() { return active; }};
}
