// 12-14: 기출 그림이 교과서로 잘못 분류되어 AI 변환이 교과서 길(기본 선화)로 가던 버그 — 출처가 사라지거나 잘못 추론되는 다섯 길.
// 1) 라이브러리 → AI 창·클립보드  2) 앱 안 클립보드·캔버스·작업창 이동  3) 시스템 클립보드(메타 없음, 색 판단)
// 4) 흑백(바랜 종이) 그림  5) 사용자가 고른 출처가 우선
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { sourceImageKind } = await import('../js/ai-settings-panel.js');
const { unifiedLibrarySourceMetadata, unifiedLibraryTransfer, unifiedLibraryClipOrigin } = await import('../js/unified-library-ui.js');
const { clipItemSourceOrigin } = await import('../js/ai-source-origin.js');
const { clipAiReference } = await import('../js/drawer.js');
const { knownTaskImageKind, fallbackTaskImageKind } = await import('../js/ai-source-kind.js');
const { workbenchReferenceSource } = await import('../js/ai-task-workspaces.js');
const { handSelectedCanvasImageToAi, canvasImageSourceMetadata } = await import('../js/ai-canvas-handoff.js');
const { detectImageSourceKind, estimatePaperTone, coloredPixelRatio, SOURCE_DETECT_GENERAL_MIN } = await import('../js/ai-source-detect.js');

// 라이브러리 기출 문항(코드 이름 PDF): 제목은 「물리1 25년 6평 3번」, 파일 이름은 코드뿐이라 예전 제목 규칙(모의평가·수능…)에 걸리지 않았다.
const examResult = {
  title: '물리1 25년 6평 3번',
  metadata: { subject: 'physics1', academicYear: 2025, administration: '06', documentCode: 'p12506', itemCode: 'p1250603', itemNumber: 3, pageNumber: 1 },
  provenance: { provider: 'pdf', documentId: 'doc-p12506', pageNumber: 1, rect: [0, 0, 1, 0.5], displayName: 'p12506.pdf', sourceKind: 'pack', locator: 'pack://kice/p12506.pdf' },
};
const textbookResult = {
  title: '교과서_물리학1 · 12쪽',
  metadata: { pageNumber: 12 },
  provenance: { provider: 'pdf', documentId: 'doc-tb', pageNumber: 12, rect: [0, 0, 1, 1], displayName: '교과서_물리학1.pdf', sourceKind: 'file', locator: '교과서/교과서_물리학1.pdf' },
};

test('경로1 라이브러리: 줄인 기출 제목·시험 코드만 있어도 기출, 교과서는 교과서', () => {
  // 고치기 전: 6평 제목·코드 파일 이름은 기출로 알아보지 못해 '' → 색 판단(애매하면 교과서)으로 갔다.
  assert.equal(sourceImageKind({ sourceKind: 'unified-library', name: '물리1 25년 6평 3번', source: { displayName: 'p12506.pdf' } }), 'exam');
  assert.equal(sourceImageKind({ sourceKind: 'unified-library', source: { documentTitle: '2024년 10월 교육청 학력평가' } }), 'exam');
  const transfer = unifiedLibraryTransfer(examResult, { dataUrl: 'data:image/png;base64,AA' });
  assert.equal(transfer.source.documentCode, 'p12506');
  assert.equal(transfer.source.administration, '06');
  assert.equal(sourceImageKind(transfer), 'exam');
  assert.equal(sourceImageKind(unifiedLibraryTransfer(textbookResult, {})), 'general');
  // 교과서 메타에는 시험 코드가 붙지 않는다.
  assert.equal(unifiedLibrarySourceMetadata(textbookResult, {}).documentCode, undefined);
  // 클립보드 항목에 담는 출처도 같은 모양.
  assert.equal(sourceImageKind(unifiedLibraryClipOrigin(examResult, {})), 'exam');
});

