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

function notifyProviderChanged() {
  try { globalThis.window?.dispatchEvent?.(new CustomEvent('5e:ai-provider-changed')); } catch {}
}

export function getAiProvider(storage) {
  const v = readStore(AI_PROVIDER_STORAGE, storage);
  return v === 'gemini' || v === 'codex' ? v : 'auto';
}
export function setAiProvider(provider, storage) {
  writeStore(AI_PROVIDER_STORAGE, provider === 'gemini' || provider === 'codex' ? provider : '', storage);
  notifyProviderChanged();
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
  return hasGeminiKey(storage) && (p === 'gemini' || p === 'auto');
}
export function useGeminiText(storage) {
  if (!hasGeminiKey(storage)) return false;
  const tp = getAiTextProvider(storage);
  if (tp === 'gemini') return true;
  if (tp === 'codex') return false;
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
    textStreak: 0, imageStreak: 0, deadlines: 0,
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
        if (res.ok) return await res.json();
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
        health.failures.network++;
        throw lastError;
      }
    }
    throw lastError || new Error('Gemini 요청에 실패했습니다.');
  }

  async function readText({ text, attachments = [], signal } = {}) {
    const data = await callGemini({
      model: textModel || DEFAULT_GEMINI_TEXT_MODEL,
      body: { contents: [{ parts: buildParts(text, attachments) }] },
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
      const data = await callGemini({
        model: imageModel || DEFAULT_GEMINI_IMAGE_MODEL,
        body: {
          contents: [{ parts: buildParts(text, attachments) }],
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

/**
 * ai-panel.js가 쓰는 desktop 브리지(send · readImageText · onEvent · interrupt)를 감싼다.
 * Gemini 키가 켜져 있으면 대화·변환·생성·라벨 읽기 모두 Gemini(나노바나나3)로 보내고,
 * 꺼져 있으면 기존 desktop(Codex)으로 그대로 통과시킨다.
 */
export function wrapDesktopWithGemini(rawDesktop, { fetchImpl = globalThis.fetch } = {}) {
  if (!rawDesktop && !useGeminiEngine()) return rawDesktop;
  const listeners = new Set();
  const activeAborts = new Map();
  const emit = (message) => {
    for (const fn of [...listeners]) {
      try { fn(message); } catch { /* 리스너 오류 무시 */ }
    }
  };
  const base = rawDesktop || {};
  return new Proxy(base, {
    get(target, prop, receiver) {
      if (prop === 'onEvent') {
        return (cb) => {
          listeners.add(cb);
          const unsub = typeof target.onEvent === 'function' ? target.onEvent(cb) : null;
          return () => { listeners.delete(cb); try { unsub?.(); } catch {} };
        };
      }
      if (prop === 'readImageText') {
        return async (payload = {}) => {
          if (!useGeminiText()) return target.readImageText?.(payload);
          const ai = createGeminiEngineAi({ fetchImpl });
          const text = await ai.readText({ text: payload.text || '', attachments: payload.attachments || [] });
          return { text };
        };
      }
      if (prop === 'interrupt') {
        return async (binding = {}) => {
          const turnId = binding?.turnId;
          if (turnId && activeAborts.has(turnId)) {
            activeAborts.get(turnId).abort();
            activeAborts.delete(turnId);
            return { ok: true };
          }
          return typeof target.interrupt === 'function' ? target.interrupt(binding) : { ok: false };
        };
      }
      if (prop === 'send') {
        return async (payload = {}) => {
          const isImage = payload.purpose === 'image' || payload.ephemeralRender === true;
          if (isImage ? !useGeminiImage() : !useGeminiText()) return target.send?.(payload);
          const turnId = `gemini-turn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const threadId = payload.conversationId || `gemini-thread-${Date.now()}`;
          const ac = new AbortController();
          activeAborts.set(turnId, ac);
          const ai = createGeminiEngineAi({ fetchImpl });
          const itemId = `gemini-item-${Date.now()}`;
          queueMicrotask(async () => {
            try {
              if (isImage) {
                emit({ method: 'item/started', params: { turnId, threadId, item: { type: 'imageGeneration', id: itemId } } });
                const res = await ai.generateImage({ text: payload.text || '', attachments: payload.attachments || [], signal: ac.signal });
                emit({ method: 'item/completed', params: { turnId, threadId, item: { type: 'imageGeneration', id: itemId, imageDataUrl: res.imageDataUrl } } });
              } else {
                const reply = await ai.readText({ text: payload.text || '', attachments: payload.attachments || [], signal: ac.signal });
                emit({ method: 'item/completed', params: { turnId, threadId, item: { type: 'agentMessage', id: itemId, text: reply } } });
              }
              emit({ method: 'turn/completed', params: { turnId, threadId, turn: { id: turnId, status: 'completed' } } });
            } catch (err) {
              const msg = err?.name === 'AbortError' ? '작업을 취소했습니다.' : (err?.message || String(err));
              emit({ method: 'error', params: { turnId, threadId, error: { message: msg } } });
              emit({ method: 'turn/completed', params: { turnId, threadId, turn: { id: turnId, status: 'failed', error: { message: msg } } } });
            } finally {
              activeAborts.delete(turnId);
            }
          });
          return { ok: true, threadId, turnId };
        };
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });
}
