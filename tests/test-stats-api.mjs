import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { createStats } from '../cloudflare/stats/api.mjs';
import { googleAdmin } from '../cloudflare/stats/google.mjs';
import { route } from '../cloudflare/stats/index.mjs';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
function open(t, sql) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec(sql);
  const bind = (statement, values) => ({
    all: async () => ({ results: raw.prepare(statement).all(...values) }),
    run: () => raw.prepare(statement).run(...values),
  });
  return { raw, prepare: statement => ({ bind: (...values) => bind(statement, values) }), batch: async list => list.map(item => item.run()) };
}

function setup(t) {
  const db = open(t, source('cloudflare/stats/migrations/0001_counts.sql'));
  const web = open(t, 'CREATE TABLE daily_visitors(day TEXT, visitor_hash TEXT, PRIMARY KEY(day, visitor_hash))');
  const desktop = open(t, 'CREATE TABLE daily_installations(day TEXT, fingerprint TEXT, PRIMARY KEY(day, fingerprint))');
  const bugs = open(t, source('bug/schema.sql'));
  const reviews = open(t, source('cloudflare/reviews/migrations/0001_reviews.sql'));
  const adminToken = crypto.randomUUID();
  const state = { allowed: true, now: Date.parse('2026-12-24T06:30:00Z') };
  const handle = createStats({ db, web, desktop, bugs, reviews, clock: () => state.now,
    admin: async request => (request.headers.get('Authorization') === `Bearer ${adminToken}` ? 200 : 401),
    limiter: { limit: async () => ({ success: state.allowed }) } });
  const send = (body, headers = { 'X-5E-Desktop': '1' }) => handle(new Request('https://stats.example.org/api/stats', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), 'a');
  const summary = async (days = 30, key = adminToken) => handle(new Request(`https://stats.example.org/api/admin/summary?days=${days}`,
    { headers: { Authorization: 'Bearer ' + key } }), 'a');
  return { db, web, desktop, state, send, summary, read: async days => (await summary(days)).json() };
}
const editor = extra => ({ source: 'desktop', os: 'win', version: '1.8.1', ...extra });

test('로그인하지 않으면 통계를 볼 수 없다', async t => {
  const { summary } = setup(t);
  assert.equal((await summary(30, 'x')).status, 401);
  assert.equal((await summary(30, '')).status, 401);
  assert.equal((await summary(31)).status, 400);
  assert.equal((await summary(30)).status, 200);
});

test('구글이 서명한 허용 계정의 로그인만 통과한다', async () => {
  const [{ privateKey, publicKey }, stranger] = await Promise.all([generateKeyPair('RS256'), generateKeyPair('RS256')]);
  const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), alg: 'RS256' }] });
  const email = 'owner@example.org', clientId = 'client';
  const now = Math.floor(Date.now() / 1000);
  const check = async ({ key = privateKey, aud = clientId, iss = 'https://accounts.google.com', iat = now, exp = now + 600, ...claims } = {}, settings = {}) => {
    const token = await new SignJWT({ email, email_verified: true, sub: '1', iss, aud, iat, exp, ...claims }).setProtectedHeader({ alg: 'RS256' }).sign(key);
    return googleAdmin(new Request('https://stats.example.org', { headers: { Authorization: 'Bearer ' + token } }), { clientId, email, keys, ...settings });
  };
  assert.equal(await check(), 200);
  assert.equal(await check({ email: 'Owner@Example.org' }), 200);
  assert.equal(await check({ email: 'other@example.org' }), 403);
  for (const bad of [{ key: stranger.privateKey }, { aud: 'other' }, { iss: 'https://example.org' }, { email_verified: false },
    { iat: now - 1200, exp: now - 600 }, { iat: now - 7200 }]) assert.equal(await check(bad), 401, JSON.stringify(Object.keys(bad)));
  assert.equal(await googleAdmin(new Request('https://stats.example.org'), { clientId, email, keys }), 401);
  assert.equal(await check({}, { email: undefined }), 503);
});

test('후기 삭제와 되돌리기는 로그인한 관리자만 할 수 있다', async t => {
  const raw = open(t, source('cloudflare/reviews/migrations/0001_reviews.sql')).raw;
  const statement = (sql, values) => ({ all: async () => ({ results: raw.prepare(sql).all(...values) }),
    run: async () => ({ meta: { changes: Number(raw.prepare(sql).run(...values).changes) } }) });
  const REVIEWS = { prepare: sql => ({ ...statement(sql, []), bind: (...values) => statement(sql, values) }) };
  const id = crypto.randomUUID(), origin = 'https://stats.example.org';
  raw.prepare("INSERT INTO reviews(id,text,nick,edu,subject,created_at) VALUES (?,'후기','','','',1)").run(id);
  const call = (method, path, status) => route(new Request(origin + path, { method, headers: { Origin: origin, Authorization: 'Bearer x' } }), { REVIEWS }, async () => status);
  const shown = async () => (await (await call('GET', '/api/reviews', 401)).json()).reviews.length;
  for (const status of [401, 403]) assert.equal((await call('DELETE', '/api/reviews/' + id, status)).status, status);
  assert.equal((await call('POST', '/api/reviews', 200)).status, 405);
  assert.equal(await shown(), 1);
  assert.equal((await call('DELETE', '/api/reviews/' + id, 200)).status, 200);
  assert.equal(await shown(), 0);
  assert.equal((await call('POST', '/api/reviews/' + id + '/restore', 200)).status, 200);
  assert.equal(await shown(), 1);
});

