// 대화마다 별도 실행 대기열을 둔다. 기다리는 말은 입력칸을 다시 읽지 않고 원래 문항으로 보낸다.
import {createAgentEngine} from './agent.js';

// 화면을 바꿔도 저장과 취소는 요청을 시작한 대화에 남기고, 현재 대화만 화면을 갱신한다.
export function bindConversation(work,ui){
  const visible=()=>ui.visible(work);
  const save=()=>ui.save(work);
  const render=()=>{if(visible())ui.render();};
  const renderThread=()=>{if(visible())ui.renderThread();};
  const renderComposer=()=>{if(visible())ui.renderComposer();};
  const toast=(...args)=>{if(visible())ui.toast(...args);};
  const autoTab=t=>{if(visible())ui.autoTab(t);else if(!work.ui?.manual)work.ui={...work.ui,tab:t};};
  const groupKey=g=>g&&work.projectId+':'+g;
  const call=(action,payload,options={})=>ui.call(action,payload,{...options,group:groupKey(options.group)});
  const cancelGroup=g=>ui.cancelGroup(groupKey(g));
  return {visible,save,render,renderThread,renderComposer,toast,autoTab,call,cancelGroup};
}

// valid(target): 대기 중 문항이 지워졌으면 false → 그 말은 버리고 onDrop으로 알린다(엉뚱한 문항으로 안 보냄).
// 보낸 send가 begin 없이 일찍 끝나거나 던져도 다음 말이 멈추지 않는다.
export function createTurnQueue({send, render = () => {}, valid = () => true, onDrop = () => {}, onError = () => {}}) {
  let pending = [];
  let busy = 0;
  let sending = false;
  const begin = () => { busy++; };
  function drain() {
    while (!busy && !sending && pending.length) {
      const item = pending.shift();
      let ok = true;
      try { ok = valid(item.target); } catch { ok = false; }
      if (!ok) { try { onDrop(item); } catch { /* 알림 실패는 무시 */ } continue; }
      sending = true;
      let p;
      try { p = Promise.resolve(send(item.target, item.text)); }
      catch (e) { p = Promise.reject(e); }
      p.catch(e => { try { onError(e, item); } catch { /* 무시 */ } })
        .finally(() => { sending = false; drain(); });
      return;
    }
  }
  function end() {
    busy = Math.max(0, busy - 1);
    drain();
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
    begin, end, withBusy, drain,
    enqueue: (target, text) => pending.push({target, text}),
    // 문항이 지워졌을 때: 그 문항으로 갈 대기 말만 버린다. 버린 개수를 돌려준다.
    dropTarget(target) {
      const before = pending.length;
      pending = pending.filter(p => p.target !== target);
      return before - pending.length;
    },
    // 중지·오류 뒤 기다리던 말을 모두 버린다.
    clear() { const n = pending.length; pending = []; return n; },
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
