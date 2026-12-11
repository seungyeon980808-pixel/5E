// 5E_hwp 도구 모드 3개(10-21): 기본(한글 리본 그대로) · 집중(시험지·학습지에 필요한 것만 + 팔레트) · 없음(종이만).
// 시안 5e-design-mockups/hwp-modes.html. 집중 도구 줄의 단추는 단축키와 같은 명령(runDocumentAction)·팔레트·5E 조판 기능을 부른다.
import { appKeyLabel } from './app-switch-menu.js?v=1.7.0-four-session-integration';
import { runDocumentAction } from './rhwp-exam-shortcuts.js?v=1.7.0-four-session-integration';
import { applyTableAlignment, applyHangingIndent } from './rhwp-exam-table-controls.js?v=1.7.0-four-session-integration';
import { releaseIndent, fitCellPicture, centerPicturesInCells, picturesToGrid, fitTableToColumn, renumberQuestions, relayoutChoices, checkLayout, questionBlocks, moveQuestion, splitQuestions, duplicateQuestion, deleteQuestion, fitWideObjects, keepQuestionsWhole, allQuestionBlocks, fillColumns, CHOICE_COMBOS, insertChoiceCombo, questionRegion, moveQuestionTo, findFrameOverlaps, fixFrameOverlaps } from './rhwp-exam-layout-tools.js?v=1.7.0-four-session-integration';
import { showConfirm } from './ui-dialogs.js?v=1.7.0-four-session-integration';
import { safeSvg } from '../assets/exampool/sheet/svg-safe.js?v=1.7.0-four-session-integration';
import { installExamMarks, marksButtonHtml, marksEnabled, setMarksEnabled } from './rhwp-exam-marks.js?v=1.7.0-four-session-integration';
// ExamPool 조판 엔진은 무거워서(exam-build·native-hwpx) 「ExamPool 시험지 열기」를 누를 때만 불러온다.
const examPoolOpen = () => import('./rhwp-exam-exampool-open.js?v=1.7.0-four-session-integration');
import { applyScienceScripts, fixUnitGaps } from './rhwp-exam-science-text.js?v=1.7.0-four-session-integration';
import { insertExamHeader, setQuestionSpacing, extraChecks, BOX_PRESETS, insertBox, insertAnswerLines, insertRubric, setColumns, setPaper, STEMS, shadeHeaderRow, PAGE_NUMBER_STYLES, insertPageNumbers, unifyQuestionFonts, fitEquationSizes, underlineNegativeWords, examSummary, insertRunningHeader, pickQuestionsCopy, TABLE_PRESETS, insertTablePreset } from './rhwp-exam-worksheet.js?v=1.7.0-four-session-integration';
import { inspectorMarkup, leftToolsMarkup, installInspector, installLeftTools, simpleSegButtons, simpleOn, setSimpleMode } from './rhwp-exam-inspector.js?v=1.7.0-four-session-integration';
import { SYMBOL_ROW, SYMBOL_TABS, SYMBOL_CHUNKS, symbolCells, recentSymbols, rememberSymbol } from './rhwp-exam-symbols.js?v=1.7.0-four-session-integration';