test('경로2 앱 클립보드: 라이브러리 출처·한글 그림·캔버스 객체 출처를 잃지 않는다', () => {
  const libraryOrigin = unifiedLibraryClipOrigin(examResult, {});
  const viaPanel = clipItemSourceOrigin({ src: 'data:x', origin: libraryOrigin });
  assert.equal(sourceImageKind(viaPanel), 'exam');
  assert.equal(sourceImageKind(clipAiReference({ src: 'data:x', origin: libraryOrigin })), 'exam');
  // 캔버스에서 복사한 라이브러리 그림: main.js가 origin.sourceKind를 문서 종류('pack')로 넣는다 — 예전엔 제목 규칙을 건너뛰었다.
  const canvasCopy = { src: 'data:x', origin: { sourceKind: 'pack', source: unifiedLibrarySourceMetadata(examResult, {}) } };
  assert.equal(sourceImageKind(clipItemSourceOrigin(canvasCopy)), 'exam');
  // origin이 비었어도 캔버스 객체에 문서 출처가 있으면 이어받는다.
  const objectOnly = { src: 'data:x', objects: [{ type: 'image', src: 'data:x', sourceMetadata: unifiedLibrarySourceMetadata(examResult, {}) }] };
  assert.equal(sourceImageKind(clipItemSourceOrigin(objectOnly)), 'exam');
  assert.equal(sourceImageKind(clipAiReference(objectOnly)), 'exam');
  // 한글 시험지에서 복사한 그림(5E_hwp)은 한글에서 바로 연 그림처럼 기출.
  assert.deepEqual(clipItemSourceOrigin({ src: 'data:x', source: '5E_hwp' }), { sourceKind: 'exam-figure' });
  assert.equal(sourceImageKind(clipAiReference({ src: 'data:x', source: '5E_hwp' })), 'exam');
  // 출처 모르는 항목은 그대로 'clipboard'(색 판단에 맡김) — 예전 모양 유지.
  assert.deepEqual(clipAiReference({ src: 'data:image/png;base64,BB' }), { dataUrl: 'data:image/png;base64,BB', name: '클립보드 그림', sourceKind: 'clipboard' });
  assert.equal(sourceImageKind(clipItemSourceOrigin({ src: 'data:x', source: '밖에서' })), '');
});

test('경로2 캔버스 → AI: 고른 그림의 문서 출처를 넘긴다', async () => {
  const image = { id: 'img1', type: 'image', src: 'data:image/png;base64,AA', w: 10, h: 10, sourceMetadata: unifiedLibrarySourceMetadata(examResult, {}) };
  assert.equal(canvasImageSourceMetadata(image).documentCode, 'p12506');
  assert.deepEqual(canvasImageSourceMetadata({ type: 'image' }), {});
  let value = { selectedIds: ['img1'], objects: [image], pages: [{ id: 'p1' }], activePageId: 'p1', layers: [] };
  const state = { get: () => value, subscribe: () => () => {} };
  let opened = null;
  const result = await handSelectedCanvasImageToAi(state, { renderImage: async () => 'data:image/png;base64,QQ', openPanel: async options => { opened = options; } });
  assert.equal(result.status, 'opened');
  const reference = opened.references[0];
  assert.equal(reference.sourceKind, 'canvas-selection');
  assert.equal(reference.source.objectId, 'img1');
  assert.equal(sourceImageKind(reference), 'exam');
});

test('경로2 작업창 보내기·복제: 사용자가 고른 출처 > 가져온 곳을 실어 보낸다', () => {
  const libSource = unifiedLibrarySourceMetadata(examResult, {});
  // 원래 작업에서 사용자가 「교과서·사진」을 골랐으면 받은 작업도 교과서(자동 판단·라이브러리 메타가 덮지 않음).
  const userGeneral = workbenchReferenceSource({ source: libSource, sourceImageKind: 'general' });
  assert.equal(sourceImageKind({ sourceKind: 'workbench', source: userGeneral }), 'general');
  // 출처를 모르는 그림이라도 원래 작업이 기출이었으면 기출.
  assert.equal(sourceImageKind({ sourceKind: 'workbench', source: workbenchReferenceSource({ source: null, sourceImageKind: 'exam' }) }), 'exam');
  // 고른 값이 없으면 예전과 같은 source 그대로.
  assert.equal(workbenchReferenceSource({ source: undefined }), undefined);
  assert.deepEqual(workbenchReferenceSource({ source: { a: 1 } }), { a: 1 });
  // 고치기 전 모양(sourceKind 'workbench' + 문서 종류 'pack'): 문서 출처로 기출을 알아본다.
  assert.equal(sourceImageKind({ sourceKind: 'workbench', source: libSource }), 'exam');
});

test('경로1·5 작업 다시 열기·한꺼번에 변환: 아는 출처가 색 판단보다 먼저, 모르면 색 판단', () => {
  const libraryRef = { sourceKind: 'unified-library', source: unifiedLibrarySourceMetadata(examResult, {}) };
  // 고치기 전: 판단 기록(detectedSourceKind)이 없으면 'general'로 정했다.
  assert.deepEqual(fallbackTaskImageKind([libraryRef]), { kind: 'exam', reason: 'source' });
  assert.equal(knownTaskImageKind([{ sourceKind: 'clipboard' }, libraryRef]), 'exam');
  assert.deepEqual(fallbackTaskImageKind([{ sourceKind: 'clipboard', detectedSourceKind: 'exam' }]), { kind: 'exam', reason: 'color' });
  assert.deepEqual(fallbackTaskImageKind([{ sourceKind: 'clipboard', detectedSourceKind: 'ambiguous' }]), { kind: 'general', reason: 'ambiguous' });
  assert.deepEqual(fallbackTaskImageKind([{ sourceKind: 'clipboard' }]), { kind: '', reason: '' });
  // 사용자 선택을 실어 보낸 그림(imageKind)이 색 판단 기록보다 먼저.
  assert.equal(fallbackTaskImageKind([{ sourceKind: 'workbench', source: { imageKind: 'general' }, detectedSourceKind: 'exam' }]).kind, 'general');
});

