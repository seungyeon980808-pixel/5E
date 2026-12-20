// Gemini 공식 REST API(나노바나나3 등) 공급자 어댑터.
// js/ai-engines.js의 경계 계약 { readText, generateImage, health }를 그대로 구현한다.
// API 키는 브라우저 로컬 저장소에만 저장되며 generativelanguage.googleapis.com 외의 곳으로 전송되지 않는다.

export const AI_PROVIDER_STORAGE = '5e.ai.provider';
export const AI_TEXT_PROVIDER_STORAGE = '5e.ai.textProvider';
export const AI_IMAGE_PROVIDER_STORAGE = '5e.ai.imageProvider';
export const GEMINI_API_KEY_STORAGE = '5e.ai.geminiApiKey';
export const GEMINI_IMAGE_MODEL_STORAGE = '5e.ai.geminiImageModel';
export const GEMINI_TEXT_MODEL_STORAGE = '5e.ai.geminiTextModel';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-3.8-flash';
export const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-nano-banana-3';
export const GEMINI_IMAGE_MODEL_CHOICES = Object.freeze([
  'gemini-nano-banana-3',
  'gemini-3.1-flash-image',
  'gemini-3-pro-image',
  'gemini-2.5-flash-image',
]);

function readStore(key, storage) {
  try {
    const s = storage || globalThis.localStorage;
    return String(s?.getItem?.(key) || '').trim();
  } catch {
    return '';
  }
}

function writeStore(key, value, storage) {
  try {
    const s = storage || globalThis.localStorage;
    const v = String(value ?? '').trim();
    if (!v) s?.removeItem?.(key);
    else s?.setItem?.(key, v);
  } catch { /* 저장소 접근 불가 환경 무시 */ }
}

// 연결 검사에 성공한 키만 모드별 선택 목록에 허용한다. 키 복사본은 저장하지 않는다.
async function keyFingerprint(key) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
export async function verifiedProvider(provider, key, storage) {
  const saved = readStore('5e.verified.' + provider, storage);
  return !!(key && saved) && saved === await keyFingerprint(key);
}
export async function markProvider(provider, key, valid, storage) {
  writeStore('5e.verified.' + provider, valid ? await keyFingerprint(key) : '', storage);
  notifyProviderChanged();
}

function notifyProviderChanged() {
  try { globalThis.window?.dispatchEvent?.(new CustomEvent('5e:ai-provider-changed')); } catch {}
}

