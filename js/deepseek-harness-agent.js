// 1.8.0 출제 하네스용 DeepSeek 에이전트 어댑터(12-11 사용자 결정).
// gemini-harness-agent.js와 같은 { call(payload), onEvent(cb) } 계약 — DeepSeek 공식 API(OpenAI 호환 chat/completions,
// function calling)로 하네스 대화·도구 호출을 돌린다. 도구는 화면(하네스)이 실행한다.
// API 키는 이 기기의 로컬 저장소에만 두고 api.deepseek.com 말고는 어디로도 보내지 않는다.
// DeepSeek는 그림을 못 본다 — 도구 결과의 그림(__images)은 빼고 「못 봄」을 글로 알린다.

export const DEEPSEEK_API_KEY_STORAGE = '5e.ai.deepseekApiKey';
export const DEEPSEEK_MODEL_STORAGE = '5e.ai.deepseekModel';
export const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
// 12-11 공식 문서(api-docs.deepseek.com/quick_start/pricing) 기준 모델 이름.
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-flash';
export const DEEPSEEK_MODEL_CHOICES = Object.freeze(['deepseek-flash', 'deepseek-v4-pro']);
export const DEEPSEEK_TOOL_REPLY_MS = 15 * 60_000;
export const DEEPSEEK_THREAD_LIMIT = 32;
const MAX_STEPS = 16;
const TOOL_RESULT_MAX = 60_000;

function readStore(key, storage) {
  try { return String((storage || globalThis.localStorage)?.getItem?.(key) || '').trim(); } catch { return ''; }
}
function writeStore(key, value, storage) {
  try {
    const s = storage || globalThis.localStorage, v = String(value ?? '').trim();
    if (!v) s?.removeItem?.(key); else s?.setItem?.(key, v);
  } catch { /* 저장소 접근 불가 환경 무시 */ }
  try { globalThis.window?.dispatchEvent?.(new CustomEvent('5e:ai-provider-changed')); } catch {}
}
export const getDeepSeekApiKey = (storage) => readStore(DEEPSEEK_API_KEY_STORAGE, storage);
export const setDeepSeekApiKey = (key, storage) => writeStore(DEEPSEEK_API_KEY_STORAGE, key, storage);
export const hasDeepSeekKey = (storage) => getDeepSeekApiKey(storage).length > 10;
export function getDeepSeekModel(storage) {
  const m = readStore(DEEPSEEK_MODEL_STORAGE, storage);
  return DEEPSEEK_MODEL_CHOICES.includes(m) ? m : DEFAULT_DEEPSEEK_MODEL;
}
export const setDeepSeekModel = (model, storage) => writeStore(DEEPSEEK_MODEL_STORAGE, model, storage);

// 5E 도구 정의 → OpenAI 호환 tools. 입력 틀은 그대로(object가 아니면 빈 object).
export function toDeepSeekTools(tools = []) {
  if (!Array.isArray(tools)) return [];
  return tools.filter((t) => t && /^[A-Za-z0-9_-]{1,64}$/.test(String(t.name || ''))).map((t) => {
    const schema = t.inputSchema && typeof t.inputSchema === 'object' && t.inputSchema.type === 'object' ? t.inputSchema : { type: 'object', properties: {} };
    return { type: 'function', function: { name: t.name, description: String(t.description || t.name).slice(0, 1200), parameters: schema } };
  });
}

// 도구 결과 → tool 메시지 글. 그림은 DeepSeek가 못 보므로 빼고 그 사실을 적는다.
export function toolResultText(payload) {
  let result = payload?.result;
  let dropped = 0;
  if (result && typeof result === 'object' && Array.isArray(result.__images)) {
    dropped = result.__images.length;
    const { __images, ...rest } = result; result = rest;
  }
  if (payload?.ok === false) result = { error: result?.error || (typeof result === 'string' ? result : '도구 실행 실패') };
  let text;
  try { text = typeof result === 'string' ? result : JSON.stringify(result ?? { ok: true }); } catch { text = '{"error":"결과를 글로 바꾸지 못했습니다."}'; }
  if (text.length > TOOL_RESULT_MAX) text = text.slice(0, TOOL_RESULT_MAX) + '…(잘림)';
  if (dropped) text += `\n[5E 알림] 그림 ${dropped}장이 함께 왔지만 DeepSeek는 그림을 볼 수 없어 뺐습니다. 그림을 봐야 하는 일이면 선생님께 「그림은 이미지 작업 모델(Gemini·Codex)로 해 달라」고 알리세요.`;
  return text;
}

