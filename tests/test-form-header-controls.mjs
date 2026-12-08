// 11-28 학교 원안지 양식: 머리말 안에 제목 표가 있는 양식으로 시험지를 묶으면
// ① 엔진 배치 정보의 머리말 표(문단 0·개체 0)를 본문 표로 잘못 보고 「표가 아닙니다」 오류가 났고
// ② 그 오류가 Error가 아닌 글자라 등록 창이 「견본 시험지를 묶는 중입니다…」에 멈춘 채 조용히 실패했다.
// ③ 머리 표가 「어울림」이라 단 나눔 뒤 첫 문항 글이 머리 표 위에 그려졌다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { asError, errorText, guardErrors } from '../assets/exampool/sheet/engine-error.js';
import { formStructure } from '../assets/exampool/sheet/standard-from-hwp.js';
import { nativeLayoutIssues } from '../assets/exampool/sheet/native-layout-check.js';
import { alignFormTop } from '../assets/exampool/sheet/exam-build.js';
import { growCellsToContent } from '../assets/exampool/sheet/typeset-model.js';

const NOT_TABLE = '렌더링 오류: 지정된 컨트롤이 표가 아닙니다';

test('engine errors thrown as plain text become Errors with readable text', async () => {
  const e = asError(NOT_TABLE);
  assert.ok(e instanceof Error);
  assert.equal(e.message, '한글 엔진 오류: 지정된 컨트롤이 표가 아닙니다');
  assert.equal(errorText(undefined), '한글 엔진이 알 수 없는 오류를 냈습니다.');
  const original = new Error('그대로');
  assert.equal(asError(original), original);
  const api = guardErrors({
    sync() { throw NOT_TABLE; },
    async later() { throw NOT_TABLE; },
    ok: x => x + 1,
    get questionId() { return 'q1'; },
  });
  assert.throws(() => api.sync(), e => e instanceof Error && /표가 아닙니다/.test(e.message));
  await assert.rejects(api.later(), e => e instanceof Error && /표가 아닙니다/.test(e.message));
  assert.equal(api.ok(1), 2);
  assert.equal(api.questionId, 'q1', 'getters stay getters');
});

// 원안지 1쪽: 머리말에 제목 표(엔진은 문단 0·개체 0으로 보고), 본문 문단 0에 머리 표(개체 3)와 안내 상자(개체 4), 문단 2부터 문항.
const headerTitle = { type: 'table', secIdx: 0, paraIdx: 0, controlIdx: 0, x: 68, y: 95, w: 835, h: 31, rowCount: 1, colCount: 1, headerFooter: { kind: 'header', outerParaIdx: 0, outerControlIdx: 2 } };
const headTable = { type: 'table', secIdx: 0, paraIdx: 0, controlIdx: 3, x: 65, y: 130, w: 836, h: 121, rowCount: 2, colCount: 9 };
const noteBox = { type: 'table', secIdx: 0, paraIdx: 0, controlIdx: 4, x: 69, y: 259, w: 404, h: 119, rowCount: 1, colCount: 1 };
const bodyTables = new Set([3, 4]);
const tableProps = (s, p, c) => {
  if (p !== 0 || !bodyTables.has(c)) throw NOT_TABLE;
  return JSON.stringify(c === 3 ? { treatAsChar: false, textWrap: 'Square', vertRelTo: 'Paper' } : { treatAsChar: true, textWrap: 'TopAndBottom' });
};

test('form structure ignores tables that live in the page header', () => {
  const texts = ['', '', '1. 그림은 물체의 운동을 나타낸 것이다.', '2. 다음은 실험이다.', '◇ 끝 ◇'];
  const doc = {
    pageCount: () => 1,
    getColumnDef: () => JSON.stringify({ columnCount: 2 }),
    getParagraphCount: () => texts.length,
    getParagraphLength: (_s, p) => texts[p].length,
    getTextRange: (_s, p, a, n) => texts[p].slice(a, a + n),
    getParaPropertiesAt: () => JSON.stringify({}),
    getPageControlLayout: () => JSON.stringify({ controls: [headerTitle, headTable, noteBox] }),
    getCellParagraphCount: (_s, p, c) => { if (p !== 0 || !bodyTables.has(c)) throw NOT_TABLE; return 1; },
    getTextInCell: () => '○ 인쇄 상태를 확인하시오.',
    getHeaderFooterParaInfo: () => JSON.stringify({ ok: true }),
  };
  const s = formStructure(doc);
  assert.equal(s.firstQuestion, 2);
  assert.deepEqual(s.parts.map(p => [p.para, p.ctrl, p.kind]), [[0, 3, 'head'], [0, 4, 'box']], 'the header title table is not the head table');
});

