const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function fixture() {
  const source = fs.readFileSync(path.join(__dirname, '../js/project-status.js'), 'utf8').replace(/export /g, '');
  const ctx = vm.createContext({ document: { querySelector: () => null } });
  vm.runInContext(source, ctx);
  const image = { id: 'image', type: 'image', src: 'data:image/png;base64,' + 'a'.repeat(2_000_000), x: 1 };
  const value = { pages: [{ id: 'page', objects: [image] }] };
  const state = { get: () => value, subscribe: () => {} };
  return { image, value, status: ctx.initProjectStatus(state, s => ({ pages: s.pages })) };
}

test('save status never embeds image payloads in its metadata fingerprint', () => {
  const { image, status } = fixture();
  const token = status.capture();
  const metadata = typeof token.fingerprint === 'string' ? token.fingerprint : token.fingerprint.json;
  assert.ok(metadata.length < 1024, `status fingerprint unnecessarily serializes ${metadata.length} bytes`);
  assert.equal(token.fingerprint.sources[0], image.src);
});

test('image source changes, geometry edits, undo, and separate save receipts remain exact', () => {
  const { image, status } = fixture();
  assert.equal(status.hasUnsavedWork(), false);
  const saved = status.capture();
  status.mark(saved, 'file');
  assert.equal(status.isFileDirty(), false);
  const original = image.src;
  image.src = original.slice(0, -1) + 'b';
  assert.equal(status.hasUnsavedWork(), true);
  assert.equal(status.text(), '미저장 변경');
  status.mark(status.capture(), 'recovery');
  assert.equal(status.text(), '자동 복구용 저장됨 · 파일 저장 필요');
  assert.equal(status.isFileDirty(), true);
  image.src = original;
  assert.equal(status.isFileDirty(), false);
  assert.equal(status.text(), '파일 저장 완료');
  image.x = 2;
  assert.equal(status.isFileDirty(), true);
  image.x = 1;
  assert.equal(status.hasUnsavedWork(), false);
  image.src = original.slice(0, -1) + 'c';
  status.mark(status.capture(), 'download');
  assert.equal(status.text(), '파일 다운로드 요청됨 · 저장 위치 확인');
  status.mark(saved, 'file');
  assert.equal(status.isFileDirty(), true, 'stale save receipt must not mark newer image bytes saved');
});

test('captured receipts cannot mark a replaced document saved', () => {
  const { value, status } = fixture();
  const old = status.capture();
  value.pages = [{ id: 'new', objects: [] }];
  status.mark(old, 'file');
  assert.equal(status.isFileDirty(), true);
  assert.equal(status.text(), '미저장 변경');
});

test('자동 저장이 쓰는 문서 지문은 전체 JSON 비교와 같은 판정을 낸다', () => {
  const source = fs.readFileSync(path.join(__dirname, '../js/project-status.js'), 'utf8').replace(/export /g, '');
  const ctx = vm.createContext({ document: { querySelector: () => null } });
  vm.runInContext(source, ctx);
  const src = 'data:image/png;base64,' + 'a'.repeat(200_000);
  const doc = { version: 3, activePageId: 'p', pages: [{ id: 'p', objects: [{ id: 'i', type: 'image', src, x: 1 }, { id: 'r', type: 'rect', x: 2 }] }] };
  const objects = doc.pages[0].objects;
  const edits = [
    () => {}, () => { objects[1].x = 3; }, () => { objects[0].src = src.slice(0, -1) + 'b'; },
    () => { objects[0].src = (src.slice(0, -1) + 'b').split('').join(''); }, // 내용이 같은 다른 글자열
    () => { objects[1].label = undefined; }, () => { objects[1].q = NaN; }, () => { delete objects[1].q; },
    () => { doc.activePageId = 'q'; }, () => { objects.push({ id: 'n', type: 'line' }); }, () => { objects.pop(); }, () => {},
  ];
  let lastJson = JSON.stringify(doc), lastPrint = ctx.snapshotFingerprint(doc), changes = 0;
  assert.ok(lastPrint.json.length < 1024, '지문에는 그림 글자열이 들어가지 않는다');
  for (const [index, edit] of edits.entries()) {
    edit();
    const json = JSON.stringify(doc), print = ctx.snapshotFingerprint(doc);
    assert.equal(ctx.sameFingerprint(print, lastPrint), json === lastJson, `변경 ${index}`);
    if (json !== lastJson) changes += 1;
    lastJson = json; lastPrint = print;
  }
  assert.equal(changes, 7);
  assert.equal(ctx.sameFingerprint(null, lastPrint), false);
});

