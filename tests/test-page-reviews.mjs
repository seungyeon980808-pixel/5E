import test from 'node:test';
import assert from 'node:assert/strict';
import { openReviews } from '../scripts/review-server.mjs';
import { createReviews, pruneReviews } from '../cloudflare/reviews/api.mjs';
import worker from '../cloudflare/reviews/index.mjs';

const origin = 'https://www.5e.ai.kr';
const base = 'https://reviews.example.org/api/reviews';
const draft = () => ({ id: crypto.randomUUID(), text: '시험용 후기입니다.' });
function setup(t) {
  const db = openReviews(':memory:');
  t.after(() => db.close());
  const adminToken = crypto.randomUUID();
  let now = 1_700_000_000_000;
  const handle = createReviews({ db, adminToken, origins: [origin], clock: () => now });
  function call(method, path = '', { body, admin = false, ip = 'writer', from = origin } = {}) {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (from) headers.set('Origin', from);
    if (admin) headers.set('Authorization', 'Bearer ' + adminToken);
    return handle(new Request(base + path, { method, headers, body: JSON.stringify(body) }), ip);
  }
  const publish = body => call('POST', '', { body });
  const list = async () => (await (await call('GET', '', { ip: 'reader' })).json()).reviews;
  return { db, call, publish, list, advance: ms => now += ms };
}

test('다른 방문자에게 선택 항목과 후기만 보이며, 작성자의 주소나 제한 정보는 보이지 않는다', async t => {
  const { publish, list } = setup(t);
  assert.deepEqual(await list(), []);
  const post = { ...draft(), nick: '별', subject: '과학', edu: 'seoul' };
  assert.equal((await publish(post)).status, 201);
  assert.deepEqual(await list(), [post]);
});

test('동시에 도착한 같은 요청과 전송 재시도는 한 번만 기록한다', async t => {
  const { publish, list } = setup(t);
  const post = draft();
  const results = await Promise.all([publish(post), publish(post)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
  assert.equal((await publish({ ...post, text: '바뀐 내용' })).status, 409);
  assert.deepEqual(await list(), [{ ...post, nick: '', edu: '', subject: '' }]);
});

test('다른 주소에서의 등록, 빈 글, 초과 분량, 링크, 연락처와 목록 밖 항목을 받지 않는다', async t => {
  const { call, publish, list } = setup(t);
  for (const from of [null, 'https://other.example.org']) {
    assert.equal((await call('POST', '', { from, body: draft() })).status, 403);
  }
  for (const patch of [{ text:' ' },{ text:'가'.repeat(201) },{ nick:'가'.repeat(11) },
    { nick:'https://a' },{ text:'www.example.org' },{ text:'teacher@example.org' },
    { edu:'constructor' },{ subject:'<svg>' },{ admin:true },{ text:4 }]) {
    assert.equal((await publish({ ...draft(), ...patch })).status, 400);
  }
  assert.equal((await publish({ ...draft(), text:'가'.repeat(2000) })).status, 413);
  assert.deepEqual(await list(), []);
});

test('같은 학교의 서로 다른 후기와 중복 글을 구분하고 1분 뒤 제한을 푼다', async t => {
  const { publish, advance } = setup(t);
  const write = i => publish({ ...draft(), text: '시험 글 ' + i });
  assert.equal((await write(0)).status, 201);
  assert.equal((await write(0)).status, 429);
  for (let i = 1; i < 5; i++) assert.equal((await write(i)).status, 201);
  assert.equal((await write(5)).status, 429);
  advance(60_000);
  assert.equal((await write(5)).status, 201);
});

test('관리자만 삭제·복구하고, 새로고침이나 재전송으로 삭제 글이 살아나지 않는다', async t => {
  const { publish, call, list } = setup(t);
  const post = draft();
  const path = '/' + post.id;
  await publish(post);
  assert.equal((await call('POST', '/admin')).status, 401);
  assert.equal((await call('DELETE', path)).status, 401);
  assert.equal((await call('DELETE', path, { admin:true })).status, 200);
  assert.equal((await call('POST', path + '/restore')).status, 401);
  assert.notEqual((await publish(post)).status, 201);
  assert.deepEqual(await list(), []);
  assert.equal((await call('POST', path + '/restore', { admin:true })).status, 200);
  assert.equal((await list())[0].text, post.text);
});

test('삭제 후 24시간이 지난 후기는 정리되며 게시 중인 글은 유지된다', async t => {
  const { db, publish, call, list, advance } = setup(t);
  const post = draft();
  await publish(post);
  await call('DELETE', '/' + post.id, { admin:true });
  await publish({ ...draft(), text:'남을 글' });
  await pruneReviews(db, advance(86400000));
  assert.equal(await db.prepare('SELECT id FROM reviews WHERE id=?').bind(post.id).first(), null);
  assert.deepEqual((await list()).map(row => row.text), ['남을 글']);
});

test('공개판은 허용된 주소에만 응답하고 관리 키가 없으면 쓰기를 열지 않는다', async t => {
  const { db } = setup(t);
  const request = method => new Request(base, { method, headers:{ Origin:origin } });
  const env = { DB:db, REVIEW_ADMIN_TOKEN:crypto.randomUUID() };
  const preflight = await worker.fetch(request('OPTIONS'), env);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal((await worker.fetch(request('GET'), env)).status, 200);
  assert.equal((await worker.fetch(request('POST'), { DB:db })).status, 503);
});