const MODE_KEY = '5e.hwp.toolMode';
// 문서의 모든 쪽을 엔진 SVG로 그려 숨은 틀에서 인쇄 창을 연다(portable 글자 폭 — 화면용 보조 측정이 켜져 있으면 SVG 그리기가 거부됨).
export async function printNativePages(bridge, ctx, pdf) {
  try { await printNativePagesNow(bridge, ctx, pdf); } catch (error) { ctx.message(`인쇄 창을 열지 못했습니다: ${error.message}`); }
}
async function printNativePagesNow(bridge, ctx, pdf) {
  const w = bridge.wasm, d = w.borrowDocumentHandle(), count = d.pageCount();
  if (!count) { ctx.message('인쇄할 쪽이 없습니다.'); return; }
  // 1.7.3 보안 점검: 5E_exam과 같이 엔진 SVG를 문서에 쓰기 전에 소독한다(링크는 http(s)만, on*·script·foreignObject 제거).
  const svgOf = i => safeSvg(typeof w.withPortableMetrics === 'function' ? w.withPortableMetrics(() => d.renderPageSvg(i)) : d.renderPageSvg(i));
  const mm = v => v / 7200 * 25.4;
  // F146: 쪽마다 제 구역의 용지 크기로 — getPageDef는 쪽이 아니라 구역 번호를 받으므로 쪽 정보의 구역으로 읽는다(가로 구역·B4 구역이 첫 쪽 크기로 찍히던 것).
  const sections = new Map(), sizeOfSection = sec => {
    if (!sections.has(sec)) { let def; try { def = JSON.parse(d.getPageDef(sec)); } catch { def = null; } sections.set(sec, def && def.width > 0 && def.height > 0 ? [mm(def.width), mm(def.height)] : null); }
    return sections.get(sec);
  };
  const sizes = Array.from({ length: count }, (_, i) => {
    let sec = 0; try { const info = JSON.parse(d.getPageInfo(i)); if (Number.isInteger(info?.sectionIndex)) sec = info.sectionIndex; } catch { /* 구역을 못 읽으면 첫 구역 */ }
    return sizeOfSection(sec) || sizeOfSection(0) || [210, 297];
  });
  const [wmm, hmm] = sizes[0];
  // 11-06: 쪽마다 SVG 안 이름(body-clip·cell-clip 등)을 다르게 — 같은 문서의 쪽끼리도 이름이 겹쳐 다른 쪽의 잘라내기를 쓸 수 있었다.
  const unique = (svg, pre) => svg.replace(/\bid="([^"]+)"/g, (m, id) => `id="${pre}${id}"`).replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${pre}${id})`).replace(/(xlink:href|href)="#([^"]+)"/g, (m, attr, id) => `${attr}="#${pre}${id}"`);
  const pages = Array.from({ length: count }, (_, i) => unique(svgOf(i), `p${i + 1}-`).replace(/<svg\b([^>]*)\swidth="[^"]*"/, '<svg$1').replace(/<svg\b([^>]*)\sheight="[^"]*"/, '<svg$1'));
  const frame = document.createElement('iframe'); frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; frame.setAttribute('aria-hidden', 'true'); document.body.append(frame);
  const out = frame.contentDocument, mmText = ([w, h]) => `${w.toFixed(1)}mm ${h.toFixed(1)}mm`, size = mmText([wmm, hmm]);
  // 용지 크기마다 이름 있는 쪽 규칙(@page 이름)을 하나씩 — 같은 크기끼리는 규칙을 나눠 쓴다.
  const kinds = [...new Set(sizes.map(mmText))];
  const pageRules = kinds.map((k, n) => `@page paper${n}{size:${k};margin:0}.paper${n}{page:paper${n};width:${k.split(' ')[0]};height:${k.split(' ')[1]}}`).join('');
  out.open(); out.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>시험지</title><style>@page{size:${size};margin:0}html,body{margin:0}.p{break-after:page;overflow:hidden}${pageRules}.p svg{width:100%;height:100%;display:block}</style></head><body>${pages.map((svg, i) => `<div class="p paper${kinds.indexOf(mmText(sizes[i]))}">${svg}</div>`).join('')}</body></html>`); out.close();
  await new Promise(r => setTimeout(r, 300)); frame.contentWindow.focus(); frame.contentWindow.print();
  setTimeout(() => frame.remove(), 60000);
  ctx.message(`${count}쪽 인쇄 창을 열었습니다${pdf ? ' · 인쇄 창에서 「PDF로 저장」을 고르세요' : ''}.`);
}
const MODES = [['basic', '기본', '한글 리본 그대로(모든 기능)'], ['focus', '집중', '시험지·학습지에 필요한 것만 + 팔레트'], ['none', '없음', '도구 없이 종이만']];
const LINE_SPACINGS = [100, 130, 150, 160, 180, 200, 250];
const HIGHLIGHT = '#fff176';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 단추: [표시(HTML), 설명, 실행] 또는 '|'(나눔줄). 실행은 (ctx, button) => 결과.
function focusTabs(ctx) {
  const cmd = action => () => ctx.command(action);
  const tool = (key, arg) => () => ctx.palette?.tool(key, arg);
  const doc = fn => () => ctx.withBridge(fn);
  return {
    text: [
      ['font'], ['size'], '|',
      ['<b>가</b>', '굵게 (⌘B)', cmd('format:bold')], ['<i>가</i>', '기울임 (⌘I)', cmd('format:italic')], ['<u>가</u>', '밑줄 (⌘U)', cmd('format:underline')],
      ['x<sup>2</sup>', '위 첨자 (Alt+Shift+P)', cmd('format:superscript')], ['x<sub>2</sub>', '아래 첨자 (Alt+Shift+S)', cmd('format:subscript')],
      ['H₂O 첨자', '문서 전체 화학식·이온·단위에 첨자 자동(H2O→H₂O, Fe3+→Fe³⁺, m/s2→m/s², S1→S₁) — 글자는 그대로', doc(b => { const n = applyScienceScripts(b); ctx.message(n ? `첨자 ${n}곳을 입혔습니다(실행 취소 ⌘Z).` : '첨자를 입힐 화학식·단위를 찾지 못했습니다.'); })], '|',
      ['자간<span class="t">−</span>', '자간 줄이기 (Alt+Shift+N)', cmd('format:char-spacing-decrease')], ['자간<span class="t">+</span>', '자간 늘리기 (Alt+Shift+W)', cmd('format:char-spacing-increase')],
      ['⇥| 한 줄', '한 줄 맞춤: 줄 끝에 넘친 한두 글자를 자간으로 줄 안에 넣기 (팔레트 자간 맞춤)', tool('spacing_fit')], '|',
      ['형광펜', '고른 글자에 형광펜', () => ctx.highlight(HIGHLIGHT)], ['형광펜<span class="t">×</span>', '형광펜 지우기', () => ctx.highlight('#ffffff')],
      ['모양 복사', '모양 복사·적용 (Alt+C)', cmd('edit:format-copy')],
    ],
    para: [
      ['왼쪽', '왼쪽 정렬', cmd('format:align-left')], ['가운데', '가운데 정렬', cmd('format:align-center')], ['양쪽', '양쪽 정렬', cmd('format:align-justify')],
      ['spacing'],
      ['문단↑<span class="t">+</span>', '문단 위 간격 2pt 늘리기', () => ctx.paraSpacing('spacingBefore', 2)], ['문단↑<span class="t">−</span>', '문단 위 간격 2pt 줄이기', () => ctx.paraSpacing('spacingBefore', -2)],
      ['문단↓<span class="t">+</span>', '문단 아래 간격 2pt 늘리기', () => ctx.paraSpacing('spacingAfter', 2)], ['문단↓<span class="t">−</span>', '문단 아래 간격 2pt 줄이기', () => ctx.paraSpacing('spacingAfter', -2)],
      ['내어쓰기', '빠른 내어쓰기: 커서 앞 글자 폭만큼 둘째 줄부터 들여 맞춤 (Shift+Tab)', doc(b => { if (!applyHangingIndent(b)) throw new Error('이 줄에는 내어 쓸 앞부분이 없습니다. 「ㄱ.」「①」 같은 이름표가 있는 줄이나, 맞출 글자 뒤에 커서를 두세요.'); })],
      ['들여쓰기', '첫 줄 들여쓰기 한 글자 (Ctrl+F6)', cmd('para:indent-in')], ['¶', '조판 부호 보기 켜기·끄기', cmd('view:ctrl-mark')],
    ],
    table: [
      ['표 넣기', '표 넣기 (Ctrl+N, T)', cmd('table:create')], '|',
      ['+행', '아래에 줄 넣기 (표 안 Ctrl+Enter)', cmd('table:insert-row-below')], ['−행', '줄 지우기 (표 안 Ctrl+Backspace)', cmd('table:delete-row')],
      ['+칸', '오른쪽에 칸 넣기', cmd('table:insert-col-right')], ['−칸', '칸 지우기', cmd('table:delete-col')], '|',
      ['합치기', '셀 합치기 (셀 고르고 M)', cmd('table:cell-merge')], ['나누기', '셀 나누기 (셀 고르고 S)', cmd('table:cell-split')],
      ['높이 같게', '고른 셀 높이 같게 (H)', cmd('equal-height')], ['너비 같게', '고른 셀 너비 같게 (W)', cmd('equal-width')], '|',
      ['머리 줄 음영', '커서가 있는 표의 첫 줄에 음영·굵게', doc(b => ctx.message(`머리 줄 ${shadeHeaderRow(b)}칸에 음영을 넣었습니다.`))],
      ['표 가운데', '표를 가운데로', doc(b => applyTableAlignment(b, 'center'))],
      ['단 폭 맞춤', '표를 단 폭에 맞추기(칸 비율 그대로)', doc(b => { if (!fitTableToColumn(b)) ctx.message('이미 단 폭에 맞습니다.'); })],
      ['셀 칠', '셀 테두리·배경', cmd('table:cell-props')],
      ['엑셀 표', '엑셀에서 복사한 표를 마크다운 창에 붙여 넣으면 한글 표로 바뀝니다 (팔레트)', tool('convert')],
    ],
    pic: [
      ['그림 화면에서 넣기', '그림 화면(5E_image)에서 영역을 골라 지금 커서 자리에 넣기 — 예전 아래 막대 「한글에 넣기」', () => ctx.actions.insertFromImage()],
      ['그림 파일', '그림 파일 넣기 (Ctrl+N, I)', cmd('insert:image')], ['그림 설정', '그림 크기·글과 어울림·여백', (_, button) => ctx.openPictureSettings(button)], '|',
      ['칸 너비 맞춤', '표 칸 안 그림을 칸 너비에 맞춤(여백 3mm 남김)', doc(b => { if (!fitCellPicture(b)) ctx.message('이미 칸 너비에 맞습니다.'); })],
      ['칸 안 가운데', '표 칸 안에서 그림만 있는 문단을 모두 가운데로', doc(b => ctx.message(`그림 ${centerPicturesInCells(b)}개를 칸 가운데로 놓았습니다.`))],
      ['2×N 나란히', '커서 문단의 그림 여러 개를 2×N 표로(윗줄 그림·아랫줄 캡션 (가)(나))', doc(b => ctx.message(`그림 ${picturesToGrid(b)}개를 나란히 놓았습니다. 캡션을 고쳐 쓰세요.`))], '|',
      ['흑백·300dpi', '그림 스타일 8종: 흑백·여백 정리·300dpi (팔레트 사진)', tool('manager', '사진')],
      ['원본 편집', '그림 원본 편집 → 5E_image에서 고치고 돌아옴', () => ctx.actions.edit()],
      ['글 앞·뒤', '그림을 글 앞·뒤로 띄우기(개체 속성 창의 배치)', cmd('format:object-properties')],
    ],
    item: [
      ['문항 틀', '문항 틀 넣기 — 수능·학교 양식 (팔레트)', tool('manager', '템플릿')],
      ['발문', '자주 쓰는 발문 넣기(평가원 과학탐구 꼴)', (_, button) => ctx.openPicker(button, 'stem')],
      ['〈보기〉', '〈보기〉 상자 넣기(마크다운 창에 틀을 채워 둠)', tool('markdown', '보기:\nㄱ: \nㄴ: \nㄷ: ')],
      ['내어쓰기', '〈보기〉·선지 줄에서 누르면 「ㄱ. 」「① 」 이름표 폭만큼 둘째 줄을 내어 씀(커서는 그 줄 어디든)', doc(b => { if (!applyHangingIndent(b)) throw new Error('이 줄에는 「ㄱ.」「①」 같은 이름표가 없습니다. 맞출 글자 뒤에 커서를 두고 다시 누르세요.'); })], '|',
      ['ㄱㄴㄷ 선지', '〈보기〉 ㄱㄴㄷ·학생 A B C 조합 선지 다섯 개를 커서 줄 뒤에 5열로 넣기', (_, button) => ctx.openPicker(button, 'combo')], ['선지 자동', '선지 길이를 보고 5열·3열·1열 중 한 줄에 들어가는 배열로', doc(b => ctx.message(`선지를 ${relayoutChoices(b, 'auto')}열로 놓았습니다.`))], ['선지 1열', '선지를 한 줄에 하나씩', doc(b => relayoutChoices(b, 1))], ['3열', '선지 3열(①②③ / ④⑤)', doc(b => relayoutChoices(b, 3))], ['5열', '선지 5열(한 줄)', doc(b => relayoutChoices(b, 5))], '|',
      ['번호 다시', '문항 번호 1부터 다시 매기기', doc(b => ctx.message(`문항 번호 ${renumberQuestions(b)}곳을 고쳤습니다.`))],
      ['쪽 나누기', '쪽 나누기 (Ctrl+Enter)', cmd('page:break')],
      ['수식', '수식 넣기 (Ctrl+N, M)', cmd('insert:equation')],
    ],
    sheet: [
      ['상자', '개념 정리·탐구 활동·생각해 보기·주의·유의 사항 상자(제목 줄 음영)와 표 틀(KWL·비교·실험 결과·용어)을 커서 문단 뒤에 넣기', (_, button) => ctx.openPicker(button, 'box')],
      ['답란', '서술형 답을 쓰는 줄(3·5·8줄)을 커서 문단 뒤에 넣기', (_, button) => ctx.openPicker(button, 'lines')],
      ['평가 기준표', '평가 요소 | 상 | 중 | 하 표를 커서 문단 뒤에 넣기', doc(b => ctx.message(`평가 기준표(${insertRubric(b)}줄)를 넣었습니다.`))],
    ],
    layout: [
      ['시험지 머리', '문서 맨 앞에 제목 줄과 학년·반·번호·이름 칸 넣기', (_, button) => ctx.openHeaderForm(button)],
      ['문항 간격', '두 번째 문항부터 문항 위 간격을 한꺼번에 맞추기', (_, button) => ctx.openSpacingForm(button)],
      ['단 채우기', '단마다 남는 빈 공간을 그 단 문항 사이에 고르게 나누기(풀이 공간 맞추기, 다시 눌러도 같음)', doc(b => { const r = fillColumns(b); ctx.message(r.columns ? `단 ${r.columns}곳의 문항 사이 빈 공간을 고르게 나눴습니다.` : '나눌 빈 공간이 있는 단이 없습니다(단마다 문항이 둘 이상이어야 합니다).'); })], '|',
      ['1단', '모든 쪽을 1단으로', doc(b => ctx.message(`${setColumns(b, 1)}단으로 바꿨습니다.`))], ['2단', '모든 쪽을 2단으로(단 사이 8mm) — 시험지 기본', doc(b => ctx.message(`${setColumns(b, 2)}단으로 바꿨습니다.`))],
      ['용지', '용지 크기 A4·B4·A3 (여백·방향은 그대로)', (_, button) => ctx.openPicker(button, 'paper')],
      ['쪽 번호·머리말', '모든 쪽 아래 가운데에 쪽 번호(- 1 -, 1 / 4 …) — 다시 누르면 모양만 바뀜 · 쪽 위 머리말(시험 이름)도 여기서', (_, button) => ctx.openPicker(button, 'pagenum')], '|',
      // 5E_hwp 안 편집기에는 파일 명령(인쇄 등)이 등록되지 않아 이 두 단추가 늘 「이 위치에서는 해당 단축키를 사용할 수 없습니다」였다(10-26).
      // 5E_exam 인쇄와 같은 방식: 엔진이 그린 쪽(SVG)을 실제 용지 크기로 인쇄 창에 — PDF는 인쇄 창의 「PDF로 저장」.
      ['인쇄', '인쇄 창 열기', doc(b => printNativePages(b, ctx, false))], ['PDF로 저장', 'PDF로 저장(인쇄 창에서 「PDF로 저장」)', doc(b => printNativePages(b, ctx, true))],
    ],
  };
}

// 「⋯ 더 보기」: 자주 쓰지 않지만 한글 리본을 켜지 않고도 닿아야 하는 것(기능 목록의 ○ 항목).
const MORE = {
  sheet: [['찾아 바꾸기', '찾아 바꾸기 (Ctrl+H)', 'edit:find-replace'], ['문자표 전체', '한글 문자표 창', 'insert:symbols'], ['글상자', '글상자 넣기', 'insert:textbox'], ['각주', '각주 넣기', 'insert:footnote']],
  text: [['장평 −', '장평 줄이기 (Alt+Shift+J)', 'format:char-ratio-decrease'], ['장평 +', '장평 늘리기 (Alt+Shift+K)', 'format:char-ratio-increase'], ['글자 모양 창', '글자 모양 전체 설정(글자색·테두리 등) (Alt+L)', 'format:char-shape'], ['문단 모양 창', '문단 모양 전체 설정 (Alt+T)', 'format:para-shape'],
    ['문단 번호', '문단 번호 켜기·끄기', 'format:toggle-numbering'], ['글머리표', '글머리표 켜기·끄기', 'format:toggle-bullet'],
    ['왼쪽 여백 +1pt', '왼쪽 여백 늘이기 (Ctrl+Alt+F6)', 'para:left-increase'], ['왼쪽 여백 −1pt', '왼쪽 여백 줄이기 (Ctrl+Alt+F5)', 'para:left-decrease'],
    ['오른쪽 여백 +1pt', '오른쪽 여백 늘이기', 'para:right-increase'], ['오른쪽 여백 −1pt', '오른쪽 여백 줄이기', 'para:right-decrease'],
    ['오른쪽 정렬', '오른쪽 정렬', 'format:align-right'], ['취소선', '취소선', 'format:strikethrough'],
    ['찾아 바꾸기', '찾아 바꾸기 (Ctrl+H)', 'edit:find-replace'], ['격자 보기', '격자 보기 켜기·끄기', 'view:toggle-grid'], ['문단 부호', '문단 부호 보기 켜기·끄기', 'view:para-mark']],
  table: [['위에 줄', '위에 줄 넣기', 'table:insert-row-above'], ['왼쪽에 칸', '왼쪽에 칸 넣기', 'table:insert-col-left'],
    ['표 지우기', '표 전체 지우기', 'table:delete'], ['표 나누기', '표를 커서 줄에서 나누기', 'table:split'],
    ['셀 범위 고르기', '셀 고르기 시작 (표 안 F5)', 'extend-cells'], ['표 빠져나오기', '표 밖으로 나가기 (Shift+Esc)', 'exit-table'],
    ['표 왼쪽으로', '표를 왼쪽으로', 'table-align-left'], ['표 오른쪽으로', '표를 오른쪽으로', 'table-align-right']],
  pic: [['캡션 넣기', '그림 아래 캡션 넣기', 'insert:caption-bottom'], ['캡션 없애기', '캡션 없애기', 'insert:caption-none'],
    ['그림 지우기', '고른 그림 지우기', 'insert:picture-delete'], ['좌우 뒤집기', '그림 좌우 뒤집기', 'insert:flip-horz'], ['오른쪽으로 90°', '그림 오른쪽으로 돌리기', 'insert:rotate-cw']],
  item: [['문항을 그림으로', '커서가 있는 문항을 고해상도 PNG로 내려받기(PPT·학습 앱에 붙이기, [정답]·[해설] 줄은 빼고)', 'x:question-image'], ['모든 문항 그림(zip)', '문항마다 PNG 한 장씩 zip으로 내려받기(복습 PPT·문제 은행용)', 'x:all-question-images'], ['고른 문항만 새 파일로', '「3, 5, 7-9」처럼 고른 번호의 문항만 남긴 사본(번호 다시) — 오답·보충 학습지', 'x:pick-questions'], ['마크다운 → 문항', '마크다운 → 한글 문항 (팔레트)', 'tool:convert'], ['엑셀 문항', '엑셀 문항 목록 → 한글 (팔레트)', 'tool:exam_excel'], ['단 나누기', '단 나누기 (Ctrl+Shift+Enter)', 'page:column-break'], ['머리말', '머리말 만들기·고치기', 'page:header-create'], ['꼬리말', '꼬리말 만들기·고치기', 'page:footer-create'], ['머리말·꼬리말 닫기', '머리말·꼬리말 편집 마치기', 'page:headerfooter-close'],
    ['쪽 번호 넣기', '지금 자리에 쪽 번호 넣기', 'page:insert-field-pagenum'], ['전체 쪽 수', '지금 자리에 전체 쪽 수 넣기', 'page:insert-field-totalpage'],
    ['각주', '각주 넣기', 'insert:footnote'], ['미주', '미주 넣기', 'insert:endnote'], ['글상자', '글상자 넣기', 'insert:textbox'],
    ['단 설정', '단 수·간격 설정', 'page:col-settings'], ['쪽 설정', '용지·여백 설정', 'page:setup'], ['문자표 전체', '한글 문자표 창', 'insert:symbols']],
  layout: [['쪽 테두리', '쪽 테두리·배경', 'page:page-border'], ['쪽 설정', '용지·여백 설정', 'page:setup'], ['단 설정', '단 수·간격 설정', 'page:col-settings'],
    ['머리말', '머리말 만들기·고치기', 'page:header-create'], ['꼬리말', '꼬리말 만들기·고치기', 'page:footer-create'], ['쪽 번호 넣기', '지금 자리에 쪽 번호 넣기', 'page:insert-field-pagenum']],
};

export function installExamModes(panel, services) {
  const { getBridge, message, run } = services;
  let mode = (() => { try { return localStorage.getItem(MODE_KEY); } catch { return null; } })();
  if (!MODES.some(([m]) => m === mode)) mode = 'focus';
  let syncTimer = 0;

  // ── 맨 위 줄: 모드 고르기 ──
  const modes = document.createElement('span');
  modes.className = 'exam-modes'; modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', '도구 모드');
  modes.innerHTML = MODES.map(([m, label, tip], i) => `<button type="button" data-exam-mode="${m}" aria-pressed="false" title="${esc(tip)} (${appKeyLabel(i + 4)})">${label}</button>`).join('');
  const actionsNav = panel.querySelector('.exam-actions');
  const sep = document.createElement('span'); sep.className = 'exam-top-sep exam-modes-sep'; sep.setAttribute('aria-hidden', 'true');
  actionsNav.before(sep, modes);
  // 12-11 A25(E-28): 간단·전체(⌥0)는 모드 고르개 바로 옆 하나 — 집중 모드에서만 뜻이 있어(오른쪽 인스펙터·왼쪽 5E 기능) 그때만 보인다.
  const simpleSeg = document.createElement('span');
  simpleSeg.className = 'exam-modes exam-simple-seg'; simpleSeg.setAttribute('role', 'group'); simpleSeg.setAttribute('aria-label', '간단 · 전체 (⌥0)');
  simpleSeg.innerHTML = simpleSegButtons();
  modes.after(simpleSeg);
  const syncSimpleSeg = () => { const on = simpleOn(); simpleSeg.querySelectorAll('[data-ei-simple]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.eiSimple === '1') === on))); };
  simpleSeg.addEventListener('click', event => { const b = event.target.closest('[data-ei-simple]'); if (b) setSimpleMode(b.dataset.eiSimple === '1'); });
  window.addEventListener('5e:hwp-simple', syncSimpleSeg); syncSimpleSeg();

  // ── 집중 도구 줄 ──
  const bar = document.createElement('div');
  bar.className = 'exam-focusbar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', '집중 편집 도구');
  // 10-23 지적 11: 위쪽 도구 줄 → 오른쪽 인스펙터(한글에 있는 기능: 글자·문단·표·그림, 고른 대상에 따라 바뀜).
  // 5E 기능(문항·학습지·판짜기)은 왼쪽 칸 맨 위로 옮겼다(leftTools). 아래쪽: 조판 부호·기호·양식 저장·점검.
  // 10-23 다시 하기: 시안 hwp-inspector.html 그대로 — 글자·문단 / 표 / 그림 / 쪽 네 칸, 이름 + 값 칸(−/값/+) 줄, 맨 아래 문자표·조판 부호.
  bar.classList.add('exam-inspector'); bar.setAttribute('aria-label', '인스펙터 — 고른 글·표·그림·쪽 설정');
  bar.innerHTML = inspectorMarkup();
  // 도구 줄은 문서 쪽 열 맨 위(왼쪽 칸 옆). 시험지 iframe(#exam-studio)은 옮기지 않는다 — 옮기면 다시 읽힌다.
  panel.querySelector('#exam-studio').after(bar);
  // 왼쪽 칸 맨 위: 5E 기능(새 시험지 · 모드 · 내용 넣기 · 자동 다듬기 · 모드 도구 · 문서의 그림 · 점검·양식 저장)
  const leftTools = document.createElement('section');
  leftTools.className = 'exam-left-tools'; leftTools.setAttribute('aria-label', '5E 기능');
  leftTools.innerHTML = leftToolsMarkup();
  panel.querySelector('.exam-sidebar .exam-header').after(leftTools);
  // 좁은 화면(900px 이하): 인스펙터는 오른쪽에서 밀어 여는 서랍 — 오른쪽 가장자리 「도구」로 열고 닫는다.
  const inspToggle = document.createElement('button');
  inspToggle.type = 'button'; inspToggle.className = 'exam-insp-toggle'; inspToggle.textContent = '도구'; inspToggle.setAttribute('aria-expanded', 'false'); inspToggle.title = '인스펙터(글자·문단·표·그림·쪽) 열기·닫기';
  inspToggle.addEventListener('click', () => { const open = !panel.classList.contains('insp-open'); panel.classList.toggle('insp-open', open); inspToggle.setAttribute('aria-expanded', String(open)); inspToggle.textContent = open ? '닫기' : '도구'; });
  panel.querySelector('.exam-body').append(inspToggle);
  const peek = document.createElement('button');
  peek.type = 'button'; peek.className = 'exam-peek'; peek.hidden = true; peek.textContent = '☰ 도구 보기';
  peek.title = `집중 모드로 돌아가기 (${appKeyLabel(5)})`;
  panel.querySelector('.exam-body').append(peek);

  // ── 떠 있는 창(기호·점검) ──
  const pop = document.createElement('div');
  pop.className = 'exam-pop'; pop.hidden = true; pop.setAttribute('role', 'dialog');
  panel.append(pop);
  const closePop = () => { pop.hidden = true; pop.innerHTML = ''; };

  // 1.7.1 B6: 편집기는 떴는데 문서가 없으면 code를 붙여 던진다 — 5E_hwp가 파일 메뉴(새 시험지·열기)를 펼친다.
  const bridgeOrThrow = () => { const b = getBridge(); if (!b) throw new Error('시험지 편집기를 준비하는 중입니다. 잠시 뒤 다시 누르세요.'); if (!b.input) throw Object.assign(new Error('먼저 시험지를 여세요.'), { code: 'no-document' }); return b; };
  // 조판 부호(빨간 V·초록 선·투명 표 선) — 기본 꺼짐, 필요할 때만 켜고 끈다. 편집기가 새로 뜨면 다시 붙인다.
  const topMarksButton = document.createElement('button');
  topMarksButton.type = 'button';
  topMarksButton.className = 'exam-marks-top';
  topMarksButton.dataset.examMarks = '';
  topMarksButton.setAttribute('aria-pressed', String(marksEnabled()));
  topMarksButton.title = '조판 보조 표시 켜기·끄기 (⌥⌘8) — 고정 띄어쓰기(빨간 V)·내어쓰기 기준선(초록 선)·투명 표 테두리';
  topMarksButton.innerHTML = '조판 부호';
  topMarksButton.style.cssText = 'height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--exam-line,#d0d7de);background:transparent;color:inherit;font:500 12px/1 var(--font-sans,sans-serif);cursor:pointer;margin-left:6px;';
  // 12-08: 위쪽 「겹침 정리」 단추는 뺐다 — 조판 점검 결과의 「겹친 본문 바로 내리기」와 같은 일(덜어내기).
  simpleSeg.after(topMarksButton);
  const marksButtons = () => [...panel.querySelectorAll('[data-exam-marks]')];
  const applyTransparentBorders = on => {
    const b = getBridge();
    if (!b?.wasm?.doc || typeof b.wasm.setShowTransparentBorders !== 'function') return;
    b.showEditingBorders = !!on;
    try {
      b.wasm.setShowTransparentBorders(!!on);
      b.editor?.element?.contentDocument?.querySelectorAll('[data-cmd="view:border-transparent"]').forEach(btn => btn.classList.toggle('active', !!on));
      b.deps?.eventBus?.emit('document-view-changed');
    } catch {}
  };
  const syncMarksButton = on => {
    for (const btn of marksButtons()) {
      btn.setAttribute('aria-pressed', String(on));
      if (btn === topMarksButton) {
        btn.style.background = on ? 'var(--ds-selected)' : 'transparent';
        btn.style.borderColor = on ? 'var(--ds-line-strong)' : 'var(--exam-line,#d0d7de)';
        btn.style.color = on ? 'var(--ds-selected-ink,var(--ds-ink))' : 'inherit';
      }
    }
    applyTransparentBorders(on);
  };
  syncMarksButton(marksEnabled());
  let marks = null, marksBridge = null;
  const attachMarks = () => { const b = getBridge(); if (!b?.input || b === marksBridge) return; marks?.dispose(); marksBridge = b; applyTransparentBorders(marksEnabled()); marks = installExamMarks(b, { onToggle: syncMarksButton, onIndent: (para, point) => openIndentMenu(para, point) }); };
  setInterval(attachMarks, 2500); attachMarks();
  // 11-06 사용자: 초록 선(내어쓰기 기준점)을 누르면 「들여쓰기 해제 / 이 문항 전체 해제」. ⌘Z로 되돌린다.
  function openIndentMenu(para, point) {
    pop.className = 'exam-pop exam-indentpop';
    pop.innerHTML = `<div class="exam-pop-head">내어쓰기</div><button type="button" data-indent-release="para">들여쓰기 해제<small>이 문단만</small></button><button type="button" data-indent-release="question">이 문항 전체 해제<small>이 문항의 모든 문단·표 칸</small></button>`;
    pop.hidden = false;
    const p = panel.getBoundingClientRect(), w = pop.offsetWidth || 200, h = pop.offsetHeight || 120;
    pop.style.left = `${Math.round(Math.max(8, Math.min(point.x - p.left + 8, p.width - w - 8)))}px`;
    pop.style.top = `${Math.round(Math.max(8, Math.min(point.y - p.top + 8, p.height - h - 8)))}px`;
    pop.dataset.indentPara = JSON.stringify(para);
    pop.querySelector('[data-indent-release]')?.focus();
  }
  document.addEventListener('pointerdown', event => { if (!pop.hidden && pop.dataset.indentPara && !pop.contains(event.target)) { closePop(); delete pop.dataset.indentPara; } }, true);
  pop.addEventListener('click', event => {
    const button = event.target.closest('[data-indent-release]'); if (!button) return;
    const para = JSON.parse(pop.dataset.indentPara || 'null'), scope = button.dataset.indentRelease; closePop(); delete pop.dataset.indentPara;
    if (!para) return;
    void run(() => { const n = releaseIndent(bridgeOrThrow(), para, scope); ctx.message(n ? `내어쓰기 ${n}곳을 해제했습니다 · 실행 취소 ⌘Z` : '해제할 내어쓰기가 없습니다.'); refocus(); });
  });
  for (const btn of marksButtons()) btn.addEventListener('click', () => { const on = !marksEnabled(); setMarksEnabled(on); syncMarksButton(on); });
  window.addEventListener('5e:typeset-marks', event => syncMarksButton(event.detail?.on ?? marksEnabled()));
  const studio = () => getBridge()?.editor?.element?.contentDocument || null;
  const refocus = () => { try { getBridge()?.input?.focus?.(); } catch {} };
  const documentBase = () => (services.documentName?.() || '문항').replace(/[\\/:*?"<>|]/g, '_');
  // 문항 하나를 그림으로(쪽 그림은 pages에, 쪽 배치는 layouts에 담아 다시 쓴다). {blob, width, height} 또는 null
  // 1.7.3 2차 점검: 3배로 그린 쪽 캔버스(A4 한 쪽 약 47MB)를 끝까지 쥐고 있어 30쪽이면 1.4GB였다 — 다른 쪽으로 넘어가면 앞 쪽은 비운다.
  const dropPages = pages => { for (const [index, canvas] of pages) { canvas.width = canvas.height = 0; pages.delete(index); } };
  async function questionShot(b, d, q, pages, layouts = null) {
    const region = questionRegion(d, q, layouts); if (!region) return null;
    const host = b.editor?.element?.contentDocument || document, scale = 3;
    if (!pages.has(region.page)) { dropPages(pages); const page = host.createElement('canvas'); b.wasm.renderPageToCanvas(region.page, page, scale); pages.set(region.page, page); }
    const page = pages.get(region.page), out = document.createElement('canvas'), k = page.width / region.width;
    out.width = Math.round(region.w * k); out.height = Math.round(region.h * k);
    const g = out.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height);
    g.drawImage(page, Math.round(region.x * k), Math.round(region.y * k), out.width, out.height, 0, 0, out.width, out.height);
    const shot = { blob: await new Promise(resolve => out.toBlob(resolve, 'image/png')), width: out.width, height: out.height };
    out.width = out.height = 0;
    return shot;
  }
  const ctx = {
    palette: services.palette, actions: services.actions, message, refocus,
    openPictureSettings: anchor => services.openPictureSettings(anchor),
    withBridge: fn => fn(bridgeOrThrow()),
    command(action) {
      const b = bridgeOrThrow();
      let failure = null;
      runDocumentAction(b, action, { notify: (text, code) => { failure = Object.assign(new Error(text), code ? { code } : {}); } });
      if (failure) throw failure;
      refocus();
    },
    highlight(color) { const b = bridgeOrThrow(); b.deps.eventBus.emit('format-char', { shadeColor: color }); refocus(); },
    paraSpacing(name, deltaPt) {
      const b = bridgeOrThrow(), input = b.input, para = input.getParaProperties();
      // 문단 위·아래 간격은 쓴 값(1pt=200)의 1/75로 돌려준다(여백은 1/150이라 다르다 — 10-21 실측).
      // 돌려주는 값은 소수 한 자리라 조금 어긋난다 — 0.5pt(100) 단위로 맞춘 뒤 더한다.
      const units = Math.max(0, Math.round((para?.[name] || 0) * 75 / 100) * 100 + deltaPt * 200), pt = units / 200;
      input.applyParaFormat({ [name]: units });
      message(`${name === 'spacingBefore' ? '문단 위' : '문단 아래'} 간격 ${pt}pt`);
      refocus();
    },
    // 문항을 그림으로: 스튜디오 문서(글꼴이 올라 있는 곳)의 캔버스에 쪽을 3배로 그려 문항 영역만 잘라 PNG로.
    async questionImage(b) {
      const d = b.wasm.borrowDocumentHandle(), at = b.input.cursor.getPosition(), sec = at.sectionIndex ?? 0, para = at.cellPath?.length ? (at.parentParaIndex ?? at.paragraphIndex) : at.paragraphIndex;
      const q = allQuestionBlocks(d).find(x => x.sec === sec && x.start <= para && para < x.end);
      if (!q) throw new Error('그림으로 만들 문항 안에 커서를 두세요.');
      const pages = new Map(); let shot;
      try { shot = await questionShot(b, d, q, pages); } finally { dropPages(pages); }
      services.download(shot.blob, `${documentBase()}-${q.label.replace(/\s+/g, '')}.png`);
      message(`${q.label}을 그림(${shot.width}×${shot.height})으로 내려받습니다.`);
    },
    // 모든 문항을 그림으로: 문항별 PNG를 zip 하나로(쪽은 한 번씩만 그린다).
    async allQuestionImages(b) {
      const d = b.wasm.borrowDocumentHandle(), blocks = allQuestionBlocks(d);
      if (!blocks.length) throw new Error('문단 머리에 「1.」처럼 번호가 붙은 문항을 찾지 못했습니다.');
      const { zipSync } = await import('../vendor/fflate/index.js'), pages = new Map(), layouts = new Map(), files = {};
      let n = 0;
      try { for (const q of blocks) { const shot = await questionShot(b, d, q, pages, layouts); if (shot) files[`${String(++n).padStart(2, '0')}-${q.label.replace(/\s+/g, '')}.png`] = new Uint8Array(await shot.blob.arrayBuffer()); } }
      finally { dropPages(pages); }
      services.download(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), `${documentBase()}-문항그림.zip`);
      message(`문항 ${Object.keys(files).length}개를 그림으로 묶어 내려받습니다.`);
    },
    openHeaderForm: anchor => openForm(anchor, 'header'),
    openSpacingForm: anchor => openForm(anchor, 'spacing'),
    openPicker: (anchor, kind) => openForm(anchor, kind),
    insertText(text) {
      const palette = services.palette;
      if (palette?.native) return palette.native.insertChar(text, palette.native.capture());
      bridgeOrThrow().insertText(text);
    },
  };

  // 오른쪽 인스펙터·왼쪽 5E 칸 동작은 rhwp-exam-inspector.js(값 읽기·누르기). 인스펙터 칸 이름(text·table·pic·page)을 「더 보기」 목록 열쇠로 쓴다.
  let tab = 'text';
  const inspector = installInspector(bar, { ctx, getBridge, run, studio, onPane: p => { tab = p; } });
  const left = installLeftTools(leftTools, { ctx, run, focusTabs, palette: services.palette, actions: { newDocument: () => panel.querySelector('[data-exam-action="new"]')?.click() } });
  bar.addEventListener('click', event => { const more = event.target.closest('[data-ei-more]'); if (more) openMore(more); });
  leftTools.addEventListener('click', event => { const more = event.target.closest('[data-el-more]'); if (more) openMore(more, left.mode); });
  // 1.7.3 밤샘 점검: 아무것도 안 해도 0.5초마다 글자·문단(표 칸이면 표 5가지) 속성을 엔진에서 읽어 인스펙터를 다시 칠했다.
  // 문서 판·커서·고른 그림·칸·글꼴 목록이 그대로면 건너뛴다(누른 뒤의 sync는 각 단추가 따로 부른다).
  let idleSyncKey = '';
  setInterval(() => {
    if (panel.hidden || mode !== 'focus') { idleSyncKey = ''; return; }
    const b = getBridge();
    if (!b?.input || b.input.isComposing) return;
    inspector.follow();
    let key = '';
    try { key = [b.generation, b.revision, JSON.stringify(b.input.getCursorPosition()), JSON.stringify(b.input.cursor?.getSelectedPictureRef?.() || null), inspector.pane, studio()?.getElementById('font-name')?.options.length ?? -1, document.activeElement?.dataset?.eiFont !== undefined].join('|'); } catch { key = ''; }
    if (key && key === idleSyncKey) return;
    idleSyncKey = key; inspector.sync();
  }, 750);
  // ── 기호 창 ──
  let symbolTab = Object.keys(SYMBOL_TABS)[0];
  function openSymbols(anchor) {
    const cell = (s, cls = '') => `<button type="button" class="exam-sym ${cls}" data-exam-sym="${esc(s)}" title="${esc(s)}">${esc(s.startsWith('위첨자') ? s.slice(-1) + 'ˢᵘᵖ' : s)}</button>`;
    const recent = recentSymbols();
    const grid = symbolTab === '조각' ? SYMBOL_CHUNKS.map(s => cell(s, 'chunk')).join('') : symbolCells(SYMBOL_TABS[symbolTab]).map(c => cell(c.s, c.rare ? 'rare' : '')).join('');
    pop.className = 'exam-pop exam-sympop';
    pop.innerHTML = `<div class="exam-pop-head">특수기호 <small>기출 3년 많이 쓴 순 · 누르면 커서 자리에 넣음</small></div>
      <div class="exam-symrow">${SYMBOL_ROW.map(s => cell(s, s.length > 1 ? 'wide' : '')).join('')}</div>
      ${recent.length ? `<div class="exam-symrecent"><span>최근</span>${recent.map(s => cell(s)).join('')}</div>` : ''}
      <div class="exam-symtabs" role="tablist">${[...Object.keys(SYMBOL_TABS), '조각'].map(k => `<button type="button" role="tab" data-exam-symtab="${esc(k)}" aria-selected="${k === symbolTab}">${esc(k)}</button>`).join('')}<button type="button" data-exam-symmore title="예전 hwpPalette의 기호 425개·이름으로 찾기">전체 기호…</button></div>
      <div class="exam-symgrid">${grid}</div>
      <div class="exam-pop-foot">흐린 기호 = 3년 기출엔 드물지만 수업 자료용 · ＝～＋－는 평가원식 전각 · Esc로 닫기</div>`;
    place(anchor);
  }
  function place(anchor) {
    pop.hidden = false;
    const p = panel.getBoundingClientRect(), a = anchor.getBoundingClientRect(), w = pop.offsetWidth || 440;
    pop.style.top = `${Math.round(a.bottom - p.top + 6)}px`;
    pop.style.left = `${Math.round(Math.max(8, Math.min(a.right - p.left - w, p.width - w - 8)))}px`;
    // 아래 자리가 모자라면(인스펙터 아래쪽 「⋯ 더 보기」 등) 단추 위로 띄운다 — 창이 화면 밖으로 나가 누를 수 없던 문제(10-23).
    const h = pop.offsetHeight;
    if (a.bottom + 6 + h > window.innerHeight - 8) pop.style.top = `${Math.round(Math.max(8, a.top - p.top - h - 6))}px`;
  }
  async function insertSymbol(s) {
    const b = bridgeOrThrow();
    if (s.startsWith('위첨자')) {
      // 위 첨자 모양까지: 한 글자 넣은 뒤 그 글자를 골라 위 첨자를 걸고 커서를 뒤로 돌린다.
      await ctx.insertText(s.slice(-1));
      const at = b.input.getCursorPosition(), from = { ...at, charOffset: Math.max(0, at.charOffset - 1) };
      if (b.input.cursor.selectRange?.(from, at) === false) throw new Error('이 자리에서는 위 첨자 모양을 걸 수 없습니다. 글자는 넣었습니다.');
      ctx.command('format:superscript');
      b.input.cursor.moveTo(at); b.input.updateCaret?.();
    } else if (s === '‘’') {
      await ctx.insertText('‘’');
      const at = b.input.getCursorPosition(); b.input.cursor.moveTo({ ...at, charOffset: Math.max(0, at.charOffset - 1) }); b.input.updateCaret?.();
    } else await ctx.insertText(s);
    rememberSymbol(s);
    refocus();
  }
  pop.addEventListener('click', event => {
    const tabButton = event.target.closest('[data-exam-symtab]');
    if (tabButton) { symbolTab = tabButton.dataset.examSymtab; openSymbols(bar.querySelector('[data-exam-fx="symbols"]') || bar); return; }
    if (event.target.closest('[data-exam-symmore]')) { closePop(); services.palette?.tool('manager', '특수기호'); return; }
    const sym = event.target.closest('[data-exam-sym]');
    if (sym) { void run(() => insertSymbol(sym.dataset.examSym)); return; }
    const more = event.target.closest('[data-exam-more]');
    if (more) { const [, , action] = MORE[pop.dataset.moreKey][Number(more.dataset.examMore)]; closePop(); void run(async () => runMore(action)); return; }
    const jump = event.target.closest('[data-exam-jump]');
    if (jump) {
      const issue = lastIssues[Number(jump.dataset.examJump)];
      void run(async () => { const b = bridgeOrThrow(); b.input.cursor.moveTo(issue.at); b.input.updateCaret?.(); refocus(); });
    }
  });
  pop.addEventListener('mousedown', event => { if (!event.target.closest('input,select,textarea')) event.preventDefault(); }); // 누를 때 문서 커서를 잃지 않게(입력 칸은 예외)

  // ── 더 보기 창 ──
  // 「⋯ 더 보기」: 이 칸에서 값 칸으로 옮기지 않은 단추(모양 복사·형광펜 지우기·표 넣기·그림 나란히 등) + 자주 안 쓰는 한글 기능.
  const OLD = { text: ['text', 'para'], table: ['table'], pic: ['pic'], page: [] };
  const moreKey = () => tab === 'page' ? 'layout' : tab === 'pic' ? 'pic' : tab === 'table' ? 'table' : 'text';
  let shownOldItems = [];
  function oldItems() { const all = focusTabs(ctx); return (OLD[tab] || []).flatMap(k => all[k]).filter(it => it !== '|' && it.length > 1); }
  function openMore(anchor, modeKey = '') {
    if (!pop.hidden && pop.dataset.kind === 'more') { closePop(); return; }
    pop.dataset.kind = 'more'; pop.dataset.moreKey = modeKey || moreKey();
    // 10-26 결정(H4): 칸에 이미 단추로 보이는 기능(굵게·정렬·첨자·자간 등)은 「더 보기」에서 뺀다 — 같은 단추가 두 곳에 있어 헷갈렸다.
    // 칸 단추의 설명(단축키 괄호 앞)·이름이 같으면 같은 기능으로 본다. 원래 순번(data-exam-old)은 그대로 둔다.
    // 움직이는 양이 다른 것(칸 「문단 위」 −/＋는 1pt, 「더 보기」 「문단 위 간격 2pt」)은 다른 기능이라 남는다.
    const key = t => String(t || '').replace(/\s*[(（].*$/, '').replace(/\s+/g, '').toLowerCase();
    const paneRoot = anchor?.closest('.ei-pane') || document;
    const shown = new Set();
    // 칸 안 모든 단추(이름·설명), 그리고 줄 이름과 짝지은 이름(「정렬」+「오른쪽」, 「장평」+「줄이기」)을 모은다.
    for (const b of paneRoot.querySelectorAll('button')) {
      if (b.closest('.exam-morepop') || b.matches('[data-ei-more]')) continue;
      const names = [b.title, b.getAttribute('aria-label'), b.textContent].map(key).filter(Boolean);
      const label = key(b.closest('.ei-row')?.querySelector('label')?.textContent);
      for (const n of names) { shown.add(n); if (label) { shown.add(label + n); shown.add(n + label); } }
    }
    // 누를 때 칸이 바뀌어도(사파리는 누르는 순간 커서 칸으로 돌아감) 그릴 때의 목록으로 실행한다.
    shownOldItems = modeKey ? [] : oldItems();
    const olds = shownOldItems.map((item, i) => [item, i]).filter(([[label, tip]]) => !shown.has(key(tip)) && !shown.has(key(label)));
    pop.className = 'exam-pop exam-morepop';
    const names = { text: '글자·문단', table: '표', pic: '그림', page: '쪽', item: '문항', sheet: '학습지', layout: '판짜기' };
    pop.innerHTML = `<div class="exam-pop-head">더 보기 <small>${esc(names[modeKey || tab] || '')}</small></div>
      <div class="exam-morelist">${olds.map(([[label, tip], i]) => `<button type="button" data-exam-old="${i}" title="${esc(tip)}">${label}</button>`).join('')}${(MORE[pop.dataset.moreKey] || []).map((item, i) => [item, i]).filter(([[label, tip]]) => modeKey || (!shown.has(key(tip)) && !shown.has(key(label)))).map(([[label, tip], i]) => `<button type="button" data-exam-more="${i}" title="${esc(tip)}">${esc(label)}</button>`).join('')}</div>
      <div class="exam-pop-foot">모든 기능은 「기본」 모드의 한글 리본에도 있습니다 · Esc로 닫기</div>`;
    place(anchor);
  }
  pop.addEventListener('click', event => { const old = event.target.closest('[data-exam-old]'); if (!old) return; const item = shownOldItems[Number(old.dataset.examOld)]; if (!item) return; closePop(); void run(async () => { await item[2](ctx, old); }); });
  function runMore(action) {
    if (action.startsWith('tool:')) return services.palette?.tool(action.slice(5));
    if (action === 'x:question-image') return ctx.questionImage(bridgeOrThrow());
    if (action === 'x:all-question-images') return ctx.allQuestionImages(bridgeOrThrow());
    if (action === 'x:pick-questions') return openForm(bar, 'pick');
    if (action === 'table-align-left' || action === 'table-align-right') return ctx.withBridge(b => applyTableAlignment(b, action.slice(12)));
    return ctx.command(action);
  }

  // ── 작은 입력 창(시험지 머리·문항 간격) ──
  const HEADER_KEY = '5e.hwp.examHeader';
  function openForm(anchor, kind) {
    if (!pop.hidden && pop.dataset.kind === kind) { closePop(); return; }
    pop.dataset.kind = kind;
    pop.className = 'exam-pop exam-formpop';
    if (kind === 'header') {
      let saved = {}; try { saved = JSON.parse(localStorage.getItem(HEADER_KEY) || '{}'); } catch {}
      pop.innerHTML = `<div class="exam-pop-head">시험지 머리 <small>문서 맨 앞에 넣음 · 다음에도 기억</small></div>
        <label class="exam-field"><span>시험 이름</span><input data-exam-form="title" value="${esc(saved.title || '2026학년도 1학기 중간고사')}"></label>
        <label class="exam-field"><span>과목</span><input data-exam-form="subject" value="${esc(saved.subject || '')}" placeholder="예: 통합과학"></label>
        <label class="exam-field"><span>학년</span><input data-exam-form="grade" value="${esc(saved.grade || '')}" placeholder="예: 1" inputmode="numeric"></label>
        <div class="exam-form-actions"><button type="button" data-exam-form-submit>넣기</button></div>`;
    } else if (kind === 'box') {
      pop.innerHTML = `<div class="exam-pop-head">상자 <small>커서 문단 뒤에 넣음</small></div>
        <div class="exam-morelist">${BOX_PRESETS.map(([title]) => `<button type="button" data-exam-box="${esc(title)}">${esc(title)}</button>`).join('')}</div>
        <div class="exam-pop-head exam-pop-sub">표 틀 <small>머리 줄 음영 · 커서 문단 뒤</small></div>
        <div class="exam-morelist">${TABLE_PRESETS.map(([name]) => `<button type="button" data-exam-tpreset="${esc(name)}">${esc(name)}</button>`).join('')}</div>`;
    } else if (kind === 'stem') {
      pop.innerHTML = `<div class="exam-pop-head">자주 쓰는 발문 <small>누르면 커서 자리에 넣음</small></div>
        <div class="exam-stemlist">${STEMS.map((t, i) => `<button type="button" data-exam-stem="${i}">${esc(t)}</button>`).join('')}</div>`;
    } else if (kind === 'paper') {
      pop.innerHTML = `<div class="exam-pop-head">용지 <small>여백·방향은 그대로</small></div>
        <div class="exam-morelist exam-three">${['A4', 'B4', 'A3'].map(n => `<button type="button" data-exam-paper="${n}">${n}</button>`).join('')}</div>`;
    } else if (kind === 'combo') {
      pop.innerHTML = `<div class="exam-pop-head">조합 선지 <small>커서 줄 뒤에 5열로</small></div>
        <div class="exam-stemlist">${CHOICE_COMBOS.map((c, i) => `<button type="button" data-exam-combo="${i}">${c.map((t, k) => `${'①②③④⑤'[k]} ${esc(t)}`).join('&nbsp;&nbsp;')}</button>`).join('')}</div>`;
    } else if (kind === 'pick') {
      pop.innerHTML = `<div class="exam-pop-head">고른 문항만 새 파일로 <small>오답·보충 학습지 · 지금 문서는 그대로</small></div>
        <label class="exam-field"><span>문항 번호</span><input data-exam-pick placeholder="예: 3, 5, 7-9" inputmode="numeric" autocomplete="off"></label>
        <div class="exam-form-actions"><button type="button" data-exam-pick-submit>내려받기</button></div>`;
    } else if (kind === 'pagenum') {
      let savedHeader = {}; try { savedHeader = JSON.parse(localStorage.getItem(HEADER_KEY) || '{}'); } catch {}
      pop.innerHTML = `<div class="exam-pop-head">쪽 번호 <small>모든 쪽 아래 가운데</small></div>
        <div class="exam-morelist exam-three">${Object.entries(PAGE_NUMBER_STYLES).map(([k, t]) => `<button type="button" data-exam-pagenum="${k}">${esc(t)}</button>`).join('')}</div>
        <div class="exam-pop-head exam-pop-sub">머리말 <small>모든 쪽 위 가운데 한 줄(시험 이름 등) · 비우면 지움</small></div>
        <label class="exam-field"><span>머리말</span><input data-exam-runhead value="${esc([savedHeader.title, savedHeader.subject].filter(Boolean).join(' '))}"></label>
        <div class="exam-form-actions"><button type="button" data-exam-runhead-submit>머리말 넣기</button></div>`;
    } else if (kind === 'lines') {
      pop.innerHTML = `<div class="exam-pop-head">서술형 답란 <small>줄 수</small></div>
        <div class="exam-morelist exam-three">${[3, 5, 8].map(n => `<button type="button" data-exam-lines="${n}">${n}줄</button>`).join('')}</div>`;
    } else {
      pop.innerHTML = `<div class="exam-pop-head">문항 간격 <small>두 번째 문항부터 문항 위 간격</small></div>
        <div class="exam-morelist">${[6, 10, 14, 20, 28].map(pt => `<button type="button" data-exam-spacing="${pt}">${pt}pt</button>`).join('')}</div>`;
    }
    place(anchor);
    pop.querySelector('input')?.focus();
  }
  pop.addEventListener('click', event => {
    if (event.target.closest('[data-exam-keepwhole]')) { closePop(); void run(async () => { const { moved, left } = keepQuestionsWhole(bridgeOrThrow()); message(`문항 ${moved}개를 다음 단(쪽)으로 넘겼습니다.${left ? ` 단보다 긴 문항 ${left}개는 그대로 두었습니다.` : ''}`); }); return; }
    if (event.target.closest('[data-exam-fixneg]')) { closePop(); void run(async () => message(`발문의 부정 표현 ${underlineNegativeWords(bridgeOrThrow())}곳에 밑줄을 그었습니다.`)); return; }
    if (event.target.closest('[data-exam-fixunit]')) { closePop(); void run(async () => message(`숫자와 단위 사이 ${fixUnitGaps(bridgeOrThrow())}곳을 띄어 썼습니다(실행 취소 ⌘Z).`)); return; }
    if (event.target.closest('[data-exam-fixeq]')) { closePop(); void run(async () => message(`수식 ${fitEquationSizes(bridgeOrThrow())}개의 크기를 둘레 글자에 맞췄습니다.`)); return; }
    if (event.target.closest('[data-exam-fixfont]')) { closePop(); void run(async () => message(`문항 ${unifyQuestionFonts(bridgeOrThrow())}개의 글꼴·크기를 대부분 문항에 맞췄습니다.`)); return; }
    if (event.target.closest('[data-exam-fixoverlap]')) { closePop(); void run(async () => message(`머리 틀과 겹친 본문 ${fixFrameOverlaps(bridgeOrThrow())}곳을 아래로 내렸습니다(실행 취소 ⌘Z).`)); return; }
    if (event.target.closest('[data-exam-fixwide]')) { closePop(); void run(async () => message(`넓은 그림·표 ${fitWideObjects(bridgeOrThrow())}개를 단 폭에 맞췄습니다.`)); return; }
    const stem = event.target.closest('[data-exam-stem]');
    if (stem) { const text = STEMS[Number(stem.dataset.examStem)]; closePop(); void run(async () => { await ctx.insertText(text); refocus(); }); return; }
    const combo = event.target.closest('[data-exam-combo]');
    if (combo) { const i = Number(combo.dataset.examCombo); closePop(); void run(async () => { insertChoiceCombo(bridgeOrThrow(), i); refocus(); }); return; }
    if (event.target.closest('[data-exam-pick-submit]')) {
      const text = pop.querySelector('[data-exam-pick]')?.value || '';
      closePop(); void run(async () => { const r = pickQuestionsCopy(bridgeOrThrow(), text); services.download(new Blob([r.bytes], { type: 'application/vnd.hancom.hwpx' }), `${documentBase()}-${r.numbers.length}문항.hwpx`); message(`${r.numbers.join(', ')}번 문항 ${r.count}개만 남긴 사본을 내려받습니다(번호는 1부터 다시).`); }); return;
    }
    if (event.target.closest('[data-exam-runhead-submit]')) { const text = pop.querySelector('[data-exam-runhead]')?.value || ''; closePop(); void run(async () => { const line = insertRunningHeader(bridgeOrThrow(), text); message(line ? `모든 쪽 머리말을 「${line}」로 넣었습니다.` : '머리말 글을 지웠습니다.'); }); return; }
    const pagenum = event.target.closest('[data-exam-pagenum]');
    if (pagenum) { const style = pagenum.dataset.examPagenum; closePop(); void run(async () => message(`모든 쪽 아래에 쪽 번호(${insertPageNumbers(bridgeOrThrow(), style)})를 넣었습니다.`)); return; }
    const paper = event.target.closest('[data-exam-paper]');
    if (paper) { const name = paper.dataset.examPaper; closePop(); void run(async () => message(`용지를 ${setPaper(bridgeOrThrow(), name)}로 바꿨습니다.`)); return; }
    const tpreset = event.target.closest('[data-exam-tpreset]');
    if (tpreset) { const name = tpreset.dataset.examTpreset; closePop(); void run(async () => message(`「${insertTablePreset(bridgeOrThrow(), name)}」을 넣었습니다.`)); return; }
    const box = event.target.closest('[data-exam-box]'), lineCount = event.target.closest('[data-exam-lines]');
    if (box) { const title = box.dataset.examBox; closePop(); void run(async () => message(`「${insertBox(bridgeOrThrow(), title)}」 상자를 넣었습니다. 아래 칸에 내용을 쓰세요.`)); return; }
    if (lineCount) { const n = Number(lineCount.dataset.examLines); closePop(); void run(async () => message(`서술형 답란 ${insertAnswerLines(bridgeOrThrow(), n)}줄을 넣었습니다.`)); return; }
    const spacing = event.target.closest('[data-exam-spacing]');
    if (spacing) { const pt = Number(spacing.dataset.examSpacing); closePop(); void run(async () => message(`문항 ${setQuestionSpacing(bridgeOrThrow(), pt)}곳의 위 간격을 ${pt}pt로 맞췄습니다.`)); return; }
    if (event.target.closest('[data-exam-form-submit]')) {
      const value = name => pop.querySelector(`[data-exam-form="${name}"]`)?.value || '';
      const form = { title: value('title'), subject: value('subject'), grade: value('grade') };
      try { localStorage.setItem(HEADER_KEY, JSON.stringify(form)); } catch {}
      closePop(); void run(async () => message(`시험지 머리 「${insertExamHeader(bridgeOrThrow(), form)}」를 넣었습니다.`));
    }
  });
  // 입력 칸에서 Enter = 그 창의 넣기 단추(한글 조합 중에는 무시).
  pop.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.target.tagName !== 'INPUT') return;
    const submit = pop.querySelector('[data-exam-form-submit],[data-exam-pick-submit],[data-exam-runhead-submit]');
    if (submit) { event.preventDefault(); submit.click(); }
  });

  // ── 점검 창 ──
  let lastIssues = [];
  // 점검 결과에 맞는 「한 번에 고치기」 단추들
  const FIXES = [
    [/머리 틀과 본문 글자가 겹/, '<button type="button" data-exam-fixoverlap>겹친 본문 바로 내리기</button>'],
    [/단 폭보다 넓습니다/, '<button type="button" data-exam-fixwide>넓은 그림·표 모두 단 폭에 맞추기</button>'],
    [/경계에서 나뉩니다/, '<button type="button" data-exam-keepwhole>나뉜 문항 다음 단으로 넘기기</button>'],
    [/글꼴이 다릅니다/, '<button type="button" data-exam-fixfont>문항 글꼴 맞추기</button>'],
    [/수식 \d+개의 크기가/, '<button type="button" data-exam-fixeq>수식 크기 맞추기</button>'],
    [/단위 사이 띄어쓰기가 빠진/, '<button type="button" data-exam-fixunit>숫자·단위 띄어 쓰기</button>'],
    [/부정 표현 .*밑줄이 없습니다/, '<button type="button" data-exam-fixneg>부정 표현에 밑줄</button>'],
  ];
  const fixButtons = issues => { const html = FIXES.filter(([re]) => issues.some(issue => re.test(issue.text))).map(([, button]) => button).join(''); return html ? `<div class="exam-form-actions">${html}</div>` : ''; };
  function openCheck(anchor) {
    let summary = '';
    { const b = bridgeOrThrow(), d = b.wasm.borrowDocumentHandle();
      const overlaps = findFrameOverlaps(d).map(h => ({ text: `${h.page + 1}쪽 ${h.col + 1}단 머리 틀과 본문 글자가 겹칩니다(${h.pushPx}px).`, at: { sectionIndex: h.sec, paragraphIndex: h.paraIdx, charOffset: 0 } }));
      lastIssues = [...overlaps, ...checkLayout(b), ...extraChecks(d), ...splitQuestions(d)]; summary = examSummary(d); }
    pop.className = 'exam-pop exam-checkpop';
    pop.innerHTML = `<div class="exam-pop-head">조판 점검 <small>${lastIssues.length ? `${lastIssues.length}곳 · 누르면 그 자리로` : '고칠 곳이 없습니다'}</small></div>
      ${summary ? `<p class="exam-check-summary">${esc(summary)}</p>` : ''}
      ${lastIssues.length ? `<ol class="exam-checklist">${lastIssues.map((issue, i) => `<li><button type="button" data-exam-jump="${i}" ${issue.at ? '' : 'disabled'}>${esc(issue.text)}</button></li>`).join('')}</ol>` : '<p class="exam-pop-empty">넓은 그림·표, 흐린 그림, 채우지 않은 빈칸, 문항 번호 빠짐·겹침을 살폈습니다.</p>'}
      ${fixButtons(lastIssues)}
      <div class="exam-pop-foot">Esc로 닫기</div>`;
    place(anchor);
  }
  const fxClick = event => {
    const b = event.target.closest('[data-exam-fx]'); if (!b) return;
    const kind = b.dataset.examFx;
    if (!pop.hidden && pop.dataset.kind === kind) { closePop(); return; }
    pop.dataset.kind = kind;
    if (kind === 'symbols') { try { bridgeOrThrow(); openSymbols(b); } catch (error) { if (error.code === 'no-document' && services.offerDocument) services.offerDocument(); else message(error.message, true); } }
    else if (kind === 'check') void run(async () => openCheck(b));
    else if (kind === 'capture') { closePop(); services.palette?.tool('capture'); }
  };
  bar.addEventListener('click', fxClick); leftTools.addEventListener('click', fxClick);
  document.addEventListener('mousedown', event => { if (!pop.hidden && !event.target.closest('.exam-pop,[data-exam-fx]')) closePop(); }, true);

  // 왼쪽 칸 「만드는 순서」는 없앴다(10-24 사용자: 없어도 쓸 수 있음).

  // ── 왼쪽 칸 문항 목록: 누르면 그 문항으로, ↑↓로 순서 바꾸기(번호는 다시 매김) ──
  const outline = document.createElement('section');
  outline.className = 'exam-outline'; outline.setAttribute('aria-label', '문항 목록');
  const figuresHeading = [...panel.querySelectorAll('.exam-sidebar h2')].find(h => h.textContent.includes('문서의 그림'));
  // 문항 목록 · 문서의 그림은 왼쪽 5E 칸의 묶음 자리로 + [그림 | 문항] 탭 전환(숨긴 탭은 WASM 스캔 생략).
  const outlineSlot = leftTools.querySelector('.el-outline-slot');
  const figsSlot = leftTools.querySelector('.el-figs-slot');
  { const hint = panel.querySelector('.exam-sidebar .exam-hint'), figs = panel.querySelector('#exam-figures'); figsSlot.append(...[figuresHeading, hint, figs].filter(Boolean)); outlineSlot.append(outline); { const dock = panel.querySelector('.palette-dock'); if (dock) leftTools.querySelector('.el-palette-slot').append(dock); } if (figuresHeading) { figuresHeading.innerHTML = '문서의 그림 <em>5E에서 보낸 것</em>'; figuresHeading.className = 'el-h'; } }
  let sideTab = 'figs';
  const sideTabs = document.createElement('div');
  sideTabs.className = 'exam-side-tabs';
  sideTabs.setAttribute('role', 'tablist');
  sideTabs.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:6px 0 8px;padding:3px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid var(--ds-line-strong,#30363d);';
  sideTabs.innerHTML = `<button type="button" role="tab" data-side-tab="figs" aria-selected="true" style="min-height:0;height:26px;padding:0 8px;border:0;border-radius:6px;font:600 12px/1 var(--font-sans,sans-serif);cursor:pointer;background:var(--ds-selected-strong,#1e3252);color:var(--ds-ink,#fff);">그림</button><button type="button" role="tab" data-side-tab="outline" aria-selected="false" style="min-height:0;height:26px;padding:0 8px;border:0;border-radius:6px;font:500 12px/1 var(--font-sans,sans-serif);cursor:pointer;background:transparent;color:var(--ds-ink-3,#8b949e);">문항</button>`;
  figsSlot.before(sideTabs);
  const applySideTab = (next) => {
    sideTab = next;
    figsSlot.hidden = next !== 'figs';
    outlineSlot.hidden = next !== 'outline';
    for (const btn of sideTabs.querySelectorAll('[data-side-tab]')) {
      const on = btn.dataset.sideTab === next;
      btn.setAttribute('aria-selected', String(on));
      btn.style.background = on ? 'var(--ds-selected-strong,#1e3252)' : 'transparent';
      btn.style.color = on ? 'var(--ds-ink,#fff)' : 'var(--ds-ink-3,#8b949e)';
      btn.style.fontWeight = on ? '600' : '500';
    }
    if (next === 'outline') renderOutline();
  };
  sideTabs.addEventListener('click', ev => { const b = ev.target.closest('[data-side-tab]'); if (b) applySideTab(b.dataset.sideTab); });
  applySideTab('figs');
  let outlineTimer = 0, outlineHtml = null;
  function renderOutline() {
    const b = getBridge(); if (!b?.input || panel.hidden || sideTab !== 'outline') return;
    let blocks = [];
    try { blocks = allQuestionBlocks(b.wasm.borrowDocumentHandle()); } catch { return; }
    outline.hidden = !blocks.length;
    // 1.7.3 2차 점검: 글을 고칠 때마다 목록을 통째로 다시 만들었다 — 만들 HTML이 지난번과 같으면 건너뛴다(초점·끌기 표시도 그대로 남는다).
    const html = `<h2>문항 <small>${blocks.length}</small></h2><ol class="exam-qlist">${blocks.map((q, i) => `<li><button type="button" class="exam-q" data-exam-q="${i}" draggable="${q.group ? 'false' : 'true'}" title="${esc(`${q.label} ${q.preview} — 끌어서 옮기기 · ⌥↑↓로 순서 바꾸기`)}">${q.group && q.start !== q.head ? `<small class="exam-qgroup" title="묶음 문항 — 지문과 함께라 순서는 그대로">[${q.group.from}~${q.group.to}]</small> ` : ''}<b>${q.essay ? `서술형 ${q.number}` : `${q.number}.`}</b> ${esc(q.preview || '(빈 문항)')}</button><button type="button" class="exam-qmove" data-exam-qmove="${i}:-1" title="위로" aria-label="${q.label} 위로" ${i && blocks[i - 1].sec === q.sec && !q.group && !blocks[i - 1].group && !!blocks[i - 1].essay === !!q.essay ? '' : 'disabled'}>↑</button><button type="button" class="exam-qmove" data-exam-qmove="${i}:1" title="아래로" aria-label="${q.label} 아래로" ${i < blocks.length - 1 && blocks[i + 1].sec === q.sec && !q.group && !blocks[i + 1].group && !!blocks[i + 1].essay === !!q.essay ? '' : 'disabled'}>↓</button><button type="button" class="exam-qmove" data-exam-qdup="${i}" title="복제(바로 뒤에 한 벌 더)" aria-label="${q.label} 복제">⧉</button><button type="button" class="exam-qmove" data-exam-qdel="${i}" title="지우기" aria-label="${q.label} 지우기">×</button></li>`).join('')}</ol>`;
    if (html === outlineHtml) return;
    outlineHtml = html; outline.innerHTML = html;
  }
  const scheduleOutline = () => { if (sideTab !== 'outline') return; clearTimeout(outlineTimer); outlineTimer = setTimeout(renderOutline, 2000); };
  outline.addEventListener('click', event => {
    const dup = event.target.closest('[data-exam-qdup]'), del = event.target.closest('[data-exam-qdel]');
    if (dup) { void run(async () => { duplicateQuestion(bridgeOrThrow(), Number(dup.dataset.examQdup)); renderOutline(); message('문항을 바로 뒤에 복제하고 번호를 다시 매겼습니다.'); }); return; }
    if (del) {
      const i = Number(del.dataset.examQdel), q = allQuestionBlocks(bridgeOrThrow().wasm.borrowDocumentHandle())[i];
      void (async () => {
        if (!q || !await showConfirm('⌘Z로 되살릴 수 있습니다.', { title: `${q.label} 문항을 통째로 지울까요?`, okText: '지우기', cancelText: '그대로 두기', icon: 'trash' })) return;
        await run(async () => { deleteQuestion(bridgeOrThrow(), i); renderOutline(); message(`${q.label} 문항을 지우고 번호를 다시 매겼습니다.`); });
      })().catch(error => message(error.message, true));
      return;
    }
    const go = event.target.closest('[data-exam-q]'), move = event.target.closest('[data-exam-qmove]:not([data-exam-qdup]):not([data-exam-qdel])');
    if (go) void run(async () => {
      const b = bridgeOrThrow(), q = allQuestionBlocks(b.wasm.borrowDocumentHandle())[Number(go.dataset.examQ)]; if (!q) return;
      b.input.cursor.moveTo({ sectionIndex: q.sec, paragraphIndex: q.start, charOffset: 0 }); b.input.updateCaret?.(); refocus();
    });
    if (move) void run(async () => {
      const [i, dir] = move.dataset.examQmove.split(':').map(Number), b = bridgeOrThrow();
      const at = moveQuestion(b, i, dir); renderOutline();
      outline.querySelector(`[data-exam-qmove="${at}:${dir}"]`)?.focus();
      message(`문항 순서를 바꾸고 번호를 다시 매겼습니다.`);
    });
  });

  // 문항 목록 키보드: 문항 줄에서 Alt(⌥)+↑/↓로 순서 바꾸기(초점은 옮긴 문항을 따라간다).
  outline.addEventListener('keydown', event => {
    const item = event.target.closest?.('[data-exam-q]');
    if (!item || !event.altKey || event.metaKey || event.ctrlKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const i = Number(item.dataset.examQ), dir = event.key === 'ArrowUp' ? -1 : 1;
    void run(async () => { const at = moveQuestion(bridgeOrThrow(), i, dir); renderOutline(); outline.querySelector(`[data-exam-q="${at}"]`)?.focus(); message('문항 순서를 바꾸고 번호를 다시 매겼습니다.'); });
  });
  // 문항 목록 끌어 옮기기: 문항 줄을 끌어 다른 문항 줄에 놓으면 그 자리로(번호 다시, 되돌리기 한 번).
  let dragFrom = -1;
  outline.addEventListener('dragstart', event => {
    const item = event.target.closest?.('[data-exam-q]'); if (!item) return;
    dragFrom = Number(item.dataset.examQ); event.dataTransfer?.setData('text/plain', `5e-question:${dragFrom}`); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  });
  const dropRow = event => event.target.closest?.('.exam-qlist li');
  outline.addEventListener('dragover', event => {
    const li = dropRow(event); if (dragFrom < 0 || !li) return;
    event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    outline.querySelectorAll('.is-drop-target').forEach(x => x !== li && x.classList.remove('is-drop-target')); li.classList.add('is-drop-target');
  });
  outline.addEventListener('dragleave', event => { const li = dropRow(event); if (li && !li.contains(event.relatedTarget)) li.classList.remove('is-drop-target'); });
  outline.addEventListener('dragend', () => { dragFrom = -1; outline.querySelectorAll('.is-drop-target').forEach(x => x.classList.remove('is-drop-target')); });
  outline.addEventListener('drop', event => {
    const li = dropRow(event), to = Number(li?.querySelector('[data-exam-q]')?.dataset.examQ), from = dragFrom;
    dragFrom = -1; outline.querySelectorAll('.is-drop-target').forEach(x => x.classList.remove('is-drop-target'));
    if (!li || from < 0 || !Number.isInteger(to) || to === from) return;
    event.preventDefault();
    void run(async () => { moveQuestionTo(bridgeOrThrow(), from, to); renderOutline(); message(`문항을 ${to + 1}번째 자리로 옮기고 번호를 다시 매겼습니다.`); });
  });

  // ── 모드 적용 ──
  function applyStudioChrome() {
    const doc = studio(); if (!doc?.head) return;
    let style = doc.getElementById('exam-mode-style');
    if (!style) {
      style = doc.createElement('style'); style.id = 'exam-mode-style';
      // 집중·없음 모드에서는 스튜디오 메뉴·리본·서식 줄을 감춘다(칸은 살아 있어 도구 줄이 값을 넘겨 쓴다).
      // 12-11 C07(E-27): 집중 모드의 한글 상태 줄(흰 바탕 「1 / 1 쪽 · 구역 · 삽입」)은 숨기고, 쪽·배율만 5E 아래 줄(meta)로 옮긴다. 기본 모드는 한글 화면 그대로.
      style.textContent = 'html[data-exam-tools="focus"] #studio-header,html[data-exam-tools="none"] #studio-header{display:none!important}html[data-exam-tools="none"] #status-bar,html[data-exam-tools="focus"] #status-bar{display:none!important}'
        // 좁은 창(767px 이하)에서 편집기가 상태 줄 구분선을 숨겨 「1 / 1 쪽구역: 1 / 1삽입」처럼 붙었다(10-25 H5) — 칸 사이를 띄운다.
        + '@media (width<=767px){#status-bar .stb-item~.stb-item{margin-left:10px}}';
      doc.head.append(style);
    }
    doc.documentElement.dataset.examTools = mode;
    doc.defaultView?.dispatchEvent(new doc.defaultView.Event('resize'));
    watchMeta(doc);
  }
  // ── 12-11 C07: 쪽·배율 아래 줄 ──
  // 하네스가 켜져 있으면 본체 아래 줄(body>.app-footer) 오른쪽 자리, 꺼져 있으면 종이 칸(#exam-studio) 맨 아래 한 줄. 누르면 한글 상태 줄의 같은 단추를 누른다.
  // 아래 줄 자체는 조판 창이 떠 있는 동안 잠기므로(app-lock.js inert) 그 안에 넣지 않고 body에 따로 붙여 아래 줄 위에 띄운다.
  const meta = document.createElement('div');
  meta.className = 'exam-meta'; meta.setAttribute('role', 'group'); meta.setAttribute('aria-label', '쪽 · 배율'); meta.hidden = true;
  meta.innerHTML = '<button type="button" data-exam-meta="sb-page" title="쪽 찾아가기 (⌥G)">1 / 1 쪽</button><span class="exam-meta-sep" aria-hidden="true"></span><button type="button" data-exam-meta="sb-zoom-out" title="축소 (⌘−)" aria-label="축소">−</button><button type="button" data-exam-meta="sb-zoom-fit" title="쪽 맞춤">100%</button><button type="button" data-exam-meta="sb-zoom-in" title="확대 (⌘+)" aria-label="확대">+</button>';
  meta.addEventListener('mousedown', event => event.preventDefault());
  meta.addEventListener('click', event => { const b = event.target.closest('[data-exam-meta]'); if (b) studio()?.getElementById(b.dataset.examMeta)?.click(); });
  let metaDoc = null, metaObserver = null;
  function paintMeta() {
    const doc = studio(), page = doc?.getElementById('sb-page')?.textContent?.trim(), zoom = doc?.getElementById('sb-zoom-val')?.textContent?.trim();
    if (page) meta.querySelector('[data-exam-meta="sb-page"]').textContent = page;
    if (zoom) meta.querySelector('[data-exam-meta="sb-zoom-fit"]').textContent = zoom;
    const onHarness = document.documentElement.classList.contains('harness-on');
    const host = onHarness ? document.body : panel.querySelector('#exam-studio');
    if (host && meta.parentElement !== host) host.append(meta);
    if (onHarness) meta.querySelectorAll('button').forEach(b => { b.disabled = false; }); // 칸 안에 있을 때 작업 잠금(setBusy)이 걸어 둔 것을 푼다
    meta.classList.toggle('in-footer', onHarness);
    const pvw = onHarness ? document.querySelector('body>.app-footer>.hx-pv')?.getBoundingClientRect().width || 0 : 0;
    meta.style.setProperty('--exam-meta-gap', `${pvw ? Math.round(pvw) + 14 : 0}px`);
    const show = mode === 'focus' && !panel.hidden && !!page;
    meta.hidden = !show; panel.classList.toggle('exam-meta-on', show && !onHarness);
  }
  function watchMeta(doc) {
    if (doc !== metaDoc) {
      metaObserver?.disconnect(); metaDoc = doc;
      const bar = doc.getElementById('status-bar');
      if (bar) { metaObserver = new doc.defaultView.MutationObserver(paintMeta); metaObserver.observe(bar, { subtree: true, childList: true, characterData: true }); }
    }
    paintMeta();
  }
  new MutationObserver(paintMeta).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  function setMode(next, { announce = true } = {}) {
    if (!MODES.some(([m]) => m === next)) return;
    mode = next;
    try { localStorage.setItem(MODE_KEY, mode); } catch {}
    panel.dataset.toolMode = mode;
    modes.querySelectorAll('[data-exam-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.examMode === mode)));
    bar.hidden = mode !== 'focus'; leftTools.hidden = mode !== 'focus'; simpleSeg.hidden = mode !== 'focus';
    peek.hidden = mode !== 'none';
    closePop();
    applyStudioChrome();
    paintMeta();
    clearInterval(syncTimer);
    scheduleOutline();
    if (mode === 'focus') { inspector.sync(true); left.render(); }
    if (announce) message(mode === 'basic' ? '기본 모드: 한글 리본 그대로(모든 기능)' : mode === 'focus' ? '집중 모드: 시험지·학습지에 필요한 도구 + 팔레트' : `없음: 도구 없이 종이만 · 「도구 보기」나 ${appKeyLabel(5)}로 돌아옴`);
  }
  modes.addEventListener('click', event => { const b = event.target.closest('[data-exam-mode]'); if (b) setMode(b.dataset.examMode); });
  peek.addEventListener('click', () => setMode('focus'));
  const modeKey = event => {
    if (panel.hidden || !(event.metaKey || event.ctrlKey) || !event.altKey || event.shiftKey) return;
    // 11-04: ⌥⌘1~3은 프로그램 전환(image·exam·hwp)이 쓰므로 한글 화면 모드는 ⌥⌘4·5·6(윈도우 Ctrl+Alt+4·5·6).
    const n = { Digit4: 'basic', Digit5: 'focus', Digit6: 'none' }[event.code]; if (!n) return;
    event.preventDefault(); event.stopImmediatePropagation(); setMode(n);
  };
  const escKey = event => { if (event.key === 'Escape' && !pop.hidden) { event.preventDefault(); event.stopImmediatePropagation(); closePop(); } };
  document.addEventListener('keydown', modeKey, true);
  document.addEventListener('keydown', escKey, true);
  // ── ExamPool 시험지 열기 ──
  let examPoolData = null;
  async function openExamPool(anchor) {
    const { data, exams } = await (await examPoolOpen()).listExamPoolExams();
    examPoolData = data;
    pop.dataset.kind = 'exampool';
    pop.className = 'exam-pop exam-exampoolpop';
    pop.innerHTML = `<div class="exam-pop-head">ExamPool 시험지 열기 <small>${exams.length ? '고르면 지금 문서를 자동 저장한 뒤 엽니다' : ''}</small></div>
      ${exams.length ? `<div class="exam-stemlist">${exams.map(e => `<button type="button" data-exam-pool="${esc(e.id)}" ${e.missing || e.mixed ? 'aria-disabled="true"' : ''}><b>${esc(e.title)}</b> · ${e.count}문항${e.missing ? ` · 조판 저장 안 한 문항 ${e.missing}개(ExamPool에서 먼저 저장)` : e.mixed ? ' · 용지가 섞임' : ''}</button>`).join('')}</div>`
        : '<p class="exam-pop-empty">ExamPool에 문항을 넣은 시험지가 없습니다. 맨 위 「exam」에서 시험지를 만든 뒤 다시 여세요.</p>'}
      <div class="exam-pop-foot">Esc로 닫기</div>`;
    place(anchor || bar);
  }
  pop.addEventListener('click', event => {
    const pick = event.target.closest('[data-exam-pool]'); if (!pick) return;
    if (pick.getAttribute('aria-disabled') === 'true') { message('이 시험지는 아직 열 수 없습니다. ExamPool에서 문항마다 「조판 저장」을 한 뒤 다시 여세요.', true); return; }
    const id = pick.dataset.examPool; closePop();
    void run(async () => {
      const b = bridgeOrThrow(), Document = b.wasm.borrowDocumentHandle().constructor;
      const { bytes, title } = await (await examPoolOpen()).buildExamPoolHwpx(Document, examPoolData, id);
      await services.loadExam(bytes, title);
      message(`ExamPool 시험지 「${title}」를 열었습니다. 인쇄 전 「점검」으로 확인하세요.`);
    });
  });

  let boundDoc = null;
  setMode(mode, { announce: false });
  return {
    openExamPool,
    get mode() { return mode; },
    setMode,
    // 편집기가 준비되거나 다시 만들어지면 스튜디오 쪽 모양·단축키를 다시 붙인다.
    attach() {
      const doc = studio(); if (!doc) return;
      applyStudioChrome();
      if (doc !== boundDoc) {
        boundDoc = doc; doc.addEventListener('keydown', modeKey, true); doc.addEventListener('keydown', escKey, true);
        // 문서를 새로 열거나 바꿨을 때(보내기·파일 열기)도 문항 목록을 다시 그린다 — 「document-changed」만 받아
        // 보내기 직후 목록이 비고, 다른 파일을 열어도 이전 문서 목록이 남았다(10-27 D5).
        for (const ev of ['document-changed', 'document-swapped']) getBridge()?.deps?.eventBus?.on?.(ev, scheduleOutline);
        // 사파리는 이레 동안 안 쓴 사이트 저장소를 지울 수 있다 — 자동 저장·팔레트를 지키려고 계속 보관을 한 번 부탁한다.
        try { void navigator.storage?.persist?.(); } catch {}
      }
      renderOutline();
      inspector.sync(true);
    },
  };
}
