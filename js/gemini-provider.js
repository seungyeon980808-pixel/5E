// Gemini 공식 REST API(나노바나나3 등) 공급자 어댑터.
// js/ai-engines.js의 경계 계약 { readText, generateImage, health }를 그대로 구현한다.
// API 키는 브라우저 로컬 저장소에만 저장되며 generativelanguage.googleapis.com 외의 곳으로 전송되지 않는다.

export const AI_PROVIDER_STORAGE = '5e.ai.provider';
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

export function getAiProvider(storage) {
  const v = readStore(AI_PROVIDER_STORAGE, storage);
  return v === 'gemini' || v === 'codex' ? v : 'auto';
}
export function setAiProvider(provider, storage) {
  writeStore(AI_PROVIDER_STORAGE, provider === 'gemini' || provider === 'codex' ? provider : '', storage);
}
export function getGeminiApiKey(storage) {
  return readStore(GEMINI_API_KEY_STORAGE, storage);
}
export function setGeminiApiKey(apiKey, storage) {
  writeStore(GEMINI_API_KEY_STORAGE, apiKey, storage);
}
export function getGeminiImageModel(storage) {
  return readStore(GEMINI_IMAGE_MODEL_STORAGE, storage) || DEFAULT_GEMINI_IMAGE_MODEL;
}
export function setGeminiImageModel(model, storage) {
  writeStore(GEMINI_IMAGE_MODEL_STORAGE, model, storage);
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
      return { imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}` };
    };
    const next = chain.then(run, run);
    chain = next.catch(() => {});
    return next;
  }

  return { readText, generateImage, health, provider: 'gemini' };
}