// 12-11: 대화 전용 공급자(Antigravity·DeepSeek)를 더했다. 이 둘을 고르면 하네스 대화만 그쪽으로 가고,
// 그림·글 읽기 같은 나머지는 「자동」과 같게(Gemini 키가 있으면 Gemini, 없으면 Codex) 간다.
// 12-11: Claude(내 맥의 Claude Code 또는 본인 Anthropic API 키 — 방식은 claude-harness-agent.js의 getClaudeMode)도 대화 전용.
export const CHAT_ONLY_PROVIDERS = Object.freeze(['antigravity', 'deepseek', 'claude']);
const KNOWN_PROVIDERS = ['gemini', 'codex', ...CHAT_ONLY_PROVIDERS];
export function getAiProvider(storage) {
  const v = readStore(AI_PROVIDER_STORAGE, storage);
  return KNOWN_PROVIDERS.includes(v) ? v : 'auto';
}
export function setAiProvider(provider, storage) {
  writeStore(AI_PROVIDER_STORAGE, KNOWN_PROVIDERS.includes(provider) ? provider : '', storage);
  notifyProviderChanged();
}
export function isChatOnlyProvider(provider) {
  return CHAT_ONLY_PROVIDERS.includes(provider);
}
export function getAiTextProvider(storage) {
  const v = readStore(AI_TEXT_PROVIDER_STORAGE, storage);
  return v === 'gemini' || v === 'codex' ? v : 'auto';
}
export function setAiTextProvider(provider, storage) {
  writeStore(AI_TEXT_PROVIDER_STORAGE, provider === 'gemini' || provider === 'codex' ? provider : '', storage);
  notifyProviderChanged();
}
export function getAiImageProvider(storage) {
  const v = readStore(AI_IMAGE_PROVIDER_STORAGE, storage);
  return v === 'gemini' || v === 'codex' ? v : 'auto';
}
export function setAiImageProvider(provider, storage) {
  writeStore(AI_IMAGE_PROVIDER_STORAGE, provider === 'gemini' || provider === 'codex' ? provider : '', storage);
  notifyProviderChanged();
}
export function getGeminiApiKey(storage) {
  return readStore(GEMINI_API_KEY_STORAGE, storage);
}
export function setGeminiApiKey(apiKey, storage) {
  writeStore(GEMINI_API_KEY_STORAGE, apiKey, storage);
  notifyProviderChanged();
}
export function getGeminiImageModel(storage) {
  return readStore(GEMINI_IMAGE_MODEL_STORAGE, storage) || DEFAULT_GEMINI_IMAGE_MODEL;
}
export function setGeminiImageModel(model, storage) {
  writeStore(GEMINI_IMAGE_MODEL_STORAGE, model, storage);
  notifyProviderChanged();
}
export function getGeminiTextModel(storage) {
  return readStore(GEMINI_TEXT_MODEL_STORAGE, storage) || DEFAULT_GEMINI_TEXT_MODEL;
}
export function hasGeminiKey(storage) {
  return getGeminiApiKey(storage).length > 10;
}
export function useGeminiEngine(storage) {
  const p = getAiProvider(storage);
  return hasGeminiKey(storage) && (p === 'gemini' || p === 'auto' || isChatOnlyProvider(p));
}
export function useGeminiText(storage) {
  if (!hasGeminiKey(storage)) return false;
  const tp = getAiTextProvider(storage);
  if (tp === 'gemini') return true;
  if (tp === 'codex') return false;
  if (isChatOnlyProvider(getAiProvider(storage))) return false;
  return useGeminiEngine(storage);
}
export function useGeminiImage(storage) {
  if (!hasGeminiKey(storage)) return false;
  const ip = getAiImageProvider(storage);
  if (ip === 'gemini') return true;
  if (ip === 'codex') return false;
  return useGeminiEngine(storage);
}

/**
 * Gemini(나노바나나3 등)가 image/jpeg 등으로 응답할 때 5E_image가 기대하는 PNG 데이터 URL로 변환한다.
 * 브라우저 DOM이 없는 Node 테스트 환경에서는 원본 데이터 URL을 그대로 돌려준다.
 */
export async function ensurePngDataUrl(dataUrl) {
  const raw = String(dataUrl || '');
  if (!raw || /^data:image\/png;base64,/i.test(raw)) return raw;
  if (typeof globalThis.Image !== 'function' || typeof globalThis.document?.createElement !== 'function') {
    return raw;
  }
  return new Promise((resolve) => {
    const img = new globalThis.Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) { resolve(raw); return; }
        const canvas = globalThis.document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const png = canvas.toDataURL('image/png');
        resolve(png && png.startsWith('data:image/png;base64,') ? png : raw);
      } catch {
        resolve(raw);
      }
    };
    img.onerror = () => resolve(raw);
    img.src = raw;
  });
}

function parseDataUrl(url) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(url || ''));
  if (!m) return null;
  return { mimeType: m[1].toLowerCase(), data: m[2].replace(/\s+/g, '') };
}

