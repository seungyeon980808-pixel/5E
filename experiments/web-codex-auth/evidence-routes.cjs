'use strict';
// 출제 근거 검색 창구(11-29). 근거 DB는 이 서버만 가진다(비공개 묶음을 시작할 때 받아 푼다).
// 웹(로그인한 다리)·설치판·이 맥 로컬 서버가 여기에 검색을 묻고 결과 조각만 받는다. DB 파일은 내보내지 않는다.
const evidence = require('../../desktop/exampool-evidence.cjs');

const MAX_BODY = 8 * 1024;
const WINDOW_MS = 60_000;

function createEvidenceService({ env = process.env, search = evidence.search, ensureArchive = evidence.ensureArchive, perMinute = 120, now = Date.now, log = () => {} } = {}) {
  const state = { status: 'idle', error: null, readyAt: null };
  const hits = new Map();
  async function prepare() {
    if (!env.FIVE_E_EVIDENCE_ARCHIVE_URL) { state.status = 'unconfigured'; return state; }
    state.status = 'loading';
    try {
      await ensureArchive({ url: env.FIVE_E_EVIDENCE_ARCHIVE_URL, sha256: env.FIVE_E_EVIDENCE_ARCHIVE_SHA256, env, log });
      state.status = 'ready'; state.readyAt = new Date(now()).toISOString(); state.error = null;
    } catch (error) {
      state.status = 'failed'; state.error = String(error?.message || error).slice(0, 200);
      log({ event: 'evidence-archive-failed', message: state.error });
    }
    return state;
  }
  function limited(key) {
    const t = now();
    const list = (hits.get(key) || []).filter(at => t - at < WINDOW_MS);
    if (list.length >= perMinute) { hits.set(key, list); return true; }
    list.push(t); hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || t - v.at(-1) > WINDOW_MS) hits.delete(k);
    return false;
  }
  async function query(request, key = 'anonymous') {
    if (limited(key)) return { status: 429, body: { error: '근거 검색 요청이 너무 잦습니다. 1분 뒤 다시 시도해 주세요.' } };
    if (state.status === 'loading') return { status: 200, body: { available: false, kind: request?.kind, results: [], warning: '근거 DB를 준비하고 있습니다(서버가 막 깨어났습니다). 1분쯤 뒤 다시 물어 주세요. 근거는 미확보로 남습니다.' } };
    if (state.status !== 'ready') return { status: 200, body: { available: false, kind: request?.kind, results: [], warning: '이 서버에 근거 DB가 아직 준비되지 않았습니다. 근거는 미확보로 남습니다.' } };
    try { return { status: 200, body: await search(request, { env, remote: false }) }; }
    catch (error) { return { status: 400, body: { error: String(error?.message || error).slice(0, 200) } }; }
  }
  return { prepare, query, state, available: () => state.status === 'ready' };
}

// 프록시에서 바로 받는 공개 창구: 로그인 없이(설치판도 물을 수 있게) 받되, 한 곳(주소)에서 1분에 120번까지만. 학교 한 주소를 여러 교사가 함께 쓴다(11-29, 30→120).
async function handleEvidenceRequest(req, res, service, { allowedOrigins = [] } = {}) {
  const reply = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
  const origin = req.headers.origin;
  if (origin) {
    if (!allowedOrigins.includes(origin)) return reply(403, { error: 'Origin rejected' });
    res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-5E-Request');
      res.writeHead(204); return res.end();
    }
  }
  if (req.method !== 'POST' || req.headers['x-5e-request'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/json')) return reply(400, { error: 'Request rejected' });
  if (Number(req.headers['content-length']) > MAX_BODY) { req.resume(); return reply(413, { error: 'Request too large' }); }
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > MAX_BODY) return reply(413, { error: 'Request too large' }); chunks.push(chunk); }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reply(400, { error: 'Invalid JSON' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { error: 'Invalid request' });
  const request = { kind: body.kind, terms: body.terms, query: body.query, sentence: body.sentence, limit: body.limit, edition: body.edition };
  const key = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anonymous').split(',')[0].trim();
  const result = await service.query(request, key);
  return reply(result.status, result.body);
}

module.exports = { createEvidenceService, handleEvidenceRequest };
