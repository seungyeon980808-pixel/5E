// 1.8.0 출제 하네스용 Gemini Function Calling 에이전트 어댑터.
// assets/harness/agent.js가 기대하는 { call(payload), onEvent(cb) } 계약을 구현해
// Codex 전용 서버 없이도 Gemini 공식 API(gemini-3.8-flash 등)로 하네스 대화·설계표·도구 호출을 실행한다.

import {
  GEMINI_BASE_URL,
  getGeminiApiKey,
  getGeminiTextModel,
} from './gemini-provider.js?v=1.7.0-four-session-integration';

// 12-09: Gemini는 속성 없는 하위 object(예: difficulty처럼 이름→수 표)를 거절한다.
// 그런 칸은 「JSON 객체 문자열」로 받게 바꾸고(jsonPaths에 경로를 적어 둠), 도구를 부를 때 다시 객체로 풀어 준다.
const JSON_OBJECT_NOTE = 'JSON 객체 문자열로 쓴다(예: {"이름": 값}).';
function sanitizeSchema(schema, path = '', jsonPaths = null) {
  if (!schema || typeof schema !== 'object') return { type: 'object' };
  const nestedFreeObject = path && (schema.type === 'object' || (!schema.type && schema.additionalProperties))
    && !(schema.properties && typeof schema.properties === 'object' && Object.keys(schema.properties).length);
  if (nestedFreeObject) {
    jsonPaths?.add(path);
    const desc = typeof schema.description === 'string' ? schema.description.trim() : '';
    return { type: 'string', description: `${desc ? `${desc} ` : ''}${JSON_OBJECT_NOTE}`.slice(0, 1000) };
  }
  const out = {};
  const rawType = Array.isArray(schema.type) ? schema.type.find((t) => t !== 'null') || 'string' : schema.type;
  if (rawType) out.type = String(rawType).toLowerCase();
  if (typeof schema.description === 'string' && schema.description.trim()) {
    out.description = schema.description.trim().slice(0, 1000);
  }
  if (Array.isArray(schema.enum) && schema.enum.length) {
    out.enum = schema.enum.map((v) => String(v));
  }
  if (out.type === 'array') {
    out.items = sanitizeSchema(schema.items || { type: 'string' }, `${path}[]`, jsonPaths);
  }
  if (out.type === 'object' || schema.properties) {
    out.type = 'object';
    const props = {};
    if (schema.properties && typeof schema.properties === 'object') {
      for (const [k, v] of Object.entries(schema.properties)) {
        props[k] = sanitizeSchema(v, path ? `${path}.${k}` : k, jsonPaths);
      }
    }
    if (Object.keys(props).length > 0) {
      out.properties = props;
      if (Array.isArray(schema.required)) {
        const req = schema.required.filter((k) => k in props);
        if (req.length) out.required = req;
      }
    }
  }
  return out;
}

// JSON 문자열로 받은 칸(jsonPaths)을 다시 객체로 푼다. 못 풀면 그대로 둔다(도구가 오류로 알린다).
export function reviveJsonArgs(args, jsonPaths) {
  if (!jsonPaths?.size || !args || typeof args !== 'object') return args;
  const walk = (value, parts) => {
    if (!parts.length) {
      if (typeof value !== 'string') return value;
      try { const parsed = JSON.parse(value); return parsed && typeof parsed === 'object' ? parsed : value; } catch { return value; }
    }
    const [head, ...rest] = parts;
    if (head.endsWith('[]')) {
      const key = head.slice(0, -2);
      const list = key ? value?.[key] : value;
      if (!Array.isArray(list)) return value;
      const mapped = list.map((item) => walk(item, rest));
      return key ? { ...value, [key]: mapped } : mapped;
    }
    if (!value || typeof value !== 'object' || !(head in value)) return value;
    return { ...value, [head]: walk(value[head], rest) };
  };
  let out = args;
  for (const path of jsonPaths) out = walk(out, path.split('.'));
  return out;
}

