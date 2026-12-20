import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesktopPdfLibraryAdapter } from '../js/pdf-library/desktop-adapter.js';
import { createPdfLibraryUi } from '../js/pdf-library/pdf-library-ui.js';

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

// 브라우저를 열지 않고 실제 UI 컨트롤러의 목록·검색·비동기 경로를 실행한다.
class Element {
  children = new Map(); dataset = {}; value = ''; options = [];
  classList = { toggle() {} };
  querySelector(selector) {
    if (!this.children.has(selector)) this.children.set(selector, new Element());
    return this.children.get(selector);
  }
  addEventListener() {}
  setAttribute() {}
  replaceChildren(...children) { this.options = children; }
}
function record(id, version = 'v1') {
  return { documentId: `${id}-pdf`, connectionId: id, version, name: `${id}.pdf`, pageCount: 1 };
}
function opened(record) {
  return { id: record.documentId, title: record.name, status: 'indexed', pageCount: 1,
    source: { kind: 'file', connectionId: record.connectionId, sha256: record.version },
    pages: [{ pageNumber: 1, text: record.name, items: [] }] };
}
function fixture(t, overrides = {}) {
  const oldDocument = globalThis.document;
  const oldOption = globalThis.Option;
  const oldElement = globalThis.HTMLElement;
  globalThis.HTMLElement = Element;
  globalThis.document = { createElement: () => new Element(), addEventListener() {} };
  globalThis.Option = class { constructor(text, value) { this.text = text; this.value = value; } };
  t.after(() => { globalThis.document = oldDocument; globalThis.Option = oldOption; globalThis.HTMLElement = oldElement; });
  const calls = { sync: [], list: [], open: [], load: 0 };
  const library = {
    connections: async () => ({ connections: ['a', 'b'].map(connectionId => ({ connectionId })) }),
    sync: async id => { calls.sync.push(id); return { warnings: [] }; },
    list: async id => { calls.list.push(id); return { documents: [record(id)], images: [{ imageId: `${id}-image` }] }; },
    folderTree: async () => ({ tree: { excludedCount: 2 } }),
    openDocument: async rec => { calls.open.push(rec.documentId); return opened(rec); },
    ...overrides,
  };
  const ui = createPdfLibraryUi({ state: {}, host: new Element(), loadRuntime: async () => ({}),
    loadDesktopAdapter: async () => { calls.load++; return library; },
    searchDocuments: async documents => documents.filter(doc => doc.status === 'indexed') });
  return { ui, library, calls };
}
async function sync(ui) {
  const snapshot = await ui.syncDesktopConnections();
  await snapshot.backgroundIndexing;
  await tick();
  return snapshot;
}

test('동일 브리지의 어댑터들이 연결별 스캔을 공유하고 성공 후 재동기화한다', async () => {
  const gate = deferred();
  const calls = [];
  const bridge = { sync: payload => { calls.push(payload); return gate.promise; } };
  const first = createDesktopPdfLibraryAdapter({ bridge, runtime: {} });
  const second = createDesktopPdfLibraryAdapter({ bridge, runtime: {} });
  const a = first.sync('a', 'first');
  assert.equal(second.sync('a', 'second'), a);
  const b = second.sync('b', 'other');
  await tick();
  assert.deepEqual(calls.map(call => call.connectionId), ['a', 'b']);
  gate.resolve({ ok: true });
  await Promise.all([a, b]);
  await first.sync('a', 'retry');
  assert.equal(calls.length, 3);
});

test('어댑터 동기/비동기 실패 후 공유 잠금이 풀리고 재시도한다', async () => {
  for (const synchronous of [true, false]) {
    let count = 0;
    const bridge = { sync() {
      if (++count === 1) {
        const error = new Error('PDF folder scan was cancelled.');
        if (synchronous) throw error;
        return Promise.reject(error);
      }
      return { ok: true };
    } };
    const adapter = createDesktopPdfLibraryAdapter({ bridge, runtime: {} });
    const pending = adapter.sync('a');
    assert.equal(adapter.sync('a'), pending);
    await assert.rejects(pending, /cancelled/);
    assert.deepEqual(await adapter.sync('a'), { ok: true });
    assert.equal(count, 2);
  }
});

test('UI 동시 호출과 배경 색인 중 재호출은 같은 작업과 목록을 공유한다', async t => {
  const gate = deferred();
  const { ui, calls } = fixture(t, { openDocument: async rec => { calls.open.push(rec.documentId); await gate.promise; return opened(rec); } });
  const first = ui.syncDesktopConnections();
  assert.equal(ui.syncDesktopConnections(), first);
  const snapshot = await first;
  assert.equal(ui.syncDesktopConnections(), first);
  assert.deepEqual(calls.sync, ['a', 'b']);
  assert.equal(calls.load, 1);
  assert.equal(snapshot.documents.length, 2);
  gate.resolve();
  await snapshot.backgroundIndexing;
  await tick();
  await sync(ui);
  assert.deepEqual(calls.sync, ['a', 'b', 'a', 'b']);
  assert.deepEqual(calls.open, ['a-pdf', 'b-pdf']);
});