test('cell overflow check skips text inside header tables instead of throwing', () => {
  const headerRun = { text: '2026학년도 문항지', x: 490, y: 100, w: 296, h: 20, fontSize: 20, secIdx: 0, paraIdx: 0, parentParaIdx: 0, cellPath: [{ controlIndex: 0, cellIndex: 0, cellParaIndex: 0 }] };
  let asked = 0;
  const doc = {
    pageCount: () => 1,
    getPageTextLayout: () => JSON.stringify({ runs: [headerRun] }),
    getPageControlLayout: () => JSON.stringify({ controls: [headerTitle, headTable, noteBox] }),
    getTableCellBboxesByPath: () => { asked++; throw '렌더링 오류: 경로[0]: controls[0]가 표가 아닙니다'; },
    getCellPropertiesByPath: () => { throw NOT_TABLE; },
    getPageDef: () => JSON.stringify({ width: 72852, height: 103180, marginLeft: 4820, marginRight: 4820, marginTop: 7088, marginBottom: 3968, marginGutter: 0 }),
    getColumnDef: () => JSON.stringify({ columnCount: 2, spacing: 1420, sameWidth: true }),
    getTableProperties: tableProps,
  };
  assert.doesNotThrow(() => nativeLayoutIssues(doc));
  assert.equal(asked, 0, 'no cell lookup for a table that is not in the body');
});

test('a Square-wrapped head table that column text runs under is switched to top-and-bottom', () => {
  const set = [];
  let wrap = 'Square';
  const runs = () => wrap === 'Square'
    ? [{ text: '4. 그림은 직선 위에서', x: 508, y: 125, w: 380, h: 15, fontSize: 13, secIdx: 0, paraIdx: 15 }]
    : [{ text: '4. 그림은 직선 위에서', x: 508, y: 392, w: 380, h: 15, fontSize: 13, secIdx: 0, paraIdx: 15 }];
  const doc = {
    getPageDef: () => JSON.stringify({ width: 72852, height: 103180, marginLeft: 4820, marginRight: 4820 }),
    getPageControlLayout: () => JSON.stringify({ controls: [headerTitle, headTable, noteBox] }),
    getPageTextLayout: () => JSON.stringify({ runs: runs() }),
    getParaPropertiesAt: () => JSON.stringify({ spacingBefore: 0 }),
    applyParaFormat: () => {},
    getPictureProperties: () => { throw NOT_TABLE; },
    getTableProperties: (s, p, c) => { const t = JSON.parse(tableProps(s, p, c)); if (c === 3) t.textWrap = wrap; return JSON.stringify(t); },
    setTableProperties: (s, p, c, json) => { set.push([p, c, JSON.parse(json)]); if (c === 3 && JSON.parse(json).textWrap) wrap = JSON.parse(json).textWrap; },
    reflowLinesegs: () => {},
  };
  alignFormTop(doc, { bodyStart: 2, columns: 2 });
  assert.deepEqual(set, [[0, 3, { textWrap: 'TopAndBottom' }]], 'only the covered body head table changes; the header-area title is left alone');
});

test('a head table nothing runs under keeps its own wrap', () => {
  const set = [];
  const doc = {
    getPageDef: () => JSON.stringify({ width: 72852, height: 103180, marginLeft: 4820, marginRight: 4820 }),
    getPageControlLayout: () => JSON.stringify({ controls: [headTable, noteBox] }),
    getPageTextLayout: () => JSON.stringify({ runs: [{ text: '3. 그림은 렌치의', x: 508, y: 265, w: 380, h: 15, fontSize: 13, secIdx: 0, paraIdx: 15 }] }),
    getParaPropertiesAt: () => JSON.stringify({ spacingBefore: 0 }),
    applyParaFormat: () => {},
    getPictureProperties: () => { throw NOT_TABLE; },
    getTableProperties: tableProps,
    setTableProperties: (...a) => set.push(a),
    reflowLinesegs: () => {},
  };
  alignFormTop(doc, { bodyStart: 2, columns: 2 });
  assert.deepEqual(set, []);
});

test('growing cells to their text skips cells of header tables', () => {
  const headerRun = { text: '2026학년도', x: 490, y: 100, w: 96, h: 20, fontSize: 20, secIdx: 0, paraIdx: 0, parentParaIdx: 0, cellPath: [{ controlIndex: 0, cellIndex: 0, cellParaIndex: 0 }] };
  const doc = {
    pageCount: () => 1,
    getPageTextLayout: () => JSON.stringify({ runs: [headerRun] }),
    getPageControlLayout: () => JSON.stringify({ controls: [] }), // 12-07 칸 늘리기가 수식 자리도 본다
    getTableProperties: tableProps,
    getTableCellBboxesByPath: () => { throw '렌더링 오류: 경로[0]: controls[0]가 표가 아닙니다'; },
    getCellPropertiesByPath: () => { throw NOT_TABLE; },
    resizeTableCells: () => { throw new Error('should not resize'); },
    reflowLinesegs: () => {},
  };
  assert.equal(growCellsToContent(doc), 0);
});