// 12-09: Gemini에 보낼 첨부 다듬기. PNG·JPEG·WEBP만 그대로 보내고(한도 안일 때), SVG·GIF 등은 PNG로 굽고,
// 너무 큰 그림(요청 한도 20MB)은 긴 변 GEMINI_ATTACHMENT_LONG_EDGE로 줄인다. DOM이 없는 곳(Node 검사)에서는 못 굽는 첨부를 뺀다.
export const GEMINI_ATTACHMENT_MAX_CHARS = 7_000_000;
export const GEMINI_ATTACHMENT_LONG_EDGE = 2048;
const GEMINI_INLINE_TYPES = /^data:image\/(png|jpeg|webp);base64,/i;
export async function toGeminiImage(attachment) {
  const raw = typeof attachment === 'string' ? attachment : attachment?.data;
  if (typeof raw !== 'string' || !/^data:image\//i.test(raw)) return null;
  if (GEMINI_INLINE_TYPES.test(raw) && raw.length <= GEMINI_ATTACHMENT_MAX_CHARS) return raw;
  if (typeof globalThis.Image !== 'function' || typeof globalThis.document?.createElement !== 'function') {
    return GEMINI_INLINE_TYPES.test(raw) ? raw : null;
  }
  try {
    const img = new globalThis.Image();
    img.src = raw;
    await img.decode();
    const w0 = img.naturalWidth || 800, h0 = img.naturalHeight || 600;
    const draw = (scale) => {
      const c = globalThis.document.createElement('canvas');
      c.width = Math.max(1, Math.floor(w0 * scale)); c.height = Math.max(1, Math.floor(h0 * scale));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return c;
    };
    const full = draw(1).toDataURL('image/png');
    if (full.length <= GEMINI_ATTACHMENT_MAX_CHARS) return full;
    const small = draw(Math.min(1, GEMINI_ATTACHMENT_LONG_EDGE / Math.max(w0, h0)));
    const png = small.toDataURL('image/png');
    return png.length <= GEMINI_ATTACHMENT_MAX_CHARS ? png : small.toDataURL('image/jpeg', 0.9);
  } catch {
    return GEMINI_INLINE_TYPES.test(raw) ? raw : null;
  }
}
export async function prepareGeminiAttachments(attachments = []) {
  const list = Array.isArray(attachments) ? attachments : [];
  return (await Promise.all(list.map(toGeminiImage))).filter(Boolean);
}

function buildParts(text, attachments = []) {
  const parts = [];
  for (const att of attachments) {
    const raw = typeof att === 'string' ? att : att?.data;
    const parsed = parseDataUrl(raw);
    if (parsed) parts.push({ inlineData: parsed });
  }
  if (text) parts.push({ text: String(text) });
  return parts;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(Object.assign(new Error('작업이 취소되었습니다.'), { name: 'AbortError' })); return; }
    const onAbort = () => { clearTimeout(t); reject(Object.assign(new Error('작업이 취소되었습니다.'), { name: 'AbortError' })); };
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Gemini 공식 API를 5E 엔진의 ai({ readText, generateImage, health }) 형태로 감싼다.
 * 429(사용량 한도) / 503 응답은 자동 백오프로 최대 3회까지 재시도한다.
 */
export function createGeminiEngineAi({
  apiKey = getGeminiApiKey(),
  textModel = getGeminiTextModel(),
  imageModel = getGeminiImageModel(),
  onCall = () => {},
  fetchImpl = globalThis.fetch,
  retryDelaysMs = [2000, 5000, 10000],
} = {}) {
  let chain = Promise.resolve();
  const health = {
    authRequired: false, offline: false, textDown: false, imageDown: false,
    textStreak: 0, imageStreak: 0, networkStreak: 0, deadlines: 0,
    failures: { auth: 0, network: 0, transport: 0, model: 0, other: 0 },
  };
  const note = (e) => { try { onCall(e); } catch { /* 무시 */ } };

  async function callGemini({ model, body, signal, kind }) {
    if (!apiKey) {
      health.authRequired = true;
      health.failures.auth++;
      throw Object.assign(new Error('Gemini API 키가 설정되지 않았습니다.'), { code: 'GEMINI_AUTH' });
    }
    const endpoint = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    let lastError;
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      if (signal?.aborted) throw Object.assign(new Error('작업이 취소되었습니다.'), { name: 'AbortError' });
      note({ kind, model, attempt: attempt + 1 });
      try {
        const res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        });
        if (res.ok) { health.networkStreak = 0; health.offline = false; return await res.json(); }
        const errText = await res.text().catch(() => '');
        if (res.status === 401 || res.status === 403) {
          health.authRequired = true;
          health.failures.auth++;
          throw Object.assign(new Error(`Gemini API 키 인증 오류(${res.status}): 키를 다시 확인해 주세요.`), { code: 'GEMINI_AUTH' });
        }
        if ((res.status === 429 || res.status === 503) && attempt < retryDelaysMs.length) {
          health.failures.transport++;
          const retryAfter = Number(res.headers?.get?.('retry-after') || 0);
          const waitMs = retryAfter > 0 ? Math.min(30000, retryAfter * 1000) : retryDelaysMs[attempt];
          await sleep(waitMs, signal);
          continue;
        }
        health.failures[res.status === 400 || res.status === 404 ? 'model' : 'transport']++;
        throw Object.assign(new Error(`Gemini 응답 오류(${res.status}): ${errText.slice(0, 160)}`), { code: `GEMINI_${res.status}` });
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        lastError = err;
        if (err?.code === 'GEMINI_AUTH' || /^GEMINI_40[04]$/.test(err?.code || '')) throw err;
        if (attempt < retryDelaysMs.length) {
          await sleep(retryDelaysMs[attempt], signal);
          continue;
        }
        // 12-09: 서버 응답 없이(연결 자체가) 연달아 실패하면 오프라인으로 본다 — 호출 쪽이 더 부르지 않고 대체로 넘긴다.
        if (!lastError?.code) {
          health.failures.network++;
          if (++health.networkStreak >= 2 || globalThis.navigator?.onLine === false) health.offline = true;
        }
        throw lastError;
      }
    }
    throw lastError || new Error('Gemini 요청에 실패했습니다.');
  }

  // history: 앞선 대화([{ role: 'user'|'model', parts }]) — 같은 스레드의 2턴째부터 맥락·첨부를 이어 준다.
  async function readText({ text, attachments = [], signal, history = [] } = {}) {
    const prior = Array.isArray(history) ? history : [];
    const atts = await prepareGeminiAttachments(attachments);
    const data = await callGemini({
      model: textModel || DEFAULT_GEMINI_TEXT_MODEL,
      body: { contents: [...prior, { role: 'user', parts: buildParts(text, atts) }] },
      signal,
      kind: 'text',
    });
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const out = parts.map((p) => p?.text || '').join('').trim();
    health.textStreak = 0;
    return out;
  }

  function generateImage({ text, attachments = [], signal } = {}) {
    const run = async () => {
      const atts = await prepareGeminiAttachments(attachments);
      const data = await callGemini({
        model: imageModel || DEFAULT_GEMINI_IMAGE_MODEL,
        body: {
          contents: [{ parts: buildParts(text, atts) }],
          generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
        },
        signal,
        kind: 'image',
      });
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p?.inlineData?.data);
      if (!imgPart) throw new Error('Gemini가 그림을 돌려주지 않았습니다.');
      const mime = imgPart.inlineData.mimeType || 'image/png';
      health.imageStreak = 0;
      const imageDataUrl = await ensurePngDataUrl(`data:${mime};base64,${imgPart.inlineData.data}`);
      return { imageDataUrl };
    };
    const next = chain.then(run, run);
    chain = next.catch(() => {});
    return next;
  }

  return { readText, generateImage, health, provider: 'gemini' };
}

