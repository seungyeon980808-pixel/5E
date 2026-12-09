// 1.8.0 출제 하네스용 Gemini Function Calling 에이전트 어댑터.
// assets/harness/agent.js가 기대하는 { call(payload), onEvent(cb) } 계약을 구현해
// Codex 전용 서버 없이도 Gemini 공식 API(gemini-3.8-flash 등)로 하네스 대화·설계표·도구 호출을 실행한다.

import {
  GEMINI_BASE_URL,
  getGeminiApiKey,
  getGeminiTextModel,
} from './gemini-provider.js?v=1.7.0-four-session-integration';

function sanitizeSchema(schema) {
  if (!schema || typeof schema !== 'object') return { type: 'object' };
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
    out.items = sanitizeSchema(schema.items || { type: 'string' });
  }
  if (out.type === 'object' || schema.properties) {
    out.type = 'object';
    const props = {};
    if (schema.properties && typeof schema.properties === 'object') {
      for (const [k, v] of Object.entries(schema.properties)) {
        props[k] = sanitizeSchema(v);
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

function toFunctionDeclarations(tools = []) {
  if (!Array.isArray(tools) || !tools.length) return [];
  return tools.map((t) => {
    const decl = {
      name: String(t.name || '').trim(),
      description: String(t.description || t.name || '').slice(0, 1000),
    };
    const params = sanitizeSchema(t.inputSchema);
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

export function createGeminiHarnessAgent({ fetchImpl = globalThis.fetch } = {}) {
  const subs = new Set();
  const threads = new Map(); // threadId -> { contents, systemInstruction }
  const activeRuns = new Map(); // conversation -> { controller, pendingTools: Map<callId, resolve>, turnId }

  const emit = (event) => {
    for (const cb of [...subs]) {
      try { cb(event); } catch { /* 구독자 오류 격리 */ }
    }
  };

  async function runLoop({ conversation, turnId, thread, functionDeclarations, controller }) {
    const t0 = Date.now();
    const apiKey = getGeminiApiKey();
    const model = getGeminiTextModel();
    if (!apiKey) {
      emit({ conversation, turnId, kind: 'done', status: 'failed', error: 'Gemini API 키가 없습니다. 환경 설정 → AI 이미지에서 키를 입력해 주세요.', code: 'GEMINI_AUTH', ms: 0 });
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
          const done = (payload) => {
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
          if (run) run.pendingTools.set(callId, done);
          const onAbort = () => done({ ok: false, result: { error: '취소됨' } });
          controller.signal.addEventListener('abort', onAbort, { once: true });
          emit({
            conversation,
            turnId,
            kind: 'tool',
            tool: fc.name,
            arguments: fc.args && typeof fc.args === 'object' ? fc.args : {},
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
      if (payload.instructions) thread.systemInstruction = String(payload.instructions);
      const userParts = [];
      if (payload.context) userParts.push({ text: `[현재 시험지 상태]\n${typeof payload.context === 'string' ? payload.context : JSON.stringify(payload.context)}` });
      userParts.push({ text: String(payload.text || '') });
      thread.contents.push({ role: 'user', parts: userParts });

      const controller = new AbortController();
      activeRuns.set(conversation, { controller, pendingTools: new Map(), turnId });
      const functionDeclarations = toFunctionDeclarations(payload.tools);
      void runLoop({ conversation, turnId, thread, functionDeclarations, controller });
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