// 11-28: 학교 틀 수식 끌어올리기 — 표 칸 안 문단의 마지막 줄은 줄이지 않는다(칸이 낮아져 분수 아래쪽이 다음 칸 글과 겹쳤다).
test('lifting tall equations leaves the last line of a table cell paragraph alone', async () => {
  const { liftTallEquations } = await import('../assets/exampool/sheet/typeset-model.js');
  const eq = '<hp:equation baseUnit="1100"><hp:sz width="3000" height="2400"/><hp:script>1 over 1,296,000</hp:script></hp:equation>';
  const seg = v => `<hp:lineseg textpos="0" vertpos="${v}" vertsize="2400" textheight="2400" baseline="2040" spacing="600" horzpos="0" horzsize="20000" flags="393216"/>`;
  const body = `<hp:p id="0"><hp:run>${eq}</hp:run><hp:linesegarray>${seg(0)}${seg(3000)}</hp:linesegarray></hp:p>`;
  const cell = `<hp:p id="1"><hp:run><hp:tbl><hp:tr><hp:tc><hp:subList><hp:p id="2"><hp:run>${eq}</hp:run><hp:linesegarray>${seg(0)}</hp:linesegarray></hp:p></hp:subList></hp:tc></hp:tr></hp:tbl></hp:run><hp:linesegarray>${seg(6000).replace('vertsize="2400"', 'vertsize="1000"').replace('textheight="2400"', 'textheight="1000"')}</hp:linesegarray></hp:p>`;
  const xml = `<hs:sec>${body}${cell}</hs:sec>`;
  const out = liftTallEquations(xml, () => 600);
  const bodyOut = out.slice(0, out.indexOf('<hp:p id="1">')), cellOut = out.slice(out.indexOf('<hp:p id="2">'));
  assert.ok(!/vertsize="2400"/.test(bodyOut.match(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/)[0].split('<hp:lineseg ')[1]), 'body lines with a tall equation are still lifted');
  assert.match(cellOut.match(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/)[0], /vertsize="2400"/, 'the last line in a cell keeps its height');
});

// 1.7.3: 다른 묶기 단계도 머리말·꼬리말 개체와 칸 경로 없이 온 중첩 표를 본문 번호로 쓰지 않는다.
// 실제 엔진(기본 양식 high-b4-2.hwp)에서 머리말 표는 headerFooter가 붙고, 머리말 맨 바깥 글 줄은 문단 번호가 4294967295로 온다.
const HF = { kind: 'header', outerParaIdx: 0, outerControlIdx: 2 };
const NO_PARA = 4294967295;

