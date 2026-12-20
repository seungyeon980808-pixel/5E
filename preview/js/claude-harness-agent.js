// 1.8.0 출제 하네스용 Claude 에이전트 어댑터 — 본인 Anthropic API 키 방식(12-11 사용자 결정).
// gemini-harness-agent.js·deepseek-harness-agent.js와 같은 { call(payload), onEvent(cb) } 계약.
// Anthropic 공식 Messages API(https://api.anthropic.com/v1/messages, tools 함수 호출)로 하네스 대화·도구 호출을 돌린다.
// 키는 이 기기의 로컬 저장소에만 두고 api.anthropic.com 말고는 어디로도 보내지 않는다.
// (내 맥의 Claude Code로 쓰는 방식은 desktop/claude-agent.cjs — 이 파일은 구독 토큰을 다루지 않는다.)

export const CLAUDE_API_KEY_STORAGE = '5e.ai.claudeApiKey';
export const CLAUDE_MODEL_STORAGE = '5e.ai.claudeModel';
export const CLAUDE_MODE_STORAGE = '5e.ai.claudeMode';
export const CLAUDE_BASE_URL = 'https://api.anthropic.com';
export const ANTHROPIC_VERSION = '2023-06-01';
// 고르개는 짧은 이름(opus·sonnet·haiku) 하나로 두 방식이 같이 쓴다. Claude Code는 이 이름을 그대로(--model), API는 아래 ID로.
export const CLAUDE_MODEL_CHOICES = Object.freeze(['opus', 'sonnet', 'haiku']);
export const DEFAULT_CLAUDE_MODEL = 'opus';
export const CLAUDE_API_MODEL_IDS = Object.freeze({ opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-5-5' });
export const CLAUDE_MODE_CHOICES = Object.freeze(['code', 'api']);
export const CLAUDE_TOOL_REPLY_MS = 15 * 60_000;
export const CLAUDE_THREAD_LIMIT = 32;
// 거절(refusal)되면 서버가 알아서 다른 모델로 이어 하게 하는 공식 베타(Opus·Sonnet 5.5). Haiku는 해당 없음.
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const MAX_STEPS = 16;
const MAX_TOKENS = 16000;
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
export const getClaudeApiKey = (storage) => readStore(CLAUDE_API_KEY_STORAGE, storage);
export const setClaudeApiKey = (key, storage) => writeStore(CLAUDE_API_KEY_STORAGE, key, storage);
export const hasClaudeApiKey = (storage) => getClaudeApiKey(storage).length > 10;
export function getClaudeModel(storage) {
  const m = readStore(CLAUDE_MODEL_STORAGE, storage);
  return CLAUDE_MODEL_CHOICES.includes(m) ? m : DEFAULT_CLAUDE_MODEL;
}
export const setClaudeModel = (model, storage) => writeStore(CLAUDE_MODEL_STORAGE, CLAUDE_MODEL_CHOICES.includes(model) ? model : '', storage);
export const claudeApiModelId = (model) => CLAUDE_API_MODEL_IDS[model] || CLAUDE_API_MODEL_IDS[DEFAULT_CLAUDE_MODEL];
// 방식: code = 내 맥의 Claude Code(설치판에서만), api = 본인 Anthropic API 키. 고른 적 없으면 설치판은 code, 웹판은 api.
export function getClaudeMode(storage, { desktop = !!globalThis.window?.fiveEDesktop?.claudeAgent?.call } = {}) {
  const m = readStore(CLAUDE_MODE_STORAGE, storage);
  if (m === 'code' && !desktop) return 'api';
  return CLAUDE_MODE_CHOICES.includes(m) ? m : (desktop ? 'code' : 'api');
}
export const setClaudeMode = (mode, storage) => writeStore(CLAUDE_MODE_STORAGE, CLAUDE_MODE_CHOICES.includes(mode) ? mode : '', storage);

// 5E 도구 정의 → Anthropic tools.
export function toClaudeTools(tools = []) {
  if (!Array.isArray(tools)) return [];
  return tools.filter((t) => t && /^[A-Za-z0-9_-]{1,64}$/.test(String(t.name || ''))).map((t) => ({
    name: t.name,
    description: String(t.description || t.name).slice(0, 1200),
    input_schema: t.inputSchema && typeof t.inputSchema === 'object' && t.inputSchema.type === 'object' ? t.inputSchema : { type: 'object', properties: {} },
  }));
}

// 도구 결과 → tool_result 블록. 그림(__images, data URL 최대 3장)은 image 블록으로 함께 넘긴다.
export function toolResultBlock(toolUseId, payload) {
  let result = payload?.result, images = [];
  if (result && typeof result === 'object' && Array.isArray(result.__images)) {
    images = result.__images.filter((d) => typeof d === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(d)).slice(0, 3);
    const { __images, ...rest } = result; result = rest;
  }
  if (payload?.ok === false) result = { error: result?.error || (typeof result === 'string' ? result : '도구 실행 실패') };
  let text;
  try { text = typeof result === 'string' ? result : JSON.stringify(result ?? { ok: true }); } catch { text = '{"error":"결과를 글로 바꾸지 못했습니다."}'; }
  if (text.length > TOOL_RESULT_MAX) text = text.slice(0, TOOL_RESULT_MAX) + '…(잘림)';
  const content = [{ type: 'text', text }];
  for (const url of images) { const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(url); if (m) content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }); }
  return { type: 'tool_result', tool_use_id: toolUseId, content, ...(payload?.ok === false ? { is_error: true } : {}) };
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

// 한 번 부르기(스트리밍 없이). 429·5xx·529는 몇 번 다시 한다.
export async function callClaude({ apiKey, model, system, messages, tools, signal, fetchImpl = globalThis.fetch, baseUrl = CLAUDE_BASE_URL, delays = [1500, 4000, 8000], maxTokens = MAX_TOKENS }) {
  const body = { model, max_tokens: maxTokens, messages };
  // 도구 → 시스템 순으로 캐시 앞부분이 된다. 시스템 끝에 캐시 표시를 달면 도구·규칙이 함께 캐시된다.
  if (system) body.system = [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }];
  if (tools?.length) body.tools = tools;
  const headers = { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION, 'anthropic-dangerous-direct-browser-access': 'true' };
  if (/^claude-(opus|sonnet)-5-5$/.test(model)) { headers['anthropic-beta'] = FALLBACK_BETA; body.fallbacks = 'default'; }
  let lastErr = null;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    let res;
    try {
      res = await fetchImpl(`${baseUrl}/v1/messages`, { method: 'POST', headers, body: JSON.stringify(body), signal });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      lastErr = err;
      if (attempt < delays.length) { await sleep(delays[attempt], signal); continue; }
      throw new Error(`Claude 네트워크 오류: ${err?.message || err}`);
    }
    const json = await res.json().catch(() => null);
    if (res.ok) return json;
    const msg = json?.error?.message || `HTTP ${res.status}`;
    if (res.status === 401) throw Object.assign(new Error(`Anthropic API 키를 확인해 주세요 (${msg})`), { code: 'CLAUDE_API_AUTH' });
    if (res.status === 403) throw Object.assign(new Error(`이 API 키로는 이 모델을 쓸 수 없어요 (${msg})`), { code: 'CLAUDE_API_AUTH' });
    if (res.status === 400 && /credit balance/i.test(msg)) throw Object.assign(new Error('Anthropic 계정 크레딧이 부족해요. Claude Console에서 충전한 뒤 다시 보내 주세요.'), { code: 'CLAUDE_API_BALANCE' });
    if ((res.status === 429 || res.status === 529 || res.status >= 500) && attempt < delays.length) { lastErr = new Error(msg); await sleep(delays[attempt], signal); continue; }
    throw new Error(`Claude 오류(${res.status}): ${msg}`);
  }
  throw lastErr || new Error('Claude 요청 실패');
}

