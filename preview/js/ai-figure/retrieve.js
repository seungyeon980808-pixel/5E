// 그림 엔진(1.8.0) 검색: 요청 → 비슷한 기출 그림 3장.
// 원본 image_generator pipeline/lib.cjs(classify·retrieve·parseJson·tags)를 「점수 매기기(AI 없음)」와 「AI 고르기」로 나눴다.
// 색인은 앱에 실린 assets/ai-figure/(tags.jsonl·tags-hak.jsonl·taxonomy.json)을 fetch로 읽는다(data/ai-figure/build-index.mjs).
import { classifyPrompt, pickReferencesPrompt } from './prompt.js';

export const HAK_PENALTY = 0.5;        // 같은 점수면 평가원 그림 우선
export const CANDIDATE_LIMIT = 24;     // AI에게 보여 줄 후보 수
export const PICK_COUNT = 3;           // 참고 그림 수
export const DEFAULT_INDEX_BASE = new URL('../../assets/ai-figure/', import.meta.url).href;

/** AI 응답에서 JSON 하나를 꺼낸다(코드 펜스·앞뒤 설명 글 허용). 꺼내지 못하면 오류. */
export function parseJson(text) {
  const t = String(text ?? '').replace(/```(json)?/gu, '');
  const s = Math.min(...['{', '['].map((c) => { const i = t.indexOf(c); return i < 0 ? 1e9 : i; }));
  const e = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (s === 1e9 || e < s) throw new SyntaxError('AI 응답에서 JSON을 찾지 못했습니다.');
  return JSON.parse(t.slice(s, e + 1));
}

/** parseJson과 같지만 실패하면 null. */
export function tryParseJson(text) {
  try { return parseJson(text); } catch { return null; }
}

/** 색인 한 파일(jsonl) → 꼬리표 배열. 깨진 줄은 건너뛰고, 줄마다 src('kice'|'hak')를 붙인다. */
export function parseTagLines(text, src) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    try { const j = JSON.parse(line); if (j && typeof j.id === 'string') out.push({ ...j, src }); } catch { /* 깨진 줄 무시 */ }
  }
  return out;
}

const indexCache = new Map();
/**
 * 검색 색인 불러오기(처음 한 번, 이후 캐시).
 * @returns {Promise<{ taxonomy: { types: string[], styles: string[] }, tags: object[], byId: Map<string, object> }>}
 */
export function loadFigureIndex({ fetch: fetchImpl = globalThis.fetch, base = DEFAULT_INDEX_BASE, includeHak = true } = {}) {
  const key = `${base}|${includeHak}`;
  if (indexCache.has(key)) return indexCache.get(key);
  const get = async (name, kind) => {
    const res = await fetchImpl(new URL(name, base).href);
    if (!res.ok) throw new Error(`그림 검색 색인을 불러오지 못했습니다(${res.status}): ${name}`);
    return kind === 'json' ? res.json() : res.text();
  };
  const loading = (async () => {
    const [taxonomy, kice, hak] = await Promise.all([
      get('taxonomy.json', 'json'),
      get('tags.jsonl', 'text'),
      includeHak ? get('tags-hak.jsonl', 'text').catch(() => '') : '',
    ]);
    return makeIndex({ taxonomy, tags: parseTagLines(kice, 'kice').concat(parseTagLines(hak, 'hak')) });
  })();
  indexCache.set(key, loading);
  loading.catch(() => indexCache.delete(key));   // 실패는 캐시하지 않음(다음에 다시 시도)
  return loading;
}

/** 이미 가진 자료로 색인 객체 만들기(검사·미리 읽은 자료용). */
export function makeIndex({ taxonomy = { types: [], styles: [] }, tags = [] } = {}) {
  return { taxonomy, tags, byId: new Map(tags.map((t) => [t.id, t])) };
}

const subjectGroup = (s) => String(s || '').replace(/[ⅠⅡ]/gu, '');
const itemOf = (id) => String(id).replace(/-\d+$/u, '');

/** 꼬리표 한 줄의 점수(AI 없음): 종류 순위·과목·검색어 겹침·연도·학평 감점. */
export function scoreTag(tag, classification) {
  const c = classification || {};
  // 실험(B-7 styleScore): 분류에 style이 있으면 화풍 일치 +3, 요청이 사진·위성이 아닌데 사진·영상 참고면 −5. style이 없으면 지금과 같다.
  let styleAdj = 0;
  if (c.style) { if (tag.style === c.style) styleAdj += 3; if (tag.style === '사진·영상' && !c.wantsPhoto) styleAdj -= 5; }
  const keywords = (c.keywords || []).map(String);
  let s = 0;
  const ti = (c.types || []).indexOf(tag.type); if (ti >= 0) s += 6 - ti * 2;
  if (c.subject) { if (tag.subject === c.subject) s += 2; else if (subjectGroup(tag.subject) === subjectGroup(c.subject)) s += 1; }
  const hay = (tag.tags || []).join(' ') + ' ' + (tag.desc || '');
  for (const k of keywords) if (k && hay.includes(k)) s += 1.5;
  s += ((Number(tag.year) || 2015) - 2015) * 0.02; // 최근 화풍을 조금 우대
  if (tag.src === 'hak') s -= HAK_PENALTY;
  return s + styleAdj;
}

// 일반 생성만 적용. 주제어가 겹쳐도 표현 방법이 다르면 구도 참고에서 제외한다.
const motifs = [
  [/경사면|빗면/u, /경사면|빗면|경사로/u],
  [/공[·과 ]*막대|볼[ ·-]*스틱/u, /공[ ·과]*막대|구슬|구와 막대|구 모형|원자 모형|분자 모형|분자모형/u],
  [/시냅스/u, /시냅스|신경 전달 물질|신경전달물질/u],
  [/심장/u, /심장|심실|심방/u],
  [/감수 분열/u, /감수 분열|감수분열/u],
  [/수상 치환/u, /수상 치환|수상치환|기체.*모으/u],
];

export function printCandidates(tags, classification, request, exclude = []) {
  const motif = motifs.find(([re]) => re.test(request))?.[1];
  const blocked = new Set(exclude);
  const scored = [];
  for (const t of tags) {
    if (blocked.has(itemOf(t.id)) || (/사진|영상/u.test(t.style) && !/사진|영상/u.test(request))) continue;
    const desc = (t.tags || []).join(' ') + ' ' + (t.desc || '');
    if (motif && !motif.test(desc)) continue;
    if (/공[·과 ]*막대/u.test(request) && /구조식/u.test(desc)) continue;
    if (/시냅스/u.test(request) && /거리|눈금|전도 속도/u.test(t.desc)) continue;
    if (!motif && classification.types?.length && !classification.types.includes(t.type)) continue;
    const overlap = (t.tags || []).filter(k => k.length > 1 && request.includes(k)).length;
    const s = scoreTag(t, classification) + 2*overlap + (t.src === 'kice' ? 4 : 0);
    if (s > 0) scored.push({ t, s });
  }
  scored.sort((a,b) => b.s - a.s);
  const seen = new Set(), subjects = new Set();
  return scored.filter(({t}) => {
    const id = itemOf(t.id), signature = (t.tags || []).slice().sort().join('|');
    if (seen.has(id) || (signature && subjects.has(signature))) return false;
    seen.add(id);
    subjects.add(signature);
    return true;
  }).slice(0, CANDIDATE_LIMIT);
}

/** 점수 상위 후보(같은 문항은 exclude로 뺌). 안정 정렬이라 같은 점수는 색인 순서(평가원 먼저). */
export function scoreCandidates(tags, classification, { exclude = [], limit = CANDIDATE_LIMIT } = {}) {
  const ex = new Set(exclude);
  return tags.filter((t) => !ex.has(itemOf(t.id)))
    .map((t) => ({ t, s: scoreTag(t, classification) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit);
}

/** AI가 고른 id를 후보 안의 것만 남기고, 모자라면 점수 순으로 채운다. */
export function fillPicks(aiPicks, scored, count = PICK_COUNT) {
  const ids = new Set(scored.map((x) => x.t.id));
  const picks = [];
  for (const id of Array.isArray(aiPicks) ? aiPicks : []) if (ids.has(id) && !picks.includes(id) && picks.length < count) picks.push(id);
  for (const x of scored) { if (picks.length >= count) break; if (!picks.includes(x.t.id)) picks.push(x.t.id); }
  return picks;
}

/** AI 없이 요청 글에서 검색어를 대강 뽑는다(분류 AI가 실패했을 때의 대체값, 원본 image_generator retrieve.cjs roughClassify). */
export function roughClassify(request, subject = '') {
  const words = String(request || '').split(/[\s,.·()「」'"]+/u).map((w) => w.replace(/(을|를|이|가|은|는|의|에|와|과|로|으로|에서)$/u, '')).filter((w) => w.length >= 2);
  return { subject: subject || '', types: [], keywords: [...new Set(words)].slice(0, 8), fallback: true };
}

/** 요청 → 검색 조건. AI가 답을 못 주거나 JSON이 깨지면 요청 낱말로 대강 분류해 이어 간다(원본과 같게 — 참고 그림을 버리지 않음). */
export async function classify({ request, index, readText, subject = '', styleScore = false }) {
  let parsed = null;
  try { parsed = tryParseJson(await readText(classifyPrompt({ request, types: index.taxonomy.types || [], styles: styleScore ? index.taxonomy.styles || [] : null }))); }
  catch (error) { if (error?.name === 'AbortError') throw error; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return roughClassify(request, subject);
  const c = parsed;
  const out = { subject: c.subject || subject || '', types: Array.isArray(c.types) ? c.types : [], keywords: Array.isArray(c.keywords) ? c.keywords : [] };
  if (styleScore && typeof c.style === 'string' && c.style) { out.style = c.style; out.wantsPhoto = /사진|위성|영상|관측/u.test(request); }
  return out;
}

/**
 * 요청 → 참고 그림 3장. readText(prompt) => Promise<string>는 엔진이 넣어 준다(재시도·취소 포함).
 * 고르기 AI가 실패해도 점수 순으로 채워 돌려준다.
 */
// 실험(exp/1122-figure-tuning): classifyMode 'keyword'면 분류 AI 없이 요청 낱말로, aiPick false면 고르기 AI 없이 점수 순으로. 기본값은 지금과 같다.
// classification: 구체화가 이미 낸 검색 조건(R6 classifyMode 'expand') — 있으면 분류 AI를 부르지 않는다.
export async function retrieve({ request, index, readText, exclude = [], subject = '', classifyMode = 'ai', aiPick = true, styleScore = false, classification = null, printRequest = null }) {
  const c = classification || (classifyMode === 'keyword' ? roughClassify(request, subject) : await classify({ request, index, readText, subject, styleScore }));
  const scored = printRequest ? printCandidates(index.tags, c, printRequest, exclude) : scoreCandidates(index.tags, c, { exclude });
  if (!scored.length) return { classify: c, picks: [], candidates: [] };
  let aiPicks = [];
  if (aiPick) {
    try { aiPicks = tryParseJson(await readText(pickReferencesPrompt({ request, candidates: scored.map((x) => x.t) }))) || []; }
    catch (error) { if (error?.name === 'AbortError') throw error; }
  }
  return { classify: c, picks: fillPicks(aiPicks, scored), candidates: scored.map((x) => ({ id: x.t.id, s: +x.s.toFixed(2), src: x.t.src })) };
}
