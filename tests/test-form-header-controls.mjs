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
