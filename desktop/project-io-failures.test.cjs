const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tx = import('../js/project-io-transaction.js');

// 원본 상태와 저장 상태를 흉내 내는 작은 저장소.
function fakeDoc() {
  const doc = { content: 'original', saved: 'file:original', replaced: 0 };
  return doc;
}

test('열기: 읽기 실패면 검증·교체·저장 상태 표시를 하지 않는다', async () => {
  const { transactOpen } = await tx;
  const doc = fakeDoc();
  await assert.rejects(transactOpen({
    read: async () => { throw new Error('읽기 실패'); },
    verify: () => { throw new Error('불리면 안 됨'); },
    replace: () => { doc.content = 'x'; },
    commit: () => { doc.saved = 'x'; },
  }), /읽기 실패/);
  assert.deepEqual(doc, fakeDoc());
});

test('열기: 검증 실패·확인 취소면 원본과 저장 상태가 그대로다', async () => {
  const { transactOpen } = await tx;
  const doc = fakeDoc();
  await assert.rejects(transactOpen({
    read: async () => 'bytes', verify: () => { throw new Error('깨진 파일'); },
    replace: () => { doc.content = 'x'; }, commit: () => { doc.saved = 'x'; },
  }), /깨진 파일/);
  const cancelled = await transactOpen({
    read: async () => 'bytes', verify: () => ({ data: 'new' }), confirm: async () => false,
    replace: () => { doc.content = 'x'; }, commit: () => { doc.saved = 'x'; },
  });
  assert.equal(cancelled.kind, 'cancelled');
  assert.deepEqual(doc, fakeDoc());
});

test('열기: 교체 중 오류면 저장 상태를 「파일과 같음」으로 바꾸지 않는다', async () => {
  const { transactOpen } = await tx;
  const doc = fakeDoc();
  await assert.rejects(transactOpen({
    read: async () => 'bytes', verify: () => ({ data: 'new' }),
    replace: () => { throw new Error('교체 실패'); }, commit: () => { doc.saved = 'x'; },
  }), /교체 실패/);
  assert.equal(doc.saved, 'file:original');
});

// 열기 경합: project-io.js의 openProject를 떼어 내 가짜 의존성으로 돌린다.
function loadOpenProject(overrides = {}) {
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(__dirname, '../js/project-io.js'), 'utf8');
  const code = src.slice(src.indexOf('function openProject('), src.indexOf('/* ----- image import'));
  const log = { alerts: [], applied: [], marked: 0 };
  const ctx = vm.createContext({
    EDITABLE_PNG_MAX_BYTES: 1e9, projectFileSizeError: () => null,
    readFileBytes: overrides.readFileBytes || (async () => 'bytes'),
    transactOpen: null, extractWindowsProjectSource: null, readEditablePng: null,
    parseFiveEProject: () => ({ kind: 'drawing', drawing: { pages: [] } }),
    prepareLoadedProject: overrides.prepareLoadedProject || (() => {}),
    portableProjectIO: {}, document: { documentElement: { dataset: {} } },
    showConfirm: overrides.showConfirm || (async () => true),
    showAlert: async (m) => { log.alerts.push(m); }, alert: (m) => { log.alerts.push(m); },
    applyLoaded: overrides.applyLoaded || ((s, d) => { log.applied.push(d); }),
    markProjectStatus: () => { log.marked++; }, captureProjectStatus: () => 't',
  });
  return tx.then(({ transactOpen }) => {
    ctx.transactOpen = transactOpen;
    vm.runInContext('let savingProject = false;\n' + code + '\nthis.openProject = openProject; this.lock = () => savingProject;', ctx);
    return { open: ctx.openProject, lock: ctx.lock, log };
  });
}

test('열기 경합: 확인 창이 떠 있는 동안 다른 열기는 원본·저장 상태를 건드리지 않는다', async () => {
  let answer;
  const { open, lock, log } = await loadOpenProject({ showConfirm: () => new Promise((r) => { answer = r; }) });
  const first = open({}, { name: 'a.5e', size: 1 });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(lock(), 'open');
  const second = await open({}, { name: 'b.5e', size: 1 });
  assert.equal(second.kind, 'busy');
  assert.equal(log.applied.length, 0);
  assert.equal(log.marked, 0);
  answer(true);
  await first;
  assert.equal(log.applied.length, 1);
  assert.equal(log.marked, 1);
  assert.equal(lock(), false);
});

test('열기 실패(읽기·검증·교체)는 잠금을 풀고 저장 상태를 바꾸지 않는다', async () => {
  for (const overrides of [
    { readFileBytes: async () => { throw new Error('디스크'); } },
    { prepareLoadedProject: () => { throw new Error('깨진 파일'); } },
    { applyLoaded: () => { throw new Error('교체 실패'); } },
  ]) {
    const { open, lock, log } = await loadOpenProject(overrides);
    await open({}, { name: 'a.5e', size: 1 });
    assert.equal(log.marked, 0);
    assert.equal(log.alerts.length, 1);
    assert.equal(lock(), false);
  }
});

test('읽기: FileReader 오류·중단은 거부로 끝난다', async () => {
  const { readFileBytes } = await tx;
  class Reader {
    constructor() { Reader.last = this; }
    readAsArrayBuffer() { queueMicrotask(() => Reader.mode === 'ok' ? (this.result = 'buf', this.onload()) : Reader.mode === 'abort' ? this.onabort() : (this.error = new Error('디스크'), this.onerror())); }
  }
  Reader.mode = 'ok';
  assert.equal(await readFileBytes({}, Reader), 'buf');
  Reader.mode = 'error';
  await assert.rejects(readFileBytes({}, Reader), /디스크/);
  Reader.mode = 'abort';
  await assert.rejects(readFileBytes({}, Reader), /중단/);
});

test('project-io.js는 열기·저장을 같은 잠금과 읽기·검증·교체 단계로 돌린다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../js/project-io.js'), 'utf8');
  assert.match(src, /project-io-transaction\.js/);
  assert.match(src, /savingProject = "open"/);
  assert.match(src, /savingProject = "save"/);
  assert.match(src, /transactOpen\(/);
  assert.doesNotMatch(src, /new FileReader\(\);\s*\n\s*let settle/);
});