test('aligning the form top ignores header text, header controls and nested tables without a cell path', async () => {
  const { alignFormTop } = await import('../assets/exampool/sheet/exam-build.js');
  const touched = [];
  const doc = {
    getPageDef: () => JSON.stringify({ width: 72852, height: 103180, marginLeft: 4820, marginRight: 4820 }),
    getParagraphCount: () => 40,
    getPageControlLayout: () => JSON.stringify({ controls: [
      { ...headerTitle, stableIndex: [0, 0, 0] },
      { type: 'table', secIdx: 0, paraIdx: 0, controlIdx: 0, x: 120, y: 87, w: 19, h: 10, headerFooter: HF, stableIndex: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { ...headTable, stableIndex: [0, 0, 3] },
      { type: 'table', secIdx: 0, paraIdx: 1, controlIdx: 0, x: 100, y: 140, w: 20, h: 10, stableIndex: [0, 0, 3, 0, 0, 0, 1, 0, 0] },
    ] }),
    getPageTextLayout: () => JSON.stringify({ runs: [
      { text: '머리말 글자', x: 100, y: 76, w: 80, h: 13, fontSize: 13, secIdx: 0, paraIdx: NO_PARA },
      { text: '1. 그림은', x: 80, y: 260, w: 300, h: 15, fontSize: 13, secIdx: 0, paraIdx: 2 },
    ] }),
    getParaPropertiesAt: (s, p) => { touched.push(['para', p]); return JSON.stringify({ spacingBefore: 0 }); },
    applyParaFormat: (s, p) => touched.push(['apply', p]),
    getPictureProperties: () => { throw NOT_TABLE; },
    getTableProperties: tableProps,
    setTableProperties: (s, p, c) => touched.push(['table', p, c]),
    reflowLinesegs: () => {},
  };
  alignFormTop(doc, { bodyStart: 2, columns: 2 });
  assert.deepEqual(touched, [], 'nothing in the header or inside the head table is moved');
});

test('raised-table repair leaves header tables alone', async () => {
  const { anchorRaisedTables } = await import('../assets/exampool/sheet/typeset-model.js');
  // 본문 문단 2·4에는 글자처럼 놓인 표가 있다. 머리말 표는 문단 3·4(머리말 안 번호)로 온다 — 본문 문단 3에는 표가 없어 엔진이 「표가 아닙니다」를 던진다.
  class Doc {
    pageCount() { return 1; }
    getPageTextLayout() { return JSON.stringify({ runs: [{ text: '앞 글', x: 80, y: 300, w: 300, h: 15, secIdx: 0, paraIdx: 2 }] }); }
    getPageControlLayout() { return JSON.stringify({ controls: [
      { type: 'table', secIdx: 0, paraIdx: 3, controlIdx: 0, x: 68, y: 90, w: 800, h: 30, stableIndex: [0, 0, 0], headerFooter: HF },
      { type: 'table', secIdx: 0, paraIdx: 4, controlIdx: 0, x: 68, y: 60, w: 800, h: 20, stableIndex: [0, 0, 0], headerFooter: HF },
      { type: 'table', secIdx: 0, paraIdx: 2, controlIdx: 0, x: 80, y: 330, w: 300, h: 40, stableIndex: [0, 2, 0] },
    ] }); }
    getTableProperties(s, p, c) { if (c !== 0 || ![2, 4].includes(p)) throw NOT_TABLE; return JSON.stringify({ treatAsChar: true }); }
    free() {}
  }
  const bytes = new Uint8Array([1, 2, 3]);
  const CFB = { read() { throw new Error('should not rewrite the file'); } };
  assert.equal(anchorRaisedTables(bytes, CFB, Doc), bytes);
});

test('table overlap spacing skips header tables', async () => {
  const { spaceTableOverlaps } = await import('../assets/exampool/sheet/typeset-model.js');
  const applied = [];
  const doc = {
    pageCount: () => 1,
    getPageTextLayout: () => JSON.stringify({ runs: [{ text: '본문 첫 줄', x: 80, y: 85, w: 300, h: 15, fontSize: 13, secIdx: 0, paraIdx: 0 }] }),
    getPageControlLayout: () => JSON.stringify({ controls: [{ type: 'table', secIdx: 0, paraIdx: 1, controlIdx: 0, x: 68, y: 90, w: 800, h: 30, headerFooter: HF }] }),
    getTableProperties: () => JSON.stringify({ treatAsChar: true }),
    getParaPropertiesAt: () => JSON.stringify({ spacingBefore: 0 }),
    applyParaFormat: (...a) => applied.push(a),
    reflowLinesegs: () => {},
  };
  assert.equal(spaceTableOverlaps(doc), 0);
  assert.deepEqual(applied, []);
});

test('question boxes and next-page marks do not count header controls', async () => {
  const { itemBoxes, stripHits, placeNextMarks } = await import('../assets/exampool/sheet/exam-build.js');
  const header = { type: 'table', secIdx: 0, paraIdx: 3, controlIdx: 0, x: 500, y: 60, w: 300, h: 30, headerFooter: HF };
  const footer = { type: 'table', secIdx: 0, paraIdx: 3, controlIdx: 0, x: 700, y: 1320, w: 39, h: 20, headerFooter: { kind: 'footer', outerParaIdx: 0, outerControlIdx: 4 } };
  const doc = {
    pageCount: () => 2,
    getPageDef: () => JSON.stringify({ width: 72852, height: 103180, marginLeft: 4820, marginRight: 4820 }),
    getParagraphCount: () => 10,
    getPageTextLayout: p => JSON.stringify({ runs: p ? [] : [{ text: '1. 문항', x: 80, y: 300, w: 300, h: 15, secIdx: 0, paraIdx: 3 }] }),
    getPageControlLayout: () => JSON.stringify({ controls: [header, footer] }),
  };
  const ranges = new Map([['q1', [3, 5]]]);
  const boxes = itemBoxes(doc, ranges, 2);
  assert.deepEqual([...boxes.get('q1').keys()], [0], 'only the body text line makes a piece (no header piece on page 2 or in the right column)');
  assert.equal(boxes.get('q1').get(0).top, 300);
  assert.equal(stripHits(doc, ranges, 1200, 486).size, 0, 'a footer table is not a question reaching the mark strip');
  const imported = [];
  const markDoc = { ...doc, getParagraphCount: () => 10, importParagraphBlock: (_s, json) => { imported.push(JSON.parse(json).request.insertBefore); return JSON.stringify({ ok: false }); } };
  placeNextMarks(markDoc, { source: {}, para: 0 }, 2, ranges);
  assert.deepEqual(imported, [4], 'the mark goes after the body paragraph, not after a header control on the next page');
});