export function toFunctionDeclarations(tools = [], jsonPathsByTool = null) {
  if (!Array.isArray(tools) || !tools.length) return [];
  return tools.map((t) => {
    const decl = {
      name: String(t.name || '').trim(),
      description: String(t.description || t.name || '').slice(0, 1000),
    };
    const jsonPaths = new Set();
    const params = sanitizeSchema(t.inputSchema, '', jsonPaths);
    if (jsonPaths.size && jsonPathsByTool) jsonPathsByTool.set(decl.name, jsonPaths);
    if (params.properties && Object.keys(params.properties).length > 0) {
      decl.parameters = params;
    }
    return decl;
  }).filter((d) => d.name);
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(Object.assign(new Error('작업이 취소되었습니다.'), { name: 'AbortError' })); return; }
    const onAbort = () => { clearTimeout(t); reject(Object.assign(new Error('작업이 취소되었습니다.'), { name: 'AbortError' })); };
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function callGemini({ apiKey, model, systemInstruction, contents, functionDeclarations, signal, fetchImpl = globalThis.fetch }) {
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents,
    generationConfig: { temperature: 0.4 },
  };
  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: String(systemInstruction) }] };
  }
  if (functionDeclarations.length) {
    body.tools = [{ functionDeclarations }];
  }
  const delays = [1500, 4000, 8000];
  let lastErr = null;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      lastErr = err;
      if (attempt < delays.length) { await sleep(delays[attempt], signal); continue; }
      throw new Error(`Gemini 네트워크 오류: ${err?.message || err}`);
    }
    const json = await res.json().catch(() => null);
    if (res.ok) return json;
    const msg = json?.error?.message || `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403) {
      throw Object.assign(new Error(`Gemini API 키를 확인해 주세요 (${msg})`), { code: 'GEMINI_AUTH' });
    }
    if ((res.status === 429 || res.status === 503) && attempt < delays.length) {
      lastErr = new Error(msg);
      await sleep(delays[attempt], signal);
      continue;
    }
    throw new Error(`Gemini 오류(${res.status}): ${msg}`);
  }
  throw lastErr || new Error('Gemini 요청 실패');
}

// 12-09: 도구 응답을 기다리는 시간 — 설치판 Codex 하네스(desktop/harness-agent.cjs toolCallMs)와 같은 15분.
// (선생님에게 묻기·그림 그리기처럼 1분을 넘는 도구가 있어 더 짧게 끊지 않는다.)
export const GEMINI_TOOL_REPLY_MS = 15 * 60_000;
export const GEMINI_HARNESS_THREAD_LIMIT = 32;

export function createGeminiHarnessAgent({ fetchImpl = globalThis.fetch, toolReplyMs = GEMINI_TOOL_REPLY_MS } = {}) {
  const subs = new Set();
  const threads = new Map(); // threadId -> { contents, systemInstruction } — 최근 사용 순, 최대 GEMINI_HARNESS_THREAD_LIMIT개
  const activeRuns = new Map(); // conversation -> { controller, pendingTools: Map<callId, resolve>, turnId }

  const emit = (event) => {
    for (const cb of [...subs]) {
      try { cb(event); } catch { /* 구독자 오류 격리 */ }
    }
  };

  async function runLoop({ chosenModel, conversation, turnId, thread, functionDeclarations, jsonPathsByTool = new Map(), controller }) {
    const t0 = Date.now();
    const apiKey = getGeminiApiKey();
    const model = chosenModel || getGeminiTextModel();
    if (!apiKey) {
      emit({ conversation, turnId, kind: 'done', status: 'failed', error: 'Gemini API 키가 없습니다. 설정 › 연결에서 키를 입력해 주세요.', code: 'GEMINI_AUTH', ms: 0 });
      return;
    }
    const maxSteps = 12;
    try {
      for (let step = 0; step < maxSteps; step += 1) {
        if (controller.signal.aborted) {
          emit({ conversation, turnId, kind: 'done', status: 'interrupted', ms: Date.now() - t0 });
          return;
        }
        const json = await callGemini({
          apiKey,
          model,
          systemInstruction: thread.systemInstruction,
          contents: thread.contents,
          functionDeclarations,
          signal: controller.signal,
          fetchImpl,
        });
        const parts = json?.candidates?.[0]?.content?.parts || [];
        if (!parts.length) {
          const reason = json?.candidates?.[0]?.finishReason || json?.promptFeedback?.blockReason || '빈 응답';
          emit({ conversation, turnId, kind: 'done', status: 'failed', error: `Gemini가 응답을 돌려주지 않았습니다(${reason}).`, ms: Date.now() - t0 });
          return;
        }
        thread.contents.push({ role: 'model', parts });

        const texts = parts.filter((p) => typeof p.text === 'string' && p.text).map((p) => p.text);
        if (texts.length) {
          emit({ conversation, turnId, kind: 'delta', text: texts.join('') });
        }

        const calls = parts.filter((p) => p.functionCall && p.functionCall.name);
        if (!calls.length) {
          emit({ conversation, turnId, kind: 'done', status: 'completed', ms: Date.now() - t0 });
          return;
        }

        const run = activeRuns.get(conversation);
        const toolResponses = await Promise.all(calls.map((part, idx) => new Promise((resolve) => {
          const fc = part.functionCall;
          const callId = `gem-${turnId}-${step}-${idx}`;
          let settled = false, timer = null;
          const done = (payload) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            controller.signal.removeEventListener('abort', onAbort);
            run?.pendingTools.delete(callId);
            resolve({
              functionResponse: {
                name: fc.name,
                response: payload?.ok === false
                  ? { error: payload?.result?.error || String(payload?.result || '도구 실행 실패') }
                  : { result: payload?.result ?? { ok: true } },
              },
            });
          };
          function onAbort() { done({ ok: false, result: { error: '취소됨' } }); }
          if (run) run.pendingTools.set(callId, done);
          controller.signal.addEventListener('abort', onAbort, { once: true });
          // 화면이 도구 결과를 끝내 돌려주지 않으면(창 닫힘 등) 대화가 영원히 멈추지 않게 실패로 돌려준다.
          timer = setTimeout(() => done({ ok: false, result: { error: '도구가 제때 끝나지 않았습니다.' } }), toolReplyMs);
          emit({
            conversation,
            turnId,
            kind: 'tool',
            tool: fc.name,
            arguments: reviveJsonArgs(fc.args && typeof fc.args === 'object' ? fc.args : {}, jsonPathsByTool.get(fc.name)),
            callId,
          });
        })));

        if (controller.signal.aborted) {
          emit({ conversation, turnId, kind: 'done', status: 'interrupted', ms: Date.now() - t0 });
          return;
        }
        thread.contents.push({ role: 'user', parts: toolResponses });
      }
      emit({ conversation, turnId, kind: 'done', status: 'completed', ms: Date.now() - t0 });
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        emit({ conversation, turnId, kind: 'done', status: 'interrupted', ms: Date.now() - t0 });
      } else {
        emit({
          conversation,
          turnId,
          kind: 'done',
          status: 'failed',
          error: error?.message || String(error),
          code: error?.code || null,
          ms: Date.now() - t0,
        });
      }
    } finally {
      if (activeRuns.get(conversation)?.turnId === turnId) {
        activeRuns.delete(conversation);
      }
    }
  }

  async function call(payload = {}) {
    const action = payload.action;
    if (action === 'start') {
      const conversation = String(payload.conversation || 'default');
      if (activeRuns.has(conversation)) {
        throw Object.assign(new Error('아직 일하는 중이에요.'), { code: 'HARNESS_TURN_ACTIVE' });
      }
      const turnId = `gturn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const toolsKey = String(payload.toolsVersion || 'gemini-v1');
      let threadId = payload.threadId && threads.has(payload.threadId) ? payload.threadId : null;
      const fresh = !threadId;
      if (!threadId) {
        threadId = `gthread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        threads.set(threadId, { contents: [], systemInstruction: String(payload.instructions || '') });
      }
      const thread = threads.get(threadId);
      threads.delete(threadId);
      threads.set(threadId, thread);
      while (threads.size > GEMINI_HARNESS_THREAD_LIMIT) threads.delete(threads.keys().next().value);
      if (payload.instructions) thread.systemInstruction = String(payload.instructions);
      const userParts = [];
      if (payload.context) userParts.push({ text: `[현재 시험지 상태]\n${typeof payload.context === 'string' ? payload.context : JSON.stringify(payload.context)}` });
      for (const image of payload.images || []) {
        const [header, data] = image.split(',');
        userParts.push({ inlineData: { mimeType: header.slice(5, -7), data } });
      }
      userParts.push({ text: String(payload.text || '') });
      thread.contents.push({ role: 'user', parts: userParts });

      const controller = new AbortController();
      activeRuns.set(conversation, { controller, pendingTools: new Map(), turnId });
      const jsonPathsByTool = new Map();
      const functionDeclarations = toFunctionDeclarations(payload.tools, jsonPathsByTool);
      void runLoop({ chosenModel: payload.geminiModel, conversation, turnId, thread, functionDeclarations, jsonPathsByTool, controller });
      return { turnId, threadId, toolsKey, fresh };
    }

    if (action === 'tool-reply') {
      const run = activeRuns.get(String(payload.conversation || ''));
      const resolver = run?.pendingTools.get(payload.callId);
      if (resolver) resolver({ ok: payload.ok !== false, result: payload.result });
      return { ok: true };
    }

    if (action === 'interrupt') {
      const run = activeRuns.get(String(payload.conversation || ''));
      if (run) run.controller.abort();
      return { ok: true };
    }

    if (action === 'steer') {
      return { ok: false };
    }

    return { ok: true };
  }

  function onEvent(cb) {
    subs.add(cb);
    return () => { subs.delete(cb); };
  }

  return { call, onEvent };
}