// 인수 글(JSON 문자열) → 객체. 못 풀면 빈 객체(도구가 오류로 알린다).
export function parseToolArgs(raw) {
  if (raw && typeof raw === 'object') return raw;
  try { const v = JSON.parse(String(raw || '{}')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const abortErr = () => Object.assign(new Error('작업이 취소되었습니다.'), { name: 'AbortError' });
    if (signal?.aborted) { reject(abortErr()); return; }
    const onAbort = () => { clearTimeout(t); reject(abortErr()); };
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function callDeepSeek({ apiKey, model, messages, tools, signal, fetchImpl = globalThis.fetch, baseUrl = DEEPSEEK_BASE_URL, delays = [1500, 4000, 8000] }) {
  const body = { model, messages, stream: false, temperature: 0.4 };
  if (tools?.length) body.tools = tools;
  let lastErr = null;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    let res;
    try {
      res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      lastErr = err;
      if (attempt < delays.length) { await sleep(delays[attempt], signal); continue; }
      throw new Error(`DeepSeek 네트워크 오류: ${err?.message || err}`);
    }
    const json = await res.json().catch(() => null);
    if (res.ok) return json;
    const msg = json?.error?.message || `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`DeepSeek API 키를 확인해 주세요 (${msg})`), { code: 'DEEPSEEK_AUTH' });
    if (res.status === 402) throw Object.assign(new Error('DeepSeek 계정 잔액이 부족해요. DeepSeek 사이트에서 충전한 뒤 다시 보내 주세요.'), { code: 'DEEPSEEK_BALANCE' });
    if ((res.status === 429 || res.status >= 500) && attempt < delays.length) { lastErr = new Error(msg); await sleep(delays[attempt], signal); continue; }
    throw new Error(`DeepSeek 오류(${res.status}): ${msg}`);
  }
  throw lastErr || new Error('DeepSeek 요청 실패');
}

export function createDeepSeekHarnessAgent({ fetchImpl = globalThis.fetch, toolReplyMs = DEEPSEEK_TOOL_REPLY_MS, storage = null, baseUrl = DEEPSEEK_BASE_URL, delays } = {}) {
  const subs = new Set();
  const threads = new Map(); // threadId → { messages } — 최근 사용 순
  const activeRuns = new Map(); // conversation → { controller, pendingTools, turnId }
  const emit = (event) => { for (const cb of [...subs]) { try { cb(event); } catch { /* 구독자 오류 격리 */ } } };

  async function runLoop({ conversation, turnId, thread, tools, controller }) {
    const t0 = Date.now();
    const apiKey = getDeepSeekApiKey(storage), model = getDeepSeekModel(storage);
    const end = (status, extra = {}) => emit({ conversation, turnId, kind: 'done', status, ms: Date.now() - t0, ...extra });
    if (!apiKey) { end('failed', { error: 'DeepSeek API 키가 없어요. 설정 › 연결에서 키를 넣어 주세요.', code: 'DEEPSEEK_AUTH' }); return; }
    let toolCount = 0;
    try {
      for (let step = 0; step < MAX_STEPS; step += 1) {
        if (controller.signal.aborted) { end('interrupted'); return; }
        const json = await callDeepSeek({ apiKey, model, messages: thread.messages, tools, signal: controller.signal, fetchImpl, baseUrl, ...(delays ? { delays } : {}) });
        const msg = json?.choices?.[0]?.message;
        if (!msg) { end('failed', { error: `DeepSeek가 응답을 돌려주지 않았어요(${json?.choices?.[0]?.finish_reason || '빈 응답'}).` }); return; }
        // 생각 모드에서 도구를 쓰면 reasoning_content를 다음 요청에 그대로 돌려보내야 한다(공식 문서) — 받은 그대로 기록에 남긴다.
        const keep = { role: 'assistant', content: msg.content ?? '' };
        if (msg.reasoning_content != null) keep.reasoning_content = msg.reasoning_content;
        const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls.filter((c) => c?.function?.name) : [];
        if (calls.length) keep.tool_calls = calls;
        thread.messages.push(keep);
        if (typeof msg.content === 'string' && msg.content) emit({ conversation, turnId, kind: 'delta', text: msg.content });
        if (!calls.length) { end('completed', { toolCalls: toolCount }); return; }

        const run = activeRuns.get(conversation);
        const replies = await Promise.all(calls.map((c, idx) => new Promise((resolve) => {
          const callId = `ds-${turnId}-${step}-${idx}`;
          let settled = false, timer = null;
          const done = (payload) => {
            if (settled) return;
            settled = true; clearTimeout(timer);
            controller.signal.removeEventListener('abort', onAbort);
            run?.pendingTools.delete(callId);
            resolve({ role: 'tool', tool_call_id: c.id || callId, content: toolResultText(payload) });
          };
          function onAbort() { done({ ok: false, result: { error: '취소됨' } }); }
          run?.pendingTools.set(callId, done);
          controller.signal.addEventListener('abort', onAbort, { once: true });
          timer = setTimeout(() => done({ ok: false, result: { error: '도구가 제때 끝나지 않았습니다.' } }), toolReplyMs);
          toolCount += 1;
          emit({ conversation, turnId, kind: 'tool', tool: c.function.name, arguments: parseToolArgs(c.function.arguments), callId });
        })));
        if (controller.signal.aborted) { end('interrupted'); return; }
        thread.messages.push(...replies);
      }
      end('completed', { toolCalls: toolCount });
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) end('interrupted');
      else end('failed', { error: error?.message || String(error), code: error?.code || null });
    } finally {
      if (activeRuns.get(conversation)?.turnId === turnId) activeRuns.delete(conversation);
    }
  }

  async function call(payload = {}) {
    const action = payload.action;
    if (action === 'start') {
      const conversation = String(payload.conversation || 'default');
      if (activeRuns.has(conversation)) throw Object.assign(new Error('아직 일하는 중이에요.'), { code: 'HARNESS_TURN_ACTIVE' });
      const turnId = `dsturn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const toolsKey = String(payload.toolsVersion || 'deepseek-v1');
      let threadId = payload.threadId && threads.has(payload.threadId) && payload.toolsKey === toolsKey ? payload.threadId : null;
      const fresh = !threadId;
      if (!threadId) {
        threadId = `dsthread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        threads.set(threadId, { messages: [] });
      }
      const thread = threads.get(threadId);
      threads.delete(threadId); threads.set(threadId, thread);
      while (threads.size > DEEPSEEK_THREAD_LIMIT) threads.delete(threads.keys().next().value);
      const system = String(payload.instructions || '');
      if (system) { if (thread.messages[0]?.role === 'system') thread.messages[0].content = system; else thread.messages.unshift({ role: 'system', content: system }); }
      const ctx = payload.context ? `[5E가 넣은 지금 상태 — 선생님 말이 아님]\n${typeof payload.context === 'string' ? payload.context : JSON.stringify(payload.context)}\n\n[선생님]\n` : '';
      thread.messages.push({ role: 'user', content: ctx + String(payload.text || '') });
      const controller = new AbortController();
      activeRuns.set(conversation, { controller, pendingTools: new Map(), turnId });
      void runLoop({ conversation, turnId, thread, tools: toDeepSeekTools(payload.tools), controller });
      return { turnId, threadId, toolsKey, fresh };
    }
    if (action === 'tool-reply') {
      const run = activeRuns.get(String(payload.conversation || ''));
      const resolver = run?.pendingTools.get(payload.callId);
      if (resolver) resolver({ ok: payload.ok !== false, result: payload.result });
      return { ok: !!resolver };
    }
    if (action === 'interrupt') {
      const run = activeRuns.get(String(payload.conversation || ''));
      if (run) run.controller.abort();
      return { ok: true };
    }
    if (action === 'steer') return { ok: false };
    return { ok: true };
  }

  function onEvent(cb) { subs.add(cb); return () => { subs.delete(cb); }; }
  return { call, onEvent };
}