function solid(width, height, fill) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) { const [r, g, b] = fill(i % width, Math.floor(i / width)); data.set([r, g, b, 255], i * 4); }
  return data;
}

test('경로3·4 색 판단: 흑백은 기출, 바랜 종이의 흑백 기출도 기출, 색 그림은 교과서', () => {
  const W = 120, H = 90;
  const line = (x, y) => (x % 20 < 3 || y % 15 < 2);
  // 흰 종이 흑백 선화 → 기출
  assert.equal(detectImageSourceKind(solid(W, H, (x, y) => line(x, y) ? [40, 40, 40] : [255, 255, 255]), W, H).kind, 'exam');
  // 누런 종이(조명·스캔)에 찍힌 흑백 기출: 종이와 회색 획이 모두 한쪽 색으로 기울었다.
  const yellow = solid(W, H, (x, y) => line(x, y) ? [150, 140, 105] : [236, 224, 180]);
  const raw = coloredPixelRatio(yellow, W, H);
  assert.ok(raw > SOURCE_DETECT_GENERAL_MIN, `고치기 전 기준으로는 유채색 ${raw}로 교과서였다`);
  assert.ok(estimatePaperTone(yellow, W, H), '옅은 한쪽 색 종이로 알아본다');
  const yellowResult = detectImageSourceKind(yellow, W, H);
  assert.equal(yellowResult.kind, 'exam');
  assert.ok(yellowResult.rawRatio > yellowResult.ratio);
  // 흰 바탕의 색 그림(교과서) → 교과서
  assert.equal(detectImageSourceKind(solid(W, H, (x, y) => (x > 30 && x < 90 && y > 20 && y < 70) ? [220, 60, 50] : [255, 255, 255]), W, H).kind, 'general');
  // 옅은 크림 바탕이어도 뚜렷한 색 칠이 있으면 교과서(종이 색 맞추기가 색을 지우지 않는다)
  assert.equal(detectImageSourceKind(solid(W, H, (x, y) => (x > 30 && x < 90 && y > 20 && y < 70) ? [40, 110, 220] : [250, 244, 225]), W, H).kind, 'general');
  // 바탕 전체가 뚜렷한 하늘색(채널 차이 48 넘음)이면 종이로 보지 않고 맞추지 않는다 → 교과서
  const blue = solid(W, H, (x, y) => line(x, y) ? [30, 30, 30] : [170, 210, 250]);
  assert.equal(estimatePaperTone(blue, W, H), null);
  assert.equal(detectImageSourceKind(blue, W, H).kind, 'general');
});

test('경로5 AI 창: 사용자가 고른 출처는 늦은 색 판단이 덮지 않고, 다시 열기·한꺼번에 변환은 아는 출처를 먼저 본다', async () => {
  const source = await readFile(new URL('../js/ai-panel.js', import.meta.url), 'utf8');
  // 사용자 change(출처 줄·출처 단추·화풍 바꾸기)는 autoSourceDecision을 지운다 — 늦게 끝난 색 판단은 autoSourceDecision이 남아 있을 때만 바꾼다.
  assert.match(source, /imageKindSelect\?\.addEventListener\('change', \(\) => \{\s*if \(!autoKindChange\) autoSourceDecision = null;/);
  assert.match(source, /first\.detectedSourceKind === 'exam' && autoSourceDecision === 'general'[^\n]*\n[^\n]*dispatchAutoKindChange\(\)/);
  // 자동으로 정하는 곳은 표시를 달고 change를 보낸다.
  assert.ok((source.match(/dispatchAutoKindChange\(\);/g) || []).length >= 3);
  // 다시 열기·한꺼번에 변환은 fallbackTaskImageKind(아는 출처 > 색 판단)를 쓴다.
  assert.match(source, /const detected = fallbackTaskImageKind\(tab\.attachments\)\.kind;/);
  assert.match(source, /const detected = fallbackTaskImageKind\(tab\.attachments\)\.kind \|\| 'general';/);
  // 앱 안 클립보드 → AI 창은 공통 출처 규칙을 쓰고, ⌘V로 붙인 5E 복사본은 클립보드 항목의 출처를 이어받는다.
  assert.match(source, /const clipReferenceFor = item => \{ const origin = clipItemSourceOrigin\(item\);/);
  assert.equal((source.match(/const own = await ownClipOriginForPaste\(data\);/g) || []).length, 2);
  // 보내기·복제용 그림에 작업의 출처(사용자 선택 > 가져온 곳)를 싣는다.
  assert.match(source, /sourceImageKind: chosenKind/);
});