// 가짜 시계: 표시 갱신 예약을 시간 순서대로 돌린다.
function clockFixture() {
  const source = fs.readFileSync(path.join(__dirname, '../js/project-status.js'), 'utf8').replace(/export /g, '');
  let now = 0, seq = 0;
  const timers = new Map();
  const label = { style: {}, setAttribute() {}, textContent: '', title: '' };
  const footer = { querySelector: () => null, appendChild() {} };
  const ctx = vm.createContext({
    document: { querySelector: () => footer, createElement: () => label },
    setTimeout: (fn, ms) => { timers.set(++seq, { at: now + ms, fn }); return seq; },
    clearTimeout: id => { timers.delete(id); },
  });
  vm.runInContext(source, ctx);
  const value = { pages: [{ id: 'page', objects: [{ id: 'r', type: 'rect', x: 0 }] }] };
  const subscribers = [];
  let prints = 0;
  const status = ctx.initProjectStatus({ get: () => value, subscribe: fn => { subscribers.push(fn); } }, s => { prints += 1; return { pages: s.pages }; });
  const advance = ms => {
    const end = now + ms;
    for (;;) {
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) break;
      timers.delete(next[0]); now = next[1].at; next[1].fn();
    }
    now = end;
  };
  return { value, label, status, advance, change: () => subscribers.forEach(fn => fn(value)), prints: () => prints, resetPrints: () => { prints = 0; }, pending: () => timers.size };
}

test('한 번 고치면 200ms 뒤에 표시가 바뀐다', () => {
  const { value, label, advance, change, prints, resetPrints, pending } = clockFixture();
  assert.equal(label.title, '새 프로젝트 · 파일 저장 전');
  resetPrints();
  value.pages[0].objects[0].x = 5; change();
  advance(199); assert.equal(label.title, '새 프로젝트 · 파일 저장 전');
  advance(1); assert.equal(label.title, '미저장 변경');
  assert.equal(prints(), 1);
  advance(5000);
  assert.equal(prints(), 1, '더 바뀐 게 없으면 다시 계산하지 않는다');
  assert.equal(pending(), 0);
  value.pages[0].objects[0].x = 0; change(); advance(200);
  assert.equal(label.title, '새 프로젝트 · 파일 저장 전', '조용해진 뒤의 다음 변경도 200ms 뒤에 반영된다');
});

test('끌기처럼 변경이 이어지면 지문은 처음 한 번과 멈춘 뒤 한 번만 계산한다', () => {
  const { value, label, status, advance, change, prints, resetPrints, pending } = clockFixture();
  status.mark(status.capture(), 'file');
  assert.equal(label.title, '파일 저장 완료');
  resetPrints();
  for (let step = 0; step < 180; step++) { value.pages[0].objects[0].x += 0.1; change(); advance(16); } // 약 3초
  assert.equal(label.title, '미저장 변경');
  assert.equal(prints(), 1, '이어지는 동안에는 처음 한 번만(예전에는 200ms마다 = 14번)');
  advance(999 - 16); assert.equal(prints(), 1);
  advance(1); assert.equal(prints(), 2, '1초 조용해지면 한 번 더');
  value.pages[0].objects[0].x = 0; change(); advance(1000);
  assert.equal(label.title, '파일 저장 완료', '원래대로 돌아오면 표시도 돌아온다');
  advance(5000);
  assert.equal(pending(), 0);
});
