// 문항을 한 번 넣은 문서는 내보내기가 엄격 검사(exportVerifiedHwpx)로 바뀐다. 검사에 걸리는 편집 뒤에도
// 자동 저장·바꾸기 전 백업은 막히지 않아야 하고, 파일 저장은 그대로 엄격해야 한다(M2, 10-21).
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window ??= globalThis;
const { RhwpExamBridge } = await import('../js/rhwp-exam-bridge.js');

const fakeBridge = () => {
  const bridge = Object.create(RhwpExamBridge.prototype);
  const wasm = { documentGeneration: 1, exportHwp: () => 'plain-hwp', exportHwpx: () => 'plain-hwpx', borrowDocumentHandle: () => ({}) };
  bridge.deps = { wasm };
  bridge.editor = { exportHwpx: async () => wasm.exportHwpx() };
  window.XLSX = { CFB: {} };
  return bridge;
};

test('draft export falls back when the strict check fails; file export stays strict', async () => {
  const bridge = fakeBridge();
  await bridge.enableApprovedQuestionExport();
  await assert.rejects(bridge.exportHwpx(), '파일 저장은 엄격 검사 실패를 그대로 알린다');
  assert.equal(await bridge.exportDraftHwpx(), 'plain-hwpx');
  assert.ok(bridge.lastDraftExportError);
  await assert.rejects(bridge.exportHwpx(), '초안 저장 뒤에도 파일 검증을 생략하지 않는다');
});

test('a new document generation uses the plain export again', async () => {
  const bridge = fakeBridge();
  await bridge.enableApprovedQuestionExport();
  bridge.deps.wasm.documentGeneration = 2;
  assert.equal(await bridge.exportHwpx(), 'plain-hwpx');
});

test('초안과 파일 저장이 겹쳐도 초안만 대체 내보내기를 허용한다', async () => {
  const bridge=fakeBridge();
  await bridge.enableApprovedQuestionExport();
  const [draft,file]=await Promise.allSettled([bridge.exportDraftHwpx(),bridge.exportHwpx()]);
  assert.equal(draft.status,'fulfilled');
  assert.equal(draft.value,'plain-hwpx');
  assert.equal(file.status,'rejected');
});

test('초안 검사 중 문서가 교체되면 새 문서를 이전 초안으로 내보내지 않는다', async () => {
  const bridge=fakeBridge();
  let fallbacks=0;
  bridge.wasm.exportHwpx=()=>{fallbacks++;return '다른 문서';};
  await bridge.enableApprovedQuestionExport();
  const pending=bridge.exportDraftHwpx();
  bridge.wasm.documentGeneration++;
  await assert.rejects(pending,{code:'document-changed'});
  assert.equal(fallbacks,0);
});

test('한글 파일을 내보내는 동안 서식만 바뀌어도 이전 결과를 최신 파일로 넘기지 않는다', async () => {
  const bridge=fakeBridge();
  bridge.revision=1;
  bridge.editor.exportHwp=async()=>bridge.wasm.exportHwp();
  const hwpx=bridge.exportHwpx(),hwp=bridge.exportHwp();
  bridge.revision++;
  await Promise.all([hwpx,hwp].map(result=>assert.rejects(result,{code:'document-changed'})));
  assert.equal(await bridge.exportHwpx(),'plain-hwpx');
});