export function createClaudeHarnessAgent({ fetchImpl = globalThis.fetch, toolReplyMs = CLAUDE_TOOL_REPLY_MS, storage = null, baseUrl = CLAUDE_BASE_URL, delays } = {}) {
  const subs = new Set();
  const threads = new Map(); // threadId → { system, messages } — 최근 사용 순
  const activeRuns = new Map(); // conversation → { controller, pendingTools, turnId }
  const emit = (event) => { for (const cb of [...subs]) { try { cb(event); } catch { /* 구독자 오류 격리 */ } } };

  async function runLoop({ chosenModel, conversation, turnId, thread, tools, controller }) {
    const t0 = Date.now();
    const apiKey = getClaudeApiKey(storage), model = claudeApiModelId(chosenModel || getClaudeModel(storage));
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const end = (status, extra = {}) => emit({ conversation, turnId, kind: 'done', status, ms: Date.now() - t0, usage, ...extra });
    if (!apiKey) { end('failed', { error: 'Anthropic API 키가 없어요. 설정 › 연결에서 키를 넣어 주세요.', code: 'CLAUDE_API_AUTH' }); return; }
    let toolCount = 0, wroteText = false;
    try {
      for (let step = 0; step < MAX_STEPS; step += 1) {
        if (controller.signal.aborted) { end('interrupted'); return; }
        const json = await callClaude({ apiKey, model, system: thread.system, messages: thread.messages, tools, signal: controller.signal, fetchImpl, baseUrl, ...(delays ? { delays } : {}) });
        for (const k of Object.keys(usage)) usage[k] += Number(json?.usage?.[k] || 0);
        const content = Array.isArray(json?.content) ? json.content : [];
        // 생각 블록까지 받은 그대로 기록에 남긴다(다음 요청에 바꾸지 않고 돌려보내야 한다).
        thread.messages.push({ role: 'assistant', content });
        for (const block of content) {
          if (block?.type === 'thinking' || block?.type === 'redacted_thinking') emit({ conversation, turnId, kind: 'item', phase: 'started', itemType: 'reasoning' });
          if (block?.type === 'text' && block.text) {
            if (wroteText && step > 0) emit({ conversation, turnId, kind: 'item', phase: 'started', itemType: 'agentMessage' });
            wroteText = true;
            emit({ conversation, turnId, kind: 'delta', text: block.text });
          }
        }
        if (json?.stop_reason === 'refusal') { end('failed', { error: 'Claude가 이 요청을 거절했어요. 표현을 바꿔 다시 보내 주세요.', code: 'CLAUDE_REFUSAL', toolCalls: toolCount }); return; }
        const calls = content.filter((b) => b?.type === 'tool_use' && b.name);
        if (json?.stop_reason !== 'tool_use' || !calls.length) {
          end('completed', { toolCalls: toolCount, ...(json?.stop_reason === 'max_tokens' ? { warning: '답이 길어 중간에 끊겼어요.' } : {}) });
          return;
        }
        const run = activeRuns.get(conversation);
        const results = await Promise.all(calls.map((c, idx) => new Promise((resolve) => {
          const callId = `cl-${turnId}-${step}-${idx}`;
          let settled = false, timer = null;
          const done = (payload) => {
            if (settled) return;
            settled = true; clearTimeout(timer);
            controller.signal.removeEventListener('abort', onAbort);
            run?.pendingTools.delete(callId);
            resolve(toolResultBlock(c.id, payload));
          };
          function onAbort() { done({ ok: false, result: { error: '취소됨' } }); }
          run?.pendingTools.set(callId, done);
          controller.signal.addEventListener('abort', onAbort, { once: true });
          timer = setTimeout(() => done({ ok: false, result: { error: '도구가 제때 끝나지 않았습니다.' } }), toolReplyMs);
          toolCount += 1;
          emit({ conversation, turnId, kind: 'tool', tool: c.name, arguments: c.input && typeof c.input === 'object' ? c.input : {}, callId });
        })));
        // 도구 결과는 모두 한 user 메시지에 담는다.
        thread.messages.push({ role: 'user', content: results });
        if (controller.signal.aborted) { end('interrupted'); return; }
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
      const turnId = `clapiturn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const toolsKey = String(payload.toolsVersion || 'claude-api-v1');
      let threadId = payload.threadId && threads.has(payload.threadId) && payload.toolsKey === toolsKey ? payload.threadId : null;
      const fresh = !threadId;
      if (!threadId) {
        threadId = `clapithread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        threads.set(threadId, { system: '', messages: [] });
      }
      const thread = threads.get(threadId);
      threads.delete(threadId); threads.set(threadId, thread);
      while (threads.size > CLAUDE_THREAD_LIMIT) threads.delete(threads.keys().next().value);
      if (payload.instructions) thread.system = String(payload.instructions);
      // 지난 차례가 도구 부르는 중에 끊겼으면(멈춤) 짝 없는 tool_use가 남는다 — 빈 결과로 닫아 400을 막는다.
      const last = thread.messages[thread.messages.length - 1];
      const dangling = last?.role === 'assistant' && Array.isArray(last.content) ? last.content.filter((b) => b?.type === 'tool_use') : [];
      const ctx = payload.context ? `[5E가 넣은 지금 상태 — 선생님 말이 아님]\n${typeof payload.context === 'string' ? payload.context : JSON.stringify(payload.context)}\n\n[선생님]\n` : '';
      const userContent = [...dangling.map((b) => toolResultBlock(b.id, { ok: false, result: { error: '멈춤으로 취소됨' } })), { type: 'text', text: ctx + String(payload.text || '') }];
      for (const image of payload.images || []) {
        const [header, data] = image.split(',');
        userContent.push({ type: 'image', source: { type: 'base64', media_type: header.slice(5, -7), data } });
      }
      thread.messages.push({ role: 'user', content: userContent });
      const controller = new AbortController();
      activeRuns.set(conversation, { controller, pendingTools: new Map(), turnId });
      void runLoop({ chosenModel: payload.claudeModel, conversation, turnId, thread, tools: toClaudeTools(payload.tools), controller });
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