// Gemini만 쓸 때(Codex 미설치·미로그인) 모델 선택이 멈추지 않도록 주는 호환 목록.
// 5E 코드가 적어 둔 모델 이름(gpt-6.1-sol, gpt-6-luna 등)을 그대로 통과시키기 위한 것이며 실제 요청은 Gemini 모델로 간다.
const GEMINI_COMPAT_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh']);
const GEMINI_COMPAT_MODELS = Object.freeze(['gpt-6.1-sol', 'gpt-6.2-sol', 'gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-astra']);
export function geminiCompatModelCatalog() {
  return {
    data: GEMINI_COMPAT_MODELS.map((model, i) => ({
      id: model, model, displayName: model, hidden: false, isDefault: i === 0,
      supportedReasoningEfforts: GEMINI_COMPAT_EFFORTS.map((reasoningEffort) => ({ reasoningEffort })),
      defaultReasoningEffort: 'medium', serviceTiers: [], defaultServiceTier: null, provider: 'gemini',
    })),
  };
}

export const GEMINI_THREAD_HISTORY_LIMIT = 20;
const GEMINI_THREAD_MESSAGE_LIMIT = 24;

/**
 * ai-panel.js가 쓰는 desktop 브리지(send · readImageText · onEvent · interrupt · status · models)를 감싼다.
 * Gemini 키가 켜져 있으면 대화·변환·생성·라벨 읽기 모두 Gemini(나노바나나3)로 보내고,
 * 꺼져 있으면 기존 desktop(Codex)으로 그대로 통과시킨다.
 * - 이미지 요청 판정은 purpose === 'image'만 본다(ephemeralRender는 글 요청에도 붙는다).
 * - 내보내는 이벤트에는 요청의 clientScope를 붙인다(createTaskBridge가 범위로 거른다).
 * - 같은 함수 참조를 돌려준다(ai-task-workspaces.js의 요청 합치기가 참조로 비교한다).
 */