for (const [label, error] of [
  ['코드', Object.assign(new Error('cancel'), { code: 'PDF_LIBRARY_CANCELLED' })],
  ['IPC 메시지', new Error("Error invoking remote method 'pdf-library:sync': Error: PDF folder scan was cancelled.")],
  ['AbortError', new DOMException('cancel', 'AbortError')],
  ['일반 연결 오류', new Error('unavailable')],
]) {
  test(`${label}: 이전 PDF·이미지 유지, 다른 연결 갱신 및 검색 계속`, async t => {
    const { ui, library } = fixture(t);
    await ui.syncPackCatalog({ documents: [{ id: 'pack', status: 'indexed', pages: [], source: { kind: 'url' } }], notify: false });
    const before = await sync(ui);
    const previous = ui.getCatalog().documents.find(doc => doc.id === 'a-pdf');
    library.sync = async id => { if (id === 'a') throw error; return {}; };
    library.list = async id => ({ documents: [record(id, 'v2')], images: [{ imageId: `${id}-new` }] });
    const after = await sync(ui);
    assert.equal(after.documents.find(doc => doc.connectionId === 'a'), before.documents[0]);
    assert.equal(after.images.find(image => image.imageId === 'a-image'), before.images[0]);
    assert.equal(after.documents.find(doc => doc.connectionId === 'b').version, 'v2');
    assert.equal(ui.getCatalog().documents.find(doc => doc.id === 'a-pdf'), previous);
    assert.deepEqual((await ui.searchPdf()).map(doc => doc.id).sort(), ['a-pdf', 'b-pdf', 'pack']);
    assert.equal(after.warnings[0].code, label === '일반 연결 오류' ? 'PDF_LIBRARY_CONNECTION_FAILED' : 'PDF_LIBRARY_CANCELLED');
    library.sync = async () => ({});
    assert.equal((await sync(ui)).documents[0].version, 'v2');
  });
}

test('첫 스캔 취소도 저장된 목록을 읽고 다른 연결은 계속 처리한다', async t => {
  const { ui, calls } = fixture(t, { sync: async id => { if (id === 'a') throw new Error('PDF folder scan was cancelled.'); return {}; } });
  const snapshot = await sync(ui);
  assert.deepEqual(calls.list, ['a', 'b']);
  assert.equal(snapshot.documents.length, 2);
  assert.equal(snapshot.images.length, 2);
  assert.equal((await ui.searchPdf()).length, 2);
});

test('목록·폴더 트리·색인 상태 오류를 연결과 문서별로 격리한다', async t => {
  const { ui, library } = fixture(t);
  await sync(ui);
  library.list = async id => { if (id === 'a') throw new Error('list failed'); return { documents: [record('b', 'v2'), record('c')], images: [] }; };
  library.folderTree = async () => { throw new Error('tree failed'); };
  library.openDocument = async rec => { if (rec.connectionId === 'b') throw new Error('open failed'); return opened(rec); };
  library.readIndexState = () => { throw new Error('state failed'); };
  const snapshot = await sync(ui);
  assert.deepEqual(snapshot.warnings.map(w => w.stage), ['list', 'folderTree', 'folderTree']);
  assert.equal(snapshot.documents[0].version, 'v1');
  assert.ok(ui.getCatalog().documents.some(doc => doc.id === 'c-pdf' && doc.status === 'indexed'));
  library.readIndexState = undefined;
  library.list = async () => ({ documents: [record('b', 'v3')], images: [] });
  await sync(ui);
});

test('연결 목록 실패는 기존 전체 목록을 유지하고 실제 연결 해제는 제거한다', async t => {
  const { ui, library } = fixture(t);
  const before = await sync(ui);
  library.connections = async () => { throw new Error('bridge failed'); };
  const failed = await sync(ui);
  assert.deepEqual(failed.documents, before.documents);
  assert.deepEqual(failed.images, before.images);
  assert.deepEqual(failed.connections, before.connections);
  assert.equal(failed.warnings[0].stage, 'connections');
  library.connections = async () => ({ connections: [] });
  const disconnected = await sync(ui);
  assert.deepEqual(disconnected.documents, []);
  assert.deepEqual(disconnected.images, []);
  assert.deepEqual(ui.getCatalog().documents, []);
});

test('UI 초기화 실패 후에도 재시도가 가능하다', async t => {
  fixture(t);
  let attempts = 0;
  const ui = createPdfLibraryUi({ state: {}, host: new Element(), loadRuntime: async () => {
    if (++attempts === 1) throw new Error('runtime failed');
    return {};
  }, loadDesktopAdapter: async () => null });
  await assert.rejects(ui.syncDesktopConnections(), /runtime failed/);
  await tick();
  assert.deepEqual(await ui.syncDesktopConnections(), { connections: [], documents: [], images: [] });
});

test('색인 중 폴더 변경은 기존 색인 종료 후 최신 연결을 한 번 더 읽는다', async t => {
  const gate = deferred();
  const { ui, library, calls } = fixture(t, { openDocument: async rec => {
    await gate.promise;
    return opened(rec);
  } });
  const snapshot = await ui.syncDesktopConnections();
  library.connections = async () => ({ connections: [{ connectionId: 'c' }] });
  const next = ui.syncDesktopConnections({ sourcesChanged: true });
  assert.equal(ui.syncDesktopConnections({ sourcesChanged: true }), next);
  assert.equal(ui.syncDesktopConnections(), next);
  assert.deepEqual(calls.sync, ['a', 'b']);
  gate.resolve();
  await snapshot.backgroundIndexing;
  const refreshed = await next;
  await refreshed.backgroundIndexing;
  assert.deepEqual(calls.sync, ['a', 'b', 'c']);
  assert.deepEqual(refreshed.connections.map(c => c.connectionId), ['c']);
});
