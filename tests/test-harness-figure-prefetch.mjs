// 하네스 그림 속도(12-14): drawCardFigures가 뒤 장의 첫 그리기를 함께 시작하고, checkedFigure가 같은 요청이면 그것을 이어 받는지.
// 검사(figureIssues)는 장마다 차례로 그대로 돌고, 호출 수는 늘지 않아야 한다. 모식도 거절은 같은 요청을 다시 보내지 않고 그림 엔진으로.
// AI를 부르지 않는다 — app.js에서 두 함수만 떼어 가짜 call로 돌린다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../assets/harness/app.js', import.meta.url), 'utf8');
const cut = (start, end) => { const a = src.indexOf(start), b = src.indexOf(end, a + 1); assert.ok(a >= 0 && b > a, `${start} 못 찾음`); return src.slice(a, b); };
const fnSrc = cut('async function drawCardFigures(', 'const figureBlocks=') + '\n' + cut('async function checkedFigure(', 'async function drawFigure(');

function harness({ fail = null, work = null } = {}) {
  const calls = [], checks = [], notes = [];
  let live = 0, maxLive = 0;
  const deferred = [];
  const env = {
    work, graphMode: () => 'auto', figureRequest: (q, kind, desc) => ({ description: desc }),
    note: (k, o) => notes.push(k), stopFigureRetry: e => !!e?.cancelled, figureReviewKey: (q, d) => d,
    act: () => ({ done() {} }), cancelGroup() {}, save() {}, render() {}, say() {}, nowIso: () => 't',
    call: (action, payload) => {
      calls.push({ action, kind: payload.kind, desc: payload.description });
      live++; maxLive = Math.max(maxLive, live);
      return new Promise((resolve, reject) => deferred.push(() => { live--; const f = fail?.(payload, calls.length); if (f) reject(f); else resolve({ data: `data:image/png;${payload.kind}:${payload.description}` }); }));
    },
    figureIssues: async (q, spec, data) => { checks.push(data); return null; },
  };
  // 가짜 call은 다음 틱에 끝낸다(동시에 몇 개가 걸렸는지 잴 수 있게)
  const pump = setInterval(() => { while (deferred.length) deferred.shift()(); }, 1);
  env.needsDrawing = (q, s) => !s.done;
  env.drawFigure = async (qid, i) => { const q = env.work.questions[0], s = q.figureSpecs[i]; const r = await env.checkedFigure(q, s); s.done = true; return !!r?.data; };
  const names = Object.keys(env);
  const make = new Function(...names, 'env', `${fnSrc}\nenv.checkedFigure=checkedFigure;return {drawCardFigures,checkedFigure};`);
  const api = make(...names.map(k => env[k]), env);
  return { env, api, calls, checks, notes, stop: () => clearInterval(pump), get maxLive() { return maxLive; } };
}

// 1) 그림 3장: 첫 그리기 세 번이 동시에 걸리고, 검사는 세 번, 그리기 호출은 세 번뿐
{
  const q = { id: 'q1', number: 3, blocks: [], figureSpecs: [1, 2, 3].map(n => ({ kind: 'figure', description: `그림${n}`, mustNot: [] })) };
  const h = harness({ work: { questions: [q], pendingEdits: [] } });
  await h.api.drawCardFigures('q1');
  h.stop();
  assert.equal(h.calls.filter(c => c.action === 'figure').length, 3, '그리기 호출은 장마다 한 번');
  assert.ok(h.maxLive >= 3, `첫 그리기가 함께 걸려야 함(최대 동시 ${h.maxLive})`);
  assert.equal(h.checks.length, 3, '검사는 장마다 그대로');
  assert.ok(q.figureSpecs.every(s => !Object.prototype.hasOwnProperty.call(s, 'prefetch')), '미리 그린 표시는 끝나면 지움');
  assert.ok(q.figureSpecs.every(s => !JSON.stringify(s).includes('prefetch')), '저장에 실리지 않음');
}

// 2) 미리 그린 뒤 설명이 바뀌면 그 결과를 쓰지 않고 새로 그린다
{
  const q = { id: 'q2', number: 4, blocks: [], figureSpecs: [{ kind: 'figure', description: 'A', mustNot: [] }, { kind: 'figure', description: 'B', mustNot: [] }] };
  const h = harness({ work: { questions: [q], pendingEdits: [] } });
  const orig = h.env.figureIssues;
  h.env.figureIssues = async (...a) => { q.figureSpecs[1].description = 'B2'; return orig(...a); };
  // figureIssues는 make 때 묶였으므로 다시 만든다
  const names = Object.keys(h.env).filter(k => k !== 'checkedFigure');
  const api = new Function(...names, 'env', `${fnSrc}\nenv.checkedFigure=checkedFigure;return {drawCardFigures};`)(...names.map(k => h.env[k]), h.env);
  await api.drawCardFigures('q2');
  h.stop();
  assert.deepEqual(h.calls.map(c => c.desc).sort(), ['A', 'B', 'B2'], '바뀐 설명으로 다시 그림');
  assert.ok(h.checks.at(-1).endsWith(':B2'), '검사는 새 그림으로');
}

// 3) 모식도가 섞인 그래프 요청이 거절되면 같은 요청을 다시 보내지 않고 그림 엔진으로
{
  const h = harness({ fail: p => (p.kind === 'graph' ? Object.assign(Error('그래프 엔진이 이 요청을 그릴 수 없어요'), {}) : null) });
  const q = { id: 'q3', number: 5, blocks: [] };
  const spec = { kind: 'graph', description: '모식도 (가)와 v-t 그래프 (나)', mustNot: [] };
  const r = await h.api.checkedFigure(q, spec);
  h.stop();
  assert.deepEqual(h.calls.map(c => c.kind), ['graph', 'image'], '같은 거절을 다시 기다리지 않음');
  assert.ok(r.data.includes(';image:'));
  assert.ok(h.notes.includes('figure-as-image'), '그림 엔진으로 넘긴 기록(예전엔 주석 안에 묻혀 안 남았음)');
}

// 4) 시간 초과는 예전처럼 한 번 더, 순수 정량 그래프는 그림 엔진으로 넘기지 않음
{
  let n = 0;
  const h = harness({ fail: p => (p.kind === 'graph' && ++n === 1 ? Error('timeout') : null) });
  const q = { id: 'q4', number: 6, blocks: [] };
  const r = await h.api.checkedFigure(q, { kind: 'graph', description: 'v-t 그래프', mustNot: [] });
  assert.deepEqual(h.calls.map(c => c.kind), ['graph', 'graph']);
  assert.ok(r.data.includes(';graph:'));
  const h2 = harness({ fail: p => (p.kind === 'graph' ? Error('거절') : null) });
  await assert.rejects(h2.api.checkedFigure(q, { kind: 'graph', description: 'v-t 그래프', mustNot: [] }));
  assert.deepEqual(h2.calls.map(c => c.kind), ['graph', 'graph'], '정량 그래프는 그림 엔진으로 넘기지 않음');
  h.stop(); h2.stop();
}

console.log('test-harness-figure-prefetch: ok');