export function wrapDesktopWithGemini(rawDesktop, { fetchImpl = globalThis.fetch, storage } = {}) {
  if (!rawDesktop && !useGeminiEngine(storage)) return rawDesktop;
  const listeners = new Set();
  const activeAborts = new Map(); // turnId → { ac, clientScope }
  const threads = new Map(); // threadId → contents(앞선 대화), 최근 사용 순
  const emit = (message) => {
    for (const fn of [...listeners]) {
      try { fn(message); } catch { /* 리스너 오류 무시 */ }
    }
  };
  const base = rawDesktop || {};
  const textOn = () => useGeminiText(storage);
  const imageOn = () => useGeminiImage(storage);
  const engine = () => createGeminiEngineAi({
    fetchImpl,
    apiKey: getGeminiApiKey(storage),
    textModel: getGeminiTextModel(storage),
    imageModel: getGeminiImageModel(storage),
  });
  const readThread = (threadId) => {
    const prior = threads.get(threadId);
    if (!prior) return [];
    threads.delete(threadId);
    threads.set(threadId, prior);
    return prior;
  };
  const writeThread = (threadId, contents) => {
    let kept = contents.slice(-GEMINI_THREAD_MESSAGE_LIMIT);
    while (kept.length && kept[0].role !== 'user') kept = kept.slice(1);
    threads.delete(threadId);
    threads.set(threadId, kept);
    while (threads.size > GEMINI_THREAD_HISTORY_LIMIT) threads.delete(threads.keys().next().value);
  };

  const custom = {
    onEvent: (cb) => {
      listeners.add(cb);
      const unsub = typeof base.onEvent === 'function' ? base.onEvent(cb) : null;
      return () => { listeners.delete(cb); try { unsub?.(); } catch {} };
    },
    readImageText: async (payload = {}) => {
      if (!textOn()) return base.readImageText?.(payload);
      const text = await engine().readText({ text: payload.text || '', attachments: payload.attachments || [] });
      return { text };
    },
    interrupt: async (binding = {}) => {
      const turnId = binding?.turnId;
      if (turnId) {
        if (activeAborts.has(turnId)) {
          activeAborts.get(turnId).ac.abort();
          activeAborts.delete(turnId);
          return { ok: true };
        }
        return typeof base.interrupt === 'function' ? base.interrupt(binding) : { ok: false };
      }
      // turnId 없이 부르면(전체 멈추기) 같은 범위의 진행 중 Gemini 요청을 모두 끊고 Codex 쪽에도 전한다.
      const scope = binding?.clientScope;
      let aborted = 0;
      for (const [id, entry] of [...activeAborts]) {
        if (scope !== undefined && (entry.clientScope || '') !== (scope || '')) continue;
        entry.ac.abort();
        activeAborts.delete(id);
        aborted++;
      }
      if (typeof base.interrupt === 'function') {
        try { return await base.interrupt(binding); } catch (error) { if (!aborted) throw error; }
      }
      return { ok: aborted > 0 };
    },
    status: async (payload) => {
      const call = () => (typeof base.status === 'function' ? base.status(payload) : null);
      if (!textOn()) return call();
      let current = null;
      try { current = await call(); } catch { current = null; }
      const st = current && typeof current === 'object' ? current : {};
      return {
        ...st,
        installed: true,
        server: st.server || 'gemini',
        provider: 'gemini',
        login: { ...(st.login || {}), installed: true, loggedIn: true },
      };
    },
    models: async (payload) => {
      const call = () => (typeof base.models === 'function' ? base.models(payload) : null);
      if (!textOn() && !imageOn()) return call();
      try {
        const result = await call();
        const list = Array.isArray(result) ? result : result?.data;
        if (Array.isArray(list) && list.length) return result;
      } catch { /* Codex가 없어도 Gemini로 진행 */ }
      return geminiCompatModelCatalog();
    },
    send: async (payload = {}) => {
      const isImage = payload.purpose === 'image';
      if (isImage ? !imageOn() : !textOn()) return base.send?.(payload);
      const turnId = `gemini-turn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const threadId = payload.conversationId || `gemini-thread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const clientScope = payload.clientScope;
      const out = (method, params) => emit(clientScope === undefined ? { method, params } : { method, params, clientScope });
      const ac = new AbortController();
      activeAborts.set(turnId, { ac, clientScope });
      const ai = engine();
      const itemId = `gemini-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      if (payload.resetConversation === true) threads.delete(threadId);
      queueMicrotask(async () => {
        try {
          if (isImage) {
            out('item/started', { turnId, threadId, item: { type: 'imageGeneration', id: itemId } });
            const res = await ai.generateImage({ text: payload.text || '', attachments: payload.attachments || [], signal: ac.signal });
            out('item/completed', { turnId, threadId, item: { type: 'imageGeneration', id: itemId, imageDataUrl: res.imageDataUrl } });
          } else {
            const history = payload.conversationId ? readThread(threadId) : [];
            const atts = await prepareGeminiAttachments(payload.attachments || []);
            const userTurn = { role: 'user', parts: buildParts(payload.text || '', atts) };
            const reply = await ai.readText({ text: payload.text || '', attachments: atts, signal: ac.signal, history });
            writeThread(threadId, [...history, userTurn, { role: 'model', parts: [{ text: reply }] }]);
            out('item/completed', { turnId, threadId, item: { type: 'agentMessage', id: itemId, text: reply } });
          }
          out('turn/completed', { turnId, threadId, turn: { id: turnId, status: 'completed' } });
        } catch (err) {
          const msg = err?.name === 'AbortError' ? '작업을 취소했습니다.' : (err?.message || String(err));
          out('error', { turnId, threadId, error: { message: msg } });
          out('turn/completed', { turnId, threadId, turn: { id: turnId, status: 'failed', error: { message: msg } } });
        } finally {
          activeAborts.delete(turnId);
        }
      });
      return { ok: true, threadId, turnId };
    },
  };

  const bound = new Map(); // prop → { fn, bound } — 같은 함수면 같은 참조를 돌려준다
  // Electron contextBridge가 원본 메서드를 동결한다. 원본을 Proxy 대상으로 쓰면
  // send 등을 다른 함수로 돌려주는 순간 예외가 난다. 열거용 객체만 따로 두고
  // 실제 속성은 최신 값과 this를 유지하도록 원본에서 읽는다.
  const facade = { ...base, ...custom };
  return new Proxy(facade, {
    get(_target, prop) {
      if (Object.hasOwn(custom, prop)) return custom[prop];
      const val = Reflect.get(base, prop, base);
      if (typeof val !== 'function') return val;
      const known = bound.get(prop);
      if (known && known.fn === val) return known.bound;
      const fn = val.bind(base);
      bound.set(prop, { fn: val, bound: fn });
      return fn;
    },
  });
}

// 같은 원래 연결에는 같은 래퍼를 돌려준다 — 작업 다리(createTaskBridge)·요청 합치기가 연결이 바뀌지 않았다고 보게 한다.
const wrappedDesktops = new WeakMap();
let wrappedWithoutDesktop = null;
export function geminiWrappedDesktop(rawDesktop) {
  if (!rawDesktop) {
    if (!useGeminiEngine() && !useGeminiText() && !useGeminiImage()) return rawDesktop;
    return (wrappedWithoutDesktop ||= wrapDesktopWithGemini({}));
  }
  if (typeof rawDesktop !== 'object' && typeof rawDesktop !== 'function') return rawDesktop;
  let wrapped = wrappedDesktops.get(rawDesktop);
  if (!wrapped) { wrapped = wrapDesktopWithGemini(rawDesktop); wrappedDesktops.set(rawDesktop, wrapped); }
  return wrapped;
}
