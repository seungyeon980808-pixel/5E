// 근거 검색 창구: 묶음 SHA-256 확인, 준비 전·후 답, 1분 제한, 출처·크기 거절, 실제 묶음으로 검색(있을 때만).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createEvidenceService, handleEvidenceRequest } = require('./evidence-routes.cjs');
const { ensureArchive } = require('../../desktop/exampool-evidence.cjs');

function serve(handler) {
  return new Promise(resolve => { const server = http.createServer(handler); server.listen(0, '127.0.0.1', () => resolve(server)); });
}

test('the service answers "not ready" before the archive, then real results, and rate-limits each caller', async () => {
  let release;
  const service = createEvidenceService({ env: { FIVE_E_EVIDENCE_ARCHIVE_URL: 'https://example.invalid/a', FIVE_E_EVIDENCE_ARCHIVE_SHA256: 'a'.repeat(64) },
    ensureArchive: () => new Promise(resolve => { release = resolve; }), search: async request => ({ available: true, kind: request.kind, results: [{ ref: 'ev-1' }] }), perMinute: 3 });
  const preparing = service.prepare();
  const early = await service.query({ kind: 'past', terms: ['광합성'] }, 'a');
  assert.equal(early.body.available, false); assert.match(early.body.warning, /준비/);
  release(); await preparing;
  assert.equal(service.state.status, 'ready');
  assert.equal((await service.query({ kind: 'past', terms: ['광합성'] }, 'a')).body.available, true);
  assert.equal((await service.query({ kind: 'past', terms: ['광합성'] }, 'a')).status, 200);
  assert.equal((await service.query({ kind: 'past', terms: ['광합성'] }, 'a')).status, 429);
  assert.equal((await service.query({ kind: 'past', terms: ['광합성'] }, 'b')).status, 200, '다른 곳은 따로 센다');
  const unconfigured = createEvidenceService({ env: {} });
  await unconfigured.prepare();
  assert.equal(unconfigured.state.status, 'unconfigured');
  assert.match((await unconfigured.query({ kind: 'past', terms: ['x'] })).body.warning, /준비되지/);
});

test('the HTTP route rejects other origins, missing headers and large bodies, and allows the web editor origin', async t => {
  const service = createEvidenceService({ env: {}, search: async () => ({ available: true, results: [] }) });
  service.state.status = 'ready';
  const server = await serve((req, res) => handleEvidenceRequest(req, res, service, { allowedOrigins: ['https://www.5e.ai.kr'] }));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/evidence-search`;
  const post = (body, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-5E-Request': '1', ...headers }, body });
  assert.equal((await post('{"kind":"past","terms":["a"]}')).status, 200, '설치판(출처 없음)');
  assert.equal((await post('{"kind":"past","terms":["a"]}', { Origin: 'https://www.5e.ai.kr' })).status, 200);
  assert.equal((await post('{"kind":"past","terms":["a"]}', { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('{"kind":"past"}', { 'X-5E-Request': '0' })).status, 400);
  assert.equal((await post(JSON.stringify({ kind: 'past', terms: ['a'], pad: 'x'.repeat(9000) }))).status, 413);
});

test('ensureArchive refuses an archive whose SHA-256 does not match and never unpacks it', async t => {
  const bytes = Buffer.from('not the archive');
  const server = await serve((req, res) => { res.writeHead(200); res.end(bytes); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '5e-evidence-test-'));
  await assert.rejects(ensureArchive({ url: `http://127.0.0.1:${server.address().port}/x`, sha256: 'b'.repeat(64), dir, env: {} }), /SHA-256/);
  assert.deepEqual(fs.readdirSync(dir).filter(name => !name.startsWith('unpack-')), []);
  assert.deepEqual((await ensureArchive({ url: '', sha256: '' })).available, false);
});

test('ensureArchive unpacks a verified archive, adds a pymupdf stand-in when needed and runs the search tool', async t => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), '5e-evidence-pack-'));
  fs.mkdirSync(path.join(work, 'scripts'));
  fs.writeFileSync(path.join(work, 'evidence-db.sqlite'), '');
  fs.writeFileSync(path.join(work, 'scripts', 'search_evidence.py'), 'import json,sys\nimport pymupdf\nprint(json.dumps({"results":[],"availability":"available"}))\n');
  const archive = path.join(work, 'bundle.tar.gz');
  execFileSync('tar', ['-czf', archive, '-C', work, 'evidence-db.sqlite', 'scripts']);
  const bytes = fs.readFileSync(archive);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const server = await serve((req, res) => { res.writeHead(200); res.end(bytes); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const env = {};
  const ready = await ensureArchive({ url: `http://127.0.0.1:${server.address().port}/bundle`, sha256, dir: path.join(work, 'out'), env });
  assert.equal(ready.available, true);
  assert.equal(env.FIVE_E_EVIDENCE_DB, ready.db);
  assert.ok(fs.existsSync(env.FIVE_E_EVIDENCE_TOOL));
});

const REAL = process.env.FIVE_E_EVIDENCE_TEST_ARCHIVE;
test('real archive: a past-exam search returns compact results without local file paths', { skip: !REAL && 'FIVE_E_EVIDENCE_TEST_ARCHIVE가 없으면 건너뜀' }, async t => {
  const bytes = fs.readFileSync(REAL);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const server = await serve((req, res) => { res.writeHead(200); res.end(bytes); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const env = {};
  const service = createEvidenceService({ env: { ...env, FIVE_E_EVIDENCE_ARCHIVE_URL: `http://127.0.0.1:${server.address().port}/real`, FIVE_E_EVIDENCE_ARCHIVE_SHA256: sha256 } });
  await service.prepare();
  assert.equal(service.state.status, 'ready', service.state.error);
  const result = await service.query({ kind: 'past', terms: ['광합성', '산소'], sentence: '광합성 산소 발생' });
  assert.equal(result.body.available, true);
  assert.ok(result.body.results.length > 0);
  assert.doesNotMatch(JSON.stringify(result.body), /\/Users\//, '이 맥의 파일 경로가 밖으로 나가지 않는다');
});

test('by default one address may ask 120 times a minute (a school shares one address), then waits', async () => {
  let t = 0;
  const service = createEvidenceService({ env: {}, search: async () => ({ available: true, results: [] }), now: () => t });
  service.state.status = 'ready';
  for (let i = 0; i < 120; i++) assert.equal((await service.query({ kind: 'past', terms: ['a'] }, 'school')).status, 200, `${i + 1}번째`);
  assert.equal((await service.query({ kind: 'past', terms: ['a'] }, 'school')).status, 429);
  t = 60001;
  assert.equal((await service.query({ kind: 'past', terms: ['a'] }, 'school')).status, 200, '1분이 지나면 다시');
});