test('정해 둔 이름과 숫자 말고는 받지 않고, 하나라도 섞이면 아무것도 기록하지 않는다', async t => {
  const { send, db } = setup(t);
  const good = { feature: 'image', outcome: 'ok', time: 3 };
  for (const body of [null, [], {}, editor(), editor({ active: true, file: '시험지.5e' }), editor({ active: true, version: '1.8.1 홍길동' }),
    editor({ spots: { 'x/y': 1 } }), editor({ spots: { select: 1.5 } }), editor({ spots: { select: 9999 } }),
    editor({ results: [good, { ...good, text: '문제' }] }), editor({ results: [{ ...good, outcome: 'fail' }] }),
    editor({ results: [{ ...good, outcome: 'fail', reason: '홍길동.hwp를 열 수 없음' }] }), editor({ results: [{ ...good, time: 99 }] }),
    { source: 'page', reach: ['top'] }]) assert.equal((await send(body)).status, 400, JSON.stringify(body));
  const officialSite = { Origin: 'https://www.5e.ai.kr' };
  assert.equal((await send({ source: 'page', reach: ['top', 'top'] }, officialSite)).status, 400);
  assert.equal((await send(editor({ active: true }), officialSite)).status, 400);
  assert.equal((await send({ source: 'page', reach: ['top'] }, { Origin: 'https://other.example.org' })).status, 403);
  assert.equal((await send(editor({ active: true }), {})).status, 403);
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM counts').get().n, 0);
});

test('요청 제한에 걸리면 기록하지 않는다', async t => {
  const { send, state, db } = setup(t);
  state.allowed = false;
  assert.equal((await send(editor({ active: true }))).status, 429);
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM counts').get().n, 0);
});

test('기능 결과를 성공률·걸린 시간·이유로 모으고 5보다 작은 수는 숨긴다', async t => {
  const { send, read } = setup(t);
  const results = [
    ...Array.from({ length: 12 }, () => ({ feature: 'image', outcome: 'ok', time: 7 })),
    ...Array.from({ length: 2 }, () => ({ feature: 'image', outcome: 'again', time: 9 })),
    ...Array.from({ length: 6 }, () => ({ feature: 'image', outcome: 'fail', time: 9, reason: 'timeout' })),
    { feature: 'pdf', outcome: 'ok', time: 1 },
  ];
  assert.equal((await send(editor({ active: true, spots: { select: 40, share: 2 }, results }))).status, 204);
  const { features, spots, versions, hours, systems } = await read(7);
  const image = features.find(f => f.name === 'image');
  assert.deepEqual(image, { name: 'image', tries: 20, fail: 6, rate: .7, share: [60, 10, 0, 30], usual: 30, most: 60, reasons: [['timeout', 6]] });
  assert.deepEqual(features.find(f => f.name === 'pdf'), { name: 'pdf', tries: null });
  assert.deepEqual(features.find(f => f.name === 'save'), { name: 'save', tries: 0 });
  assert.deepEqual(new Map(spots).get('select'), 40);
  assert.equal(new Map(spots).get('share'), null);
  assert.equal(versions[0].version, '1.8.1');
  assert.deepEqual(systems, [['win', 1], ['mac', 0], ['web', 0]]);
  assert.equal(hours[4][15], null);
  assert.equal(hours[4][14], 0);
});

test('소개 페이지는 도달한 구역과 누른 단추만 센다', async t => {
  const { send, read } = setup(t);
  for (let i = 0; i < 6; i++) {
    assert.equal((await send({ source: 'page', reach: i < 5 ? ['top', 'image'] : ['top'] }, { Origin: 'https://5e.ai.kr' })).status, 204);
  }
  await send({ source: 'page', clicks: ['install'] }, { Origin: 'https://5e.ai.kr' });
  const { reach, clicks } = await read(7);
  assert.deepEqual(reach.slice(0, 3), [['top', 6], ['image', 5], ['exam', 0]]);
  assert.equal(new Map(clicks).get('install'), null);
});

test('웹과 설치판의 하루 이용을 날짜별로 잇고, 다 지나지 않은 주의 재방문은 비워 둔다', async t => {
  const { web, desktop, read } = setup(t);
  const visit = (day, id) => web.raw.prepare('INSERT INTO daily_visitors VALUES (?,?)').run(day, id);
  for (const id of 'abcdef') visit('2026-12-08', id);
  for (const id of 'abc') visit('2026-12-14', id);
  visit('2026-12-22', 'a');
  desktop.raw.prepare('INSERT INTO daily_installations VALUES (?,?)').run('2026-12-24', 'k');
  const { days, returning, webSince } = await read(30);
  assert.equal(days.length, 60);
  assert.deepEqual(days.at(-1), { day: '2026-12-24', web: 0, app: 1 });
  assert.equal(days.find(d => d.day === '2026-12-08').web, 6);
  assert.equal(webSince, '2026-12-08');
  assert.deepEqual(returning, [{ week: '2026-12-06', size: 6, later: [.5, null, null] }]);
});
