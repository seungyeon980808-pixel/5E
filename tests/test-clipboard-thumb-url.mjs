// 5E 클립보드(11-29): 작은 그림 크기, 주소로만 온 라이브러리 그림 바꾸기, 5E_hwp 그림 복사 실패 알림.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = { href: 'http://localhost:8080/index.html', origin: 'http://localhost:8080' };
const drawer = await import('../js/drawer.js');
const copy = await import('../js/rhwp-exam-picture-copy.js');

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const response = (body, { status = 200, type = 'image/png' } = {}) => ({ ok: status >= 200 && status < 300, status, blob: async () => new Blob([body], { type }) });

test('작은 그림은 긴 변을 THUMB_EDGE로 줄이고, 이미 작으면 만들지 않는다', () => {
  assert.deepEqual(drawer.thumbSize(1920, 960), { w: drawer.THUMB_EDGE, h: drawer.THUMB_EDGE / 2 });
  assert.deepEqual(drawer.thumbSize(300, 1200, 320), { w: 80, h: 320 });
  assert.equal(drawer.thumbSize(200, 100), null);
  assert.equal(drawer.thumbSize(0, 100), null);
});

test('목록은 작은 그림을, 없거나 비었으면 원본을 쓴다', () => {
  assert.equal(drawer.clipThumbSrc({ src: 'data:image/png;base64,AAA', thumb: 'data:image/png;base64,T' }), 'data:image/png;base64,T');
  assert.equal(drawer.clipThumbSrc({ src: 'data:image/png;base64,AAA', thumb: '' }), 'data:image/png;base64,AAA');
  assert.equal(drawer.clipThumbSrc({ src: 'data:image/png;base64,AAA' }), 'data:image/png;base64,AAA');
});

test('data: 그림은 그대로, 상대 주소 그림은 받아서 data:로 바꾼다', async () => {
  assert.equal(await drawer.srcToDataUrl('data:image/png;base64,AAA'), 'data:image/png;base64,AAA');
  let asked = null;
  const out = await drawer.srcToDataUrl('assets/a.png', { fetchImpl: async url => { asked = url; return response(PNG); } });
  assert.equal(asked, 'http://localhost:8080/assets/a.png');
  assert.equal(out, `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`);
});

test('받지 못한 그림은 분명한 말로 실패한다', async () => {
  await assert.rejects(drawer.srcToDataUrl('', {}), /넣을 그림이 없습니다/);
  await assert.rejects(drawer.srcToDataUrl('data:text/plain,hi'), /그림 파일이 아니라/);
  await assert.rejects(drawer.srcToDataUrl('/x.png', { fetchImpl: async () => response(PNG, { status: 404 }) }), /HTTP 404/);
  await assert.rejects(drawer.srcToDataUrl('/x.png', { fetchImpl: async () => response('<html>', { type: 'text/html' }) }), /그림이 아닙니다/);
  // 다른 사이트 그림: fetch가 CORS로 막히면 내려받아 끌어 넣으라고 알린다.
  await assert.rejects(drawer.srcToDataUrl('https://example.com/a.png', { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }),
    err => err.message === drawer.CORS_MESSAGE);
});

const fakeTimers = () => { const list = []; return { list, setTimer: (fn) => { const t = { fn }; list.push(t); return t; }, clearTimer: t => { if (t) t.cleared = true; }, fire: () => list.filter(t => !t.cleared).forEach(t => t.fn()) }; };
const imageItem = { types: ['text/plain', 'text/html', 'image/png'] };

test('그림 복사: 그림 쓰기가 실패하면 알린다', async () => {
  const said = [], timers = fakeTimers();
  const clipboard = { write: async () => { throw new Error('denied'); } };
  const watch = copy.createPictureCopyWatch({ clipboard, notify: m => said.push(m), ...timers });
  watch.start();
  await assert.rejects(clipboard.write([imageItem]));
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(said, [copy.PICTURE_COPY_FAILED]);
  timers.fire();
  assert.equal(said.length, 1, '쓰기가 왔으면 시간 초과로 또 알리지 않는다');
});

test('그림 복사: 쓰기가 되면 조용하고, 그림 쓰기가 오지 않으면(그림 읽기 실패) 시간이 지나 알린다', async () => {
  const said = [], timers = fakeTimers();
  const clipboard = { write: async () => {} };
  const watch = copy.createPictureCopyWatch({ clipboard, notify: m => said.push(m), ...timers });
  watch.start(); await clipboard.write([imageItem]); timers.fire();
  assert.deepEqual(said, []);
  watch.start(); timers.fire();
  assert.deepEqual(said, [copy.PICTURE_COPY_FAILED]);
  // 그림 복사 중이 아닐 때의 글자 쓰기는 상관하지 않는다.
  await clipboard.write([{ types: ['text/plain'] }]);
  assert.equal(said.length, 1);
});

test('그림 복사 감시는 그림 개체를 골랐을 때만, performCopy는 한 번만 감싼다', () => {
  const pic = type => ({ cursor: { isInPictureObjectSelection: () => true, getSelectedPictureRef: () => ({ type }) } });
  assert.equal(copy.selectedImagePicture(pic('image')), true);
  assert.equal(copy.selectedImagePicture(pic('shape')), false);
  assert.equal(copy.selectedImagePicture({ cursor: { isInPictureObjectSelection: () => false } }), false);
  let starts = 0, calls = 0;
  const input = { ...pic('image'), performCopy() { calls++; return 'ok'; } };
  const bridge = { pictureCopyWatch: { start: () => starts++ } };
  copy.wrapPerformCopy(input, bridge); copy.wrapPerformCopy(input, bridge);
  assert.equal(input.performCopy(), 'ok');
  assert.equal(starts, 1); assert.equal(calls, 1);
});
