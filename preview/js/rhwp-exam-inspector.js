// 5E_hwp 위 도구 띠(12-11 개편 시안 4절 「한글식 위 도구 띠」, 태그 18·19).
// 한글처럼 탭 여섯 — 넣기 · 서식 · 다듬기 · 그림 · 쪽 · 점검 — 과 고른 탭의 단추 줄. 커서가 표 칸 안에 들어가면 「표」 탭이 덧붙는다(한글의 표 탭과 같은 자리).
// 예전 왼쪽 칸(5E 기능)과 오른쪽 인스펙터(한글 기능)의 단추를 모두 이 띠로 옮겼다(대조표: 개편-hwp/대조표.md). 오른쪽 칸은 「문서의 그림」 전용.
// 값은 엔진에서 읽어 보이고, 바꿀 때는 단축키와 같은 명령(ctx.command)이나 엔진 쓰기(bridge.transaction 안 — 되돌리기 한 번)를 쓴다.
import { applyHangingIndent } from './rhwp-exam-table-controls.js?v=1.7.0-four-session-integration';
import { fitTableToColumn, fitCellPicture, renumberQuestions } from './rhwp-exam-layout-tools.js?v=1.7.0-four-session-integration';
import { applyScienceScripts } from './rhwp-exam-science-text.js?v=1.7.0-four-session-integration';
import { setColumns, setPaper, PAPERS } from './rhwp-exam-worksheet.js?v=1.7.0-four-session-integration';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const parse = v => typeof v === 'string' ? JSON.parse(v) : v;
const HU = 7200 / 25.4; // 1mm = 283.46 HWPUNIT
const mm = units => Math.round(units / HU * 10) / 10;
const round1 = v => Math.round(v * 10) / 10;
const LINE_SPACINGS = [100, 130, 150, 160, 180, 200, 250];
const SVG = {
  md: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15V9l2.5 3L12 9v6M16 9v6M14 13l2 2 2-2"/>',
  grid: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
  form: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7M9 7h3"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/>',
  palette: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13v7M13 16.5h7"/>',
  fit: '<path d="M4 6h16M4 12h11M4 18h16"/><path d="M18 10l2 2-2 2"/>',
  oneline: '<path d="M4 12h16"/><path d="M7 9l-3 3 3 3M17 9l3 3-3 3"/>',
  sub: '<path d="M4 6l7 9M11 6l-7 9"/><path d="M15 15h4l-4 4h4"/>',
  num: '<path d="M6 5h2v6M5 11h4M5 15h3.5a1.5 1.5 0 0 1 0 3H6l3.5 2"/><path d="M13 7h7M13 13h7M13 19h7"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  save: '<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 2"/>',
  omega: '<path d="M6 19h4v-2a6 6 0 1 1 4 0v2h4"/>',
  marks: '<path d="M10 4v16M15 4v16M17 4h-7.5a4 4 0 0 0 0 8H15"/>',
  align: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  lines: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M5 4v16M3 6l2-2 2 2M3 18l2 2 2-2"/>',
  dim: '<path d="M4 6v12M20 6v12M4 12h16"/><path d="M7 9l-3 3 3 3M17 9l3 3-3 3"/>',
  size: '<rect x="4" y="6" width="16" height="12" rx="1.5"/><path d="M8 10v4M16 10v4M8 12h8"/>',
  margin: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><rect x="8" y="7" width="8" height="10" stroke-dasharray="2 2"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>',
  tool: '<path d="M14 6l4 4M4 20l6-6M13 7l4 4-7 7-4-4z"/>',
  panel: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M15 5v14"/>',
};
export const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[name] || SVG.tool}</svg>`;
const MODES = [['item', '문항', '문항 모드 — 시험 문항을 쓰고 다듬기'], ['sheet', '학습지', '학습지 모드 — 상자·답란·평가 기준표 넣기'], ['layout', '판짜기', '판짜기 모드 — 쪽·단에 문항 배치']];
const MODE_TOOLS = { item: '문항 쓰기', sheet: '학습지 도구', layout: '판짜기 도구' };
/** 머리줄 [문항 | 학습지 | 판짜기] 고르개(시안 4절 머리줄). 고른 모드의 도구는 띠 「넣기」 탭 뒤쪽 묶음에 나온다. */
export const workModeButtons = () => MODES.map(([k, l, t]) => `<button type="button" data-exam-ltab="${k}" aria-pressed="false" title="${esc(t)}">${l}</button>`).join('');

// ── 띠 조각 ──
const numCtl = (key, value, title = '') => `<div class="ei-num" data-ei-num="${key}"${title ? ` title="${esc(title)}"` : ''}><button type="button" data-ei-step="${key}:-1" aria-label="${esc(title || key)} 줄이기">−</button><span data-ei-val="${key}">${esc(value)}</span><button type="button" data-ei-step="${key}:1" aria-label="${esc(title || key)} 늘리기">+</button></div>`;
const sm = (key, label, title = '') => `<button type="button" class="er-sm" data-ei-act="${key}" title="${esc(title)}">${label}</button>`;
const sq = (key, label, title = '') => `<button type="button" class="er-sq" data-ei-act="${key}" title="${esc(title)}" aria-label="${esc(title)}">${label}</button>`;
const sel = (key, label, title = '') => `<button type="button" class="er-sm er-selbtn" data-ei-act="${key}" title="${esc(title)}"><span data-ei-val="${key}">${label}</span></button>`;
const sw = (key, label, title = '') => `<button type="button" class="ei-sw" data-ei-act="${key}" aria-pressed="false" title="${esc(title)}"><span>${label}</span><i></i></button>`;
// 큰 단추(아이콘 + 이름). 좁은 칸(1024)에서는 이름을 감추고 아이콘만(설명은 title).
const big = (attrs, ic, label, title) => `<button type="button" class="er-big" ${attrs} title="${esc(title)}">${icon(ic)}<em>${label}</em></button>`;
const grp = (inner, cls = '') => `<div class="er-g${cls ? ` ${cls}` : ''}">${inner}</div>`;
const lab = (text, control) => `<span class="er-lab"><b>${text}</b>${control}</span>`;
const sep = '<span class="er-sep" aria-hidden="true"></span>';
// 펼치는 큰 단추: 누르면 아래로 작은 칸(같은 data-ei-* 단추라 값 읽기·누르기가 그대로 동작).
const row = (label, control) => `<div class="ei-row"><label>${label}</label>${control}</div>`;
const btns = (cols, list) => `<div class="ei-btns c${cols}">${list.map(([key, label, title]) => `<button type="button" class="ei-b" data-ei-act="${key}" title="${esc(title || '')}">${label}</button>`).join('')}</div>`;
const drop = (key, ic, label, title, menu) => `<div class="er-drop">${big(`data-er-drop="${key}" aria-haspopup="true" aria-expanded="false"`, ic, label, title)}<div class="er-menu" data-er-menu="${key}" role="group" aria-label="${esc(label)}" hidden>${menu}</div></div>`;
const more = title => `<button type="button" class="er-sm er-more" data-ei-more title="${esc(title)}">⋯ 더 보기</button>`;
const HL_COLORS = [['#fff176', '노랑'], ['#b9f6ca', '연두'], ['#b3e5fc', '하늘'], ['#f8bbd0', '분홍']];

// 탭 여섯(+ 표). [열쇠, 이름, 설명]
export const RIBBON_TABS = [['insert', '넣기', '내용 넣기 · 팔레트 · 문자표 · 지금 모드 도구'], ['text', '서식', '글자 · 문단'], ['trim', '다듬기', '자동 다듬기(고른 곳에)'], ['pic', '그림', '고른 그림 · 그림 변환'], ['page', '쪽', '용지 · 여백 · 단 · 머리말 · 문항 목록'], ['check', '점검', '조판 점검 · 양식 저장 · 조판 부호'], ['table', '표', '표 칸 안에 커서가 있을 때']];
const RIBBON = {
  insert: () =>
    grp(big('data-el-act="md"', 'md', '마크다운', '고른 마크다운을 한글 문서로 (팔레트)') + big('data-el-act="excel"', 'grid', '문항 엑셀', '엑셀 표에 채워 문항 만들기 (팔레트)') +
      big('data-el-act="form"', 'form', '양식 채우기', '양식 빈칸을 채워 새 문서로 (팔레트)') + big('data-el-act="photo"', 'photo', '사진', '그림 파일을 커서 자리에 넣기')) + sep +
    grp(big('data-er-float="palette" aria-expanded="false"', 'palette', '팔레트', '조판 팔레트(문자·서식·템플릿·양식 블록) 열기·닫기') + big('data-exam-fx="symbols"', 'omega', '문자표', '특수기호 창: 기출 3년 빈도로 고른 첫 줄 16칸 + 묶음 탭')) + sep +
    grp(`<span class="er-modehead" data-el-modetitle>문항 쓰기</span><div class="er-modetools" data-el-modetools></div>`, 'er-mode') +
    `<button type="button" class="er-sm er-more" data-el-more title="이 모드의 나머지 기능(문항을 그림으로·고른 문항만 새 파일로·글상자·각주 등)">⋯ 더 보기</button>`,
  text: () =>
    grp(`<select class="er-font" data-ei-font aria-label="글꼴"></select>${numCtl('size', '10.0 pt', '글자 크기')}`, 'er-fontg') + sep +
    grp(sq('bold', '<b>가</b>', '굵게 (⌘B)') + sq('italic', '<i>가</i>', '기울임 (⌘I)') + sq('underline', '<u>가</u>', '밑줄 (⌘U)') + sq('strike', '<s>가</s>', '취소선') +
      sq('sup', 'x<sup>2</sup>', '위 첨자 (Alt+Shift+P)') + sq('sub', 'x<sub>2</sub>', '아래 첨자 (Alt+Shift+S)')) + sep +
    grp(drop('align', 'align', '정렬', '문단 정렬', btns(4, [['justify', '양쪽'], ['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']])) +
      drop('lines', 'lines', '줄 간격', '줄 간격 · 문단 간격 · 여백 · 첫 줄 (⌥T)',
        row('줄 간격', numCtl('line', '160 %', '줄 간격')) + row('문단 위', numCtl('before', '0 pt', '문단 위 간격')) + row('문단 아래', numCtl('after', '0 pt', '문단 아래 간격 — ⌥↓ / ⌥↑')) +
        row('왼쪽 여백', numCtl('left', '0 mm', '왼쪽 여백')) +
        row('첫 줄', `<div class="ei-pair"><select class="ei-ctl" data-ei-first aria-label="첫 줄"><option value="none">보통</option><option value="indent">들여쓰기</option><option value="hang">내어쓰기</option></select>${numCtl('indent', '0 pt', '첫 줄 들여·내어쓰기')}</div>`)) +
      drop('spacing', 'dim', '자간', '자간 · 장평 (⌥L)', row('자간', numCtl('spacing', '0 %', '자간 — 글을 고른 뒤 ⌥← / ⌥→')) + row('장평', numCtl('ratio', '100 %', '장평 (Alt+Shift+J / K)')))) + sep +
    grp(`<span class="ei-hl">${HL_COLORS.map(([c, n]) => `<button type="button" class="ei-hl-dot" data-ei-act="hl" data-color="${c}" style="--hl:${c}" title="형광펜 ${n} (⌥H)" aria-label="형광펜 ${n}"></button>`).join('')}</span>` +
      sm('hlclear', '지우기', '형광펜 지우기') + sm('color', '<span class="ei-chip" data-ei-chip="color"></span>글자색', '글자 모양 창(글자색) — Alt+L')) + sep +
    more('이 탭의 나머지 기능(모양 복사·문단 간격 2pt·들여쓰기·조판 부호 보기 등)'),
  trim: () =>
    grp(big('data-el-act="fit"', 'fit', '자간 맞춤', '줄 끝에서 단어가 잘리지 않게 — 넘친 한두 글자를 자간으로 줄 안에 (팔레트 자간 맞춤)') +
      big('data-el-act="oneline"', 'oneline', '한 줄에 맞추기', '고른 문단을 한 줄에 들어가게 자간으로 (팔레트 한 줄 맞춤)') +
      big('data-el-act="chem"', 'sub', '화학식 첨자', 'H2O → H₂O 숫자를 아래 첨자로(문서 전체)') + big('data-el-act="renum"', 'num', '문항 번호', '문항 번호를 1부터 순서대로 다시 매기기')),
  pic: () =>
    grp(drop('psize', 'size', '크기', '그림 너비·높이·맞춤',
      row('너비', numCtl('pw', '— mm', '그림 너비')) + row('높이', numCtl('ph', '— mm', '그림 높이')) +
      sw('pratio', '비율 유지', '너비·높이를 함께 바꾸기').replace('aria-pressed="false"', 'aria-pressed="true"') +
      row('맞춤', btns(2, [['pcol', '단 너비', '그림을 단(칸) 너비에 맞춤'], ['porig', '원래 크기', '그림 원래 크기로']])))) + sep +
    grp(`<div class="er-two c3">${sm('pl1', '글자처럼', '글자처럼 취급 (⌥1) — 시험지 겹침 방지')}${sm('pl2', '어울림', '어울림 (⌥2)')}${sm('pl3', '자리 차지', '자리 차지 (⌥3)')}${sm('pl4', '글 앞으로', '글 앞으로 (⌥4)')}${sm('pl5', '글 뒤로', '글 뒤로 (⌥5)')}</div>`) + sep +
    grp(`<div class="er-two c3">${sm('pleft', '왼쪽', '그림 왼쪽 정렬')}${sm('pcenter', '가운데', '그림 가운데 정렬')}${sm('pright', '오른쪽', '그림 오른쪽 정렬')}<span class="er-span3">${numCtl('pmargin', '1.0 mm', '그림 위·아래 바깥 여백')}</span></div>`) + sep +
    grp(`<div class="er-two c2">${sel('pborder', '테두리', '개체 속성 창(테두리)')}${sel('pbwidth', '0.12 mm', '개체 속성 창(테두리 굵기)')}${sm('pcrop', '자르기', '그림 원본 편집(5E_image)에서 자르기')}${sm('puncrop', '원래대로', '그림 원본 편집에서 자르기 되돌리기')}</div>`) + sep +
    grp(`<div class="er-two c3"><span class="er-cap">캡션</span>${sm('capnone', '없음', '캡션 없애기')}${sm('capbottom', '아래', '그림 아래 캡션')}${sm('captop', '위', '개체 속성 창(캡션 위치)')}</div>`) + sep +
    grp(`<div class="er-two c1"><button type="button" class="er-sm" data-fb="graph" title="문서의 그래프만 바로 변환(카드에서 그래프로 지정한 것)">✦ 그래프만</button><button type="button" class="er-sm" data-fb="image" title="문서의 그림만 바로 변환(카드에서 그림으로 지정한 것)">✦ 그림만</button></div>`) + sep +
    more('이 탭의 나머지 기능(그림 화면에서 넣기·그림 설정·칸 너비 맞춤·2×N 나란히·원본 편집 등)'),
  page: () =>
    grp(big('data-er-float="outline" aria-expanded="false"', 'list', '문항 목록', '문항 목록 — 누르면 그 문항으로, 끌거나 ⌥↑↓로 순서 바꾸기')) + sep +
    grp(`<div class="er-two c2"><select class="er-paper" data-ei-paper aria-label="용지">${Object.entries(PAPERS).map(([n, [w, h]]) => `<option value="${n}">${n} (${w} × ${h})</option>`).join('')}</select><span class="er-pair">${sm('portrait', '세로', '용지 세로')}${sm('landscape', '가로', '용지 가로')}</span></div>`) + sep +
    grp(drop('margin', 'margin', '여백', '쪽 여백(F7)',
      row('위·아래', `<div class="ei-pair">${numCtl('mtop', '—', '위 여백')}${numCtl('mbottom', '—', '아래 여백')}</div>`) +
      row('왼쪽·오른쪽', `<div class="ei-pair">${numCtl('mleft', '—', '왼쪽 여백')}${numCtl('mright', '—', '오른쪽 여백')}</div>`) +
      row('머리·꼬리', `<div class="ei-pair">${numCtl('mheader', '—', '머리말 여백')}${numCtl('mfooter', '—', '꼬리말 여백')}</div>`))) + sep +
    grp(`<div class="er-two c3">${sm('col1', '1단', '1단')}${sm('col2', '2단', '2단')}${sm('col3', '3단', '3단')}<span class="er-span3">${numCtl('colgap', '— mm', '단 간격')}</span></div>`) + sep +
    grp(`<div class="er-two c3">${sm('header', '머리말', '머리말 만들기·고치기')}${sm('footer', '꼬리말', '꼬리말 만들기·고치기')}${sm('pagenum', '쪽 번호', '모든 쪽 아래 쪽 번호')}<span class="er-span3">${sw('colline', '단 구분선', '단 설정 창(구분선)')}</span></div>`) + sep +
    more('이 탭의 나머지 기능(쪽 테두리·쪽 설정·단 설정·시험지 머리·인쇄 등)'),
  check: () =>
    grp(big('data-exam-fx="check"', 'check', '점검', '조판 점검: 넓은 그림·표, 흐린 그림, 빈칸, 번호 빠짐을 찾아 목록으로') +
      big('data-exam-fx="capture"', 'save', '양식 저장', '고른 부분을 양식(조각)으로 저장 → 팔레트 「템플릿」에 담김') +
      big('data-exam-marks aria-pressed="false"', 'marks', '조판 부호', '조판 부호 켜기·끄기 (⌥⌘8) — 고정 띄어쓰기 빨간 V · 내어쓰기·여백 초록 선 · 투명 표 테두리 (화면에만)')),
  table: () =>
    grp(`<div class="er-two c1">${sel('tfit', '단 너비에 맞춤', '표를 단 폭에 맞추기(칸 비율 그대로)')}${sm('tchar', '글자처럼 취급', '표를 글자처럼 취급(시험지 겹침 방지 — 켜진 채로 잠김)')}</div>`) + sep +
    grp(`<div class="er-two c1">${numCtl('rows', '— 줄', '줄 넣기·지우기(커서 줄 아래)')}${numCtl('cols', '— 칸', '칸 넣기·지우기(커서 칸 오른쪽)')}</div>`) + sep +
    grp(`<div class="er-two c2">${sm('equalw', '너비 같게', '고른 칸 너비를 같게 (W)')}${sm('contentw', '내용에 맞춤', '칸 너비를 글에 맞추기')}${sm('merge', '칸 합치기', '셀 합치기 (M)')}${sm('split', '칸 나누기', '셀 나누기 (S)')}</div>`) + sep +
    grp(`<div class="er-two c3">${sm('vtop', '위', '세로 정렬 위')}${sm('vmid', '가운데', '세로 정렬 가운데')}${sm('vbot', '아래', '세로 정렬 아래')}<span class="er-span3">${numCtl('pad', '0.5 mm', '커서 칸(고른 칸)의 안 여백 네 방향')}</span></div>`) + sep +
    grp(`<div class="er-two c2">${sel('fill', '<span class="ei-chip" data-ei-chip="fill"></span> <span data-ei-val="filltext">없음</span>', '셀 테두리·배경 창')}${sel('bline', '실선', '셀 테두리·배경 창(선 종류)')}<span class="er-span2">${sel('bwidth', '0.12 mm', '셀 테두리·배경 창(선 굵기)')}</span></div>`) + sep +
    grp(`<div class="er-two c2">${sm('ball', '선 전체', '모든 칸에 실선')}${sm('bout', '바깥', '표 바깥 선만')}${sm('bin', '안쪽', '안쪽 선만')}${sm('bnone', '선 없음', '모든 선 지우기')}</div>`) + sep +
    more('이 탭의 나머지 기능(표 넣기·머리 줄 음영·표 가운데·위에 줄·표 나누기 등)'),
};

/** 위 도구 띠 전체(탭 줄 + 단추 줄). 오른쪽 끝에 「문서의 그림」 칸 접기(⌘\). */
export function ribbonMarkup() {
  return `<div class="er-tabs" role="tablist" aria-label="도구 띠 탭">${RIBBON_TABS.map(([k, l, t]) => `<button type="button" role="tab" data-ei-pane="${k}" aria-pressed="false" aria-selected="false" title="${esc(t)}"${k === 'table' ? ' hidden' : ''}>${l}</button>`).join('')}<span class="er-tabs-sp"></span><button type="button" class="exam-figs-toggle" data-exam-figs-toggle aria-pressed="true" title="문서의 그림 칸 접기 (⌘\\)" aria-label="문서의 그림 칸 접기">${icon('panel')}</button></div>
    <div class="er-body">${Object.entries(RIBBON).map(([k, f]) => `<div class="ei-pane er-pane" data-ei-panel="${k}" role="tabpanel" hidden>${f()}</div>`).join('')}</div>`;
}

// 띠 동작: 값 읽기(sync)·누르기. ctx = rhwp-exam-modes의 ctx(command·withBridge·message·openPicker·paraSpacing·highlight 등).
export function installInspector(root, { ctx, getBridge, run, studio, onPane }) {
  let pane = 'text', auto = true, lastKind = '';
  const $ = s => root.querySelector(s), $$ = s => root.querySelectorAll(s);
  const setText = (key, v) => { for (const el of root.querySelectorAll(`[data-ei-val="${key}"]`)) if (el.textContent !== v) el.textContent = v; };
  const press = (key, on) => { for (const el of root.querySelectorAll(`[data-ei-act="${key}"]`)) el.classList.toggle('on', !!on); };
  const swOn = (key, on) => root.querySelector(`[data-ei-act="${key}"]`)?.setAttribute('aria-pressed', String(!!on));
  // 커서를 따라가는 탭은 서식·표·그림 셋뿐(한글 띠와 같이) — 넣기·다듬기·쪽·점검은 손으로 고르면 머문다.
  const FOLLOW = new Set(['text', 'table', 'pic']);
  let inTable = false;
  const paintTableTab = () => { const t = $('[data-ei-pane="table"]'); if (t) t.hidden = !(inTable || pane === 'table'); };
  function show(next) {
    pane = next;
    closeDrops();
    $$('[data-ei-pane]').forEach(b => { const on = b.dataset.eiPane === pane; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-selected', String(on)); });
    $$('[data-ei-panel]').forEach(p => { p.hidden = p.dataset.eiPanel !== pane; });
    paintTableTab();
    onPane?.(pane); sync(true);
  }
  // 펼치는 큰 단추(정렬·줄 간격·자간·크기·여백): 아래로 작은 칸. 띠가 옆으로 밀려도 잘리지 않게 화면 기준(fixed)으로 놓는다.
  function closeDrops(except) { for (const m of $$('[data-er-menu]')) if (m !== except && !m.hidden) { m.hidden = true; m.previousElementSibling?.setAttribute('aria-expanded', 'false'); } }
  function openDrop(button) {
    const menu = button.nextElementSibling; if (!menu) return;
    if (!menu.hidden) { closeDrops(); return; }
    closeDrops(menu); menu.hidden = false; button.setAttribute('aria-expanded', 'true');
    const r = button.getBoundingClientRect(), w = menu.offsetWidth || 280;
    menu.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8)))}px`;
    menu.style.top = `${Math.round(r.bottom + 4)}px`;
    sync();
  }
  document.addEventListener('mousedown', e => { if (!e.target.closest?.('.er-drop')) closeDrops(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && [...$$('[data-er-menu]')].some(m => !m.hidden)) { e.preventDefault(); e.stopImmediatePropagation(); closeDrops(); } }, true);
  // 커서·고른 것에 따라: 그림을 고르면 그림, 표 칸 안이면 표, 아니면 글자(쪽은 손으로 고를 때만 머문다).
  // 11-20(MISC172): 손으로 고른 칸은 커서가 「다른 것」(다른 그림·다른 표 칸·다른 문단)으로 옮겨 갈 때까지 그대로 둔다.
  // 예전엔 lastKind가 빈 값으로 시작해, 문서를 연 뒤 처음 0.5초 따라가기가 손으로 고른 「그림」을 「글자」로 덮어썼다
  // (브라우저 검사 hwp-footer-menu가 cf163ba4에서 다시 누르기로 피하던 것). 이제는 누른 순간의 커서 자리를 적어 두고 그것과 견준다.
  const cursorAt = () => {
    const b = getBridge(); if (!b?.input) return null;
    let kind = 'text', key = '';
    try {
      const ref = b.input.cursor?.getSelectedPictureRef?.();
      if (ref) { kind = 'pic'; key = JSON.stringify(ref); }
      else {
        const p = b.input.getCursorPosition?.() || {};
        if (b.input.cursor?.isInCell?.()) { kind = 'table'; key = [p.sectionIndex, p.parentParaIndex, p.controlIndex, p.cellIndex ?? JSON.stringify(p.cellPath || '')].join('/'); }
        else key = [p.sectionIndex, p.paragraphIndex ?? p.paraIndex].join('/');
      }
    } catch {}
    return { kind, key: `${kind}:${key}` };
  };
  let manualAt = '';
  function follow() {
    const at = cursorAt(); if (!at) return;
    if (inTable !== (at.kind === 'table')) { inTable = at.kind === 'table'; paintTableTab(); }
    if (!FOLLOW.has(pane)) { lastKind = at.kind; return; } // 넣기·다듬기·쪽·점검은 커서가 움직여도 머문다
    if (!auto || manualAt) {
      if (manualAt === '?') { manualAt = at.key; lastKind = at.kind; return; } // 편집기가 준비되기 전에 골랐으면 첫 커서 자리를 기준으로
      if (at.key === manualAt) return; // 손으로 고른 뒤 커서가 그대로면 손으로 고른 칸을 둔다
      manualAt = '';
    } else if (at.kind === lastKind) return;
    lastKind = at.kind; auto = true; show(at.kind);
  }
  const tableAt = b => { const p = b.input.getCursorPosition(); if (!b.input.cursor.isInCell?.()) throw new Error('표 칸 안을 먼저 누르세요.'); if ((p.cellPath?.length || 1) > 1) throw new Error('표 안의 표는 여기서 바꿀 수 없습니다.'); return { sec: p.sectionIndex, para: p.parentParaIndex, ctrl: p.controlIndex, cell: p.cellIndex ?? p.cellPath?.[0]?.cellIndex ?? 0 }; };
  const pictureRef = b => { const ref = b.input.cursor?.getSelectedPictureRef?.(); if (!ref) throw new Error('그림을 먼저 누르세요.'); return ref; };
  const doc = b => b.wasm.borrowDocumentHandle();
  // 값 읽기
  function sync(fillFonts = false) {
    const b = getBridge(); if (!b?.input || root.closest('[hidden]')) return;
    try {
      if (pane === 'text') {
        const c = b.input.getCharProperties() || {}, p = b.input.getParaProperties() || {};
        const font = $('[data-ei-font]'), sFont = studio()?.getElementById('font-name');
        if (font && sFont && (fillFonts || font.options.length !== sFont.options.length)) font.innerHTML = [...sFont.options].map(o => `<option value="${esc(o.value)}">${esc(o.textContent)}</option>`).join('');
        if (font && document.activeElement !== font && c.fontFamily) font.value = c.fontFamily;
        setText('size', `${(c.fontSize / 100 || 10).toFixed(1)} pt`);
        press('bold', c.bold); press('italic', c.italic); press('underline', c.underline); press('strike', c.strikethrough); press('sup', c.superscript); press('sub', c.subscript);
        setText('spacing', `${c.spacings?.[0] ?? 0} %`); setText('ratio', `${c.ratios?.[0] ?? 100} %`);
        const chip = (k, color) => { const el = root.querySelector(`[data-ei-chip="${k}"]`); if (el) el.style.background = color; };
        chip('color', c.textColor || '#000');
        for (const a of ['justify', 'left', 'center', 'right']) press(a, String(p.alignment).toLowerCase() === a);
        setText('line', `${p.lineSpacing ?? 160} %`);
        // 엔진은 문단 위·아래 간격을 쓴 값(1pt=200)의 1/75, 여백·첫 줄은 1/150로 돌려준다(10-21 실측).
        setText('before', `${round1((p.spacingBefore || 0) * 75 / 200)} pt`); setText('after', `${round1((p.spacingAfter || 0) * 75 / 200)} pt`);
        setText('left', `${round1((p.marginLeft || 0) * 150 / 200 * 25.4 / 72)} mm`);
        const ind = (p.indent || 0) * 150 / 200, first = $('[data-ei-first]');
        if (first && document.activeElement !== first) first.value = ind > 0.05 ? 'indent' : ind < -0.05 ? 'hang' : 'none';
        setText('indent', `${round1(Math.abs(ind))} pt`);
        const shade = (c.shadeColor || '#ffffff').toLowerCase();
        for (const el of root.querySelectorAll('[data-ei-act="hl"]')) el.classList.toggle('on', el.dataset.color === shade);
      } else if (pane === 'table' && b.input.cursor.isInCell?.()) {
        const t = tableAt(b), d = doc(b), tp = parse(d.getTableProperties(t.sec, t.para, t.ctrl)), dim = parse(d.getTableDimensions(t.sec, t.para, t.ctrl)), cp = parse(d.getCellProperties(t.sec, t.para, t.ctrl, t.cell));
        const pg = parse(d.getPageDef(t.sec)), cd = parse(d.getColumnDef(t.sec)), colW = (pg.width - pg.marginLeft - pg.marginRight - (cd.columnCount > 1 ? cd.spacing * (cd.columnCount - 1) : 0)) / Math.max(1, cd.columnCount);
        setText('tfit', Math.abs(tp.tableWidth - colW) < 60 ? '단 너비에 맞춤' : `${mm(tp.tableWidth)} mm · 단 너비로`);
        setText('rows', `${dim.rowCount} 줄`); setText('cols', `${dim.colCount} 칸`);
        press('vtop', cp.verticalAlign === 0); press('vmid', cp.verticalAlign === 1); press('vbot', cp.verticalAlign === 2);
        setText('pad', `${mm(cp.paddingLeft)} mm`);
        const fill = cp.fillType && cp.fillType !== 'none' ? cp.fillColor : null;
        const chip = root.querySelector('[data-ei-chip="fill"]'); if (chip) chip.style.background = fill || '#fff';
        setText('filltext', fill ? fill : '없음');
        const bl = cp.borderTop || {}; setText('bline', bl.type ? (bl.type === 1 ? '실선' : '점선 등') : '없음');
        swOn('tchar', tp.treatAsChar);
      } else if (pane === 'pic') {
        const ref = b.input.cursor?.getSelectedPictureRef?.(); if (!ref) return;
        const p = parse(b.properties(ref)) || {}, lay = b.pictureLayout(ref);
        setText('pw', `${mm(p.width || 0)} mm`); setText('ph', `${mm(p.height || 0)} mm`);
        swOn('pchar', lay.treatAsChar);
        for (const [k, a] of [['pleft', 'Left'], ['pcenter', 'Center'], ['pright', 'Right']]) press(k, lay.alignment === a);
        setText('pmargin', `${round1(lay.top)} mm`);
        const wrap = lay.treatAsChar ? 'char' : lay.textWrap;
        for (const [k, w] of [['pl1', 'char'], ['pl2', 'Square'], ['pl3', 'TopAndBottom'], ['pl4', 'InFrontOfText'], ['pl5', 'BehindText']]) press(k, wrap === w);
        press('capnone', !p.hasCaption); press('capbottom', !!p.hasCaption);
      } else if (pane === 'page') {
        const d = doc(b), at = b.input.getCursorPosition(), s = at.sectionIndex ?? 0, pg = parse(d.getPageDef(s)), cd = parse(d.getColumnDef(s));
        const paper = Object.entries(PAPERS).find(([, [w, h]]) => Math.abs(mm(pg.landscape ? pg.height : pg.width) - w) < 1 && Math.abs(mm(pg.landscape ? pg.width : pg.height) - h) < 1)?.[0];
        const ps = $('[data-ei-paper]'); if (ps && document.activeElement !== ps) { if (paper) ps.value = paper; }
        press('portrait', !pg.landscape); press('landscape', !!pg.landscape);
        for (const [k, f] of [['mtop', 'marginTop'], ['mbottom', 'marginBottom'], ['mleft', 'marginLeft'], ['mright', 'marginRight'], ['mheader', 'marginHeader'], ['mfooter', 'marginFooter']]) setText(k, String(mm(pg[f])));
        for (const n of [1, 2, 3]) press('col' + n, cd.columnCount === n);
        setText('colgap', `${mm(cd.spacing || 0)} mm`);
      }
    } catch { /* 커서가 옮겨지는 중이면 다음 번에 */ }
  }
  // 엔진 쓰기 도우미(되돌리기 한 번)
  const tx = (b, label, fn) => b.transaction(label, () => { fn(); return true; });
  function setCells(b, t, props, all = false) {
    const d = doc(b), n = parse(d.getTableDimensions(t.sec, t.para, t.ctrl)).cellCount;
    tx(b, 'inspector-cell', () => { for (let i = 0; i < n; i++) if (all || i === t.cell) d.setCellProperties(t.sec, t.para, t.ctrl, i, JSON.stringify(typeof props === 'function' ? props(i) : props)); });
  }
  function borders(b, mode) {
    const t = tableAt(b), d = doc(b), dim = parse(d.getTableDimensions(t.sec, t.para, t.ctrl));
    // 칸 자리(줄·칸): 쪽 개체 배치에서 이 표의 칸 목록을 찾는다.
    let cells = [];
    for (let pg = 0; pg < d.pageCount() && !cells.length; pg++) for (const c of parse(d.getPageControlLayout(pg)).controls || []) if (c.type === 'table' && c.paraIdx === t.para && c.controlIdx === t.ctrl && !(c.cellPath || []).length) cells = c.cells || [];
    if (!cells.length) throw new Error('표 칸 자리를 찾지 못했습니다.');
    const line = { type: 1, width: 1, color: '#000000' }, none = { type: 0, width: 0, color: '#000000' };
    const pick = (c, side) => { const edge = { Left: c.col === 0, Right: c.col + c.colSpan >= dim.colCount, Top: c.row === 0, Bottom: c.row + c.rowSpan >= dim.rowCount }[side];
      return mode === 'ball' ? line : mode === 'bnone' ? none : mode === 'bout' ? (edge ? line : none) : (edge ? none : line); };
    tx(b, 'inspector-borders', () => { for (const c of cells) d.setCellProperties(t.sec, t.para, t.ctrl, c.cellIdx, JSON.stringify(Object.fromEntries(['Left', 'Right', 'Top', 'Bottom'].map(s => ['border' + s, pick(c, s)])))); });
  }
  function pageDef(b, change) { const d = doc(b); tx(b, 'inspector-page', () => { for (let s = 0; s < d.getSectionCount(); s++) { const pg = parse(d.getPageDef(s)); d.setPageDef(s, JSON.stringify(change(pg))); } }); }
  function picture(b, change) { const ref = pictureRef(b), lay = b.pictureLayout(ref); b.applyPictureLayout(ref, change(lay)); }
  function pictureSize(b, key, dir) {
    const ref = pictureRef(b), p = parse(b.properties(ref)), keep = root.querySelector('[data-ei-act="pratio"]')?.getAttribute('aria-pressed') === 'true';
    const ratio = p.height / p.width, min = HU * 5; let w = p.width, h = p.height;
    if (key === 'pw') { w = Math.max(min, w + dir * HU); if (keep) h = w * ratio; } else { h = Math.max(min, h + dir * HU); if (keep) w = h / ratio; }
    b.transaction('inspector-picture-size', () => { b.setProperties(ref, { width: Math.round(w), height: Math.round(h) }); return true; });
  }
  const STEP = {
    size: (b, d) => ctx.command(d > 0 ? 'format:font-size-increase' : 'format:font-size-decrease'),
    spacing: (b, d) => ctx.command(d > 0 ? 'format:char-spacing-increase' : 'format:char-spacing-decrease'),
    ratio: (b, d) => ctx.command(d > 0 ? 'format:char-ratio-increase' : 'format:char-ratio-decrease'),
    line: (b, d) => { const now = b.input.getParaProperties()?.lineSpacing || 160, list = LINE_SPACINGS, next = d > 0 ? list.find(v => v > now) ?? now + 10 : [...list].reverse().find(v => v < now) ?? Math.max(80, now - 10); b.input.dispatcher.dispatch('format:line-spacing', { value: next }); },
    before: (b, d) => ctx.paraSpacing('spacingBefore', d), after: (b, d) => ctx.paraSpacing('spacingAfter', d),
    left: (b, d) => ctx.command(d > 0 ? 'para:left-increase' : 'para:left-decrease'),
    indent: (b, d) => { const p = b.input.getParaProperties() || {}, now = Math.round((p.indent || 0) * 150), sign = now < 0 || $('[data-ei-first]')?.value === 'hang' ? -1 : 1; b.input.applyParaFormat({ indent: now + sign * d * 200 }); },
    rows: (b, d) => ctx.command(d > 0 ? 'table:insert-row-below' : 'table:delete-row'),
    cols: (b, d) => ctx.command(d > 0 ? 'table:insert-col-right' : 'table:delete-col'),
    pad: (b, d) => { const t = tableAt(b), cp = parse(doc(b).getCellProperties(t.sec, t.para, t.ctrl, t.cell)), v = Math.max(0, Math.round(cp.paddingLeft + d * HU * 0.1)); setCells(b, t, { paddingLeft: v, paddingRight: v, paddingTop: v, paddingBottom: v, applyInnerMargin: true }); },
    pw: (b, d) => pictureSize(b, 'pw', d), ph: (b, d) => pictureSize(b, 'ph', d),
    pmargin: (b, d) => picture(b, l => ({ ...l, top: Math.max(0, round1(l.top + d * 0.5)), bottom: Math.max(0, round1(l.bottom + d * 0.5)) })),
    mtop: (b, d) => pageDef(b, p => ({ ...p, marginTop: Math.max(0, p.marginTop + d * HU) })), mbottom: (b, d) => pageDef(b, p => ({ ...p, marginBottom: Math.max(0, p.marginBottom + d * HU) })),
    mleft: (b, d) => pageDef(b, p => ({ ...p, marginLeft: Math.max(0, p.marginLeft + d * HU) })), mright: (b, d) => pageDef(b, p => ({ ...p, marginRight: Math.max(0, p.marginRight + d * HU) })),
    mheader: (b, d) => pageDef(b, p => ({ ...p, marginHeader: Math.max(0, p.marginHeader + d * HU) })), mfooter: (b, d) => pageDef(b, p => ({ ...p, marginFooter: Math.max(0, p.marginFooter + d * HU) })),
    colgap: (b, d) => { const dd = doc(b); tx(b, 'inspector-colgap', () => { for (let s = 0; s < dd.getSectionCount(); s++) { const c = parse(dd.getColumnDef(s)); dd.setColumnDef(s, c.columnCount, c.columnType || 0, c.sameWidth !== false, Math.max(0, (c.spacing || 0) + d * HU)); } }); },
  };
  const ACT = {
    bold: () => ctx.command('format:bold'), italic: () => ctx.command('format:italic'), underline: () => ctx.command('format:underline'), strike: () => ctx.command('format:strikethrough'),
    sup: () => ctx.command('format:superscript'), sub: () => ctx.command('format:subscript'),
    color: () => ctx.command('format:char-shape'),
    justify: () => ctx.command('format:align-justify'), left: () => ctx.command('format:align-left'), center: () => ctx.command('format:align-center'), right: () => ctx.command('format:align-right'),
    tfit: b => { if (!fitTableToColumn(b)) ctx.message('이미 단 폭에 맞습니다.'); },
    equalw: () => ctx.command('equal-width'),
    contentw: () => { throw new Error('「내용에 맞춤」은 아직 한글 엔진에 없는 기능입니다. 칸 경계를 끌어 맞추세요.'); },
    merge: () => ctx.command('table:cell-merge'), split: () => ctx.command('table:cell-split'),
    vtop: b => setCells(b, tableAt(b), { verticalAlign: 0 }), vmid: b => setCells(b, tableAt(b), { verticalAlign: 1 }), vbot: b => setCells(b, tableAt(b), { verticalAlign: 2 }),
    fill: () => ctx.command('table:cell-props'), bline: () => ctx.command('table:cell-props'), bwidth: () => ctx.command('table:cell-props'),
    ball: b => borders(b, 'ball'), bout: b => borders(b, 'bout'), bin: b => borders(b, 'bin'), bnone: b => borders(b, 'bnone'),
    tchar: b => { const t = tableAt(b), d = doc(b), tp = parse(d.getTableProperties(t.sec, t.para, t.ctrl)); if (tp.treatAsChar) { ctx.message('시험지에서는 표를 글자처럼 취급한 채로 둡니다(겹침 방지).'); return; } tx(b, 'inspector-table-char', () => d.setTableProperties(t.sec, t.para, t.ctrl, JSON.stringify({ treatAsChar: true }))); },
    pratio: () => { const el = root.querySelector('[data-ei-act="pratio"]'); el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') === 'false')); },
    pcol: b => { if (b.input.cursor?.getSelectedPictureRef?.()?.cellPath?.length) { if (!fitCellPicture(b)) ctx.message('이미 칸 너비에 맞습니다.'); return; } const ref = pictureRef(b), p = parse(b.properties(ref)), d = doc(b), pg = parse(d.getPageDef(ref.sec || 0)), cd = parse(d.getColumnDef(ref.sec || 0)), colW = (pg.width - pg.marginLeft - pg.marginRight - (cd.columnCount > 1 ? cd.spacing * (cd.columnCount - 1) : 0)) / Math.max(1, cd.columnCount); b.transaction('inspector-picture-fit', () => { b.setProperties(ref, { width: Math.round(colW), height: Math.round(colW * p.height / p.width) }); return true; }); },
    porig: b => { const ref = pictureRef(b), p = parse(b.properties(ref)); if (!(p.originalWidth > 0 && p.originalHeight > 0)) throw new Error('이 그림은 원래 크기 정보가 없습니다.'); b.transaction('inspector-picture-orig', () => { b.setProperties(ref, { width: p.originalWidth, height: p.originalHeight }); return true; }); },
    pchar: b => picture(b, l => { if (l.treatAsChar) { ctx.message('시험지에서는 그림을 글자처럼 취급한 채로 둡니다(겹침 방지).'); return l; } return { ...l, treatAsChar: true }; }),
    hl: (b, button) => ctx.highlight(button.dataset.color), hlclear: () => ctx.highlight('#ffffff'),
    pl1: b => picture(b, l => ({ ...l, treatAsChar: true })), pl2: b => picture(b, l => ({ ...l, treatAsChar: false, textWrap: 'Square' })),
    pl3: b => picture(b, l => ({ ...l, treatAsChar: false, textWrap: 'TopAndBottom' })), pl4: b => picture(b, l => ({ ...l, treatAsChar: false, textWrap: 'InFrontOfText' })),
    pl5: b => picture(b, l => ({ ...l, treatAsChar: false, textWrap: 'BehindText' })),
    pleft: b => picture(b, l => ({ ...l, alignment: 'Left' })), pcenter: b => picture(b, l => ({ ...l, alignment: 'Center' })), pright: b => picture(b, l => ({ ...l, alignment: 'Right' })),
    pborder: () => ctx.command('format:object-properties'), pbwidth: () => ctx.command('format:object-properties'),
    pcrop: () => ctx.actions.edit(), puncrop: () => ctx.actions.edit(),
    capnone: () => ctx.command('insert:caption-none'), capbottom: () => ctx.command('insert:caption-bottom'), captop: () => ctx.command('format:object-properties'),
    portrait: b => pageDef(b, p => p.landscape ? { ...p, landscape: false, width: Math.min(p.width, p.height), height: Math.max(p.width, p.height) } : p),
    landscape: b => pageDef(b, p => p.landscape ? p : { ...p, landscape: true, width: Math.max(p.width, p.height), height: Math.min(p.width, p.height) }),
    col1: b => setColumns(b, 1), col2: b => setColumns(b, 2), col3: b => setColumns(b, 3),
    colline: () => ctx.command('page:col-settings'),
    header: () => ctx.command('page:header-create'), footer: () => ctx.command('page:footer-create'), pagenum: (b, button) => ctx.openPicker(button, 'pagenum'),
  };
  root.addEventListener('mousedown', e => { if (e.target.closest('button') && !e.target.closest('input,select')) e.preventDefault(); }); // 누를 때 문서 커서를 잃지 않게
  root.addEventListener('click', e => {
    const tab = e.target.closest('[data-ei-pane]'); if (tab) { auto = FOLLOW.has(tab.dataset.eiPane); const at = cursorAt(); manualAt = at?.key || '?'; if (at) lastKind = at.kind; show(tab.dataset.eiPane); return; }
    const dropButton = e.target.closest('[data-er-drop]'); if (dropButton) { openDrop(dropButton); return; }
    const step = e.target.closest('[data-ei-step]');
    if (step) { const [key, d] = step.dataset.eiStep.split(':'); void run(async () => { const b = getBridge(); await STEP[key](b, Number(d)); ctx.refocus(); setTimeout(() => sync(), 60); }); return; }
    const act = e.target.closest('[data-ei-act]');
    if (act && ACT[act.dataset.eiAct]) void run(async () => { const b = getBridge(); if (!b?.input) throw new Error('시험지 편집기를 준비하는 중입니다.'); await ACT[act.dataset.eiAct](b, act); ctx.refocus(); setTimeout(() => sync(), 60); });
  });
  root.addEventListener('change', e => {
    const el = e.target;
    void run(async () => {
      const b = getBridge(), sdoc = studio();
      if (el.matches('[data-ei-font]') && sdoc) { const s = sdoc.getElementById('font-name'); s.value = el.value; s.dispatchEvent(new sdoc.defaultView.Event('change', { bubbles: true })); }
      if (el.matches('[data-ei-first]')) {
        if (el.value === 'none') b.input.applyParaFormat({ indent: 0 });
        else if (el.value === 'indent') ctx.command('para:indent-in');
        else if (!applyHangingIndent(b)) b.input.applyParaFormat({ indent: -2000 });
      }
      if (el.matches('[data-ei-paper]')) ctx.message(`용지를 ${setPaper(b, el.value)}로 바꿨습니다.`);
      ctx.refocus(); setTimeout(() => sync(), 60);
    });
  });
  // 크기 칸: 값을 눌러 직접 쓰기(Enter)
  root.addEventListener('dblclick', e => {
    const v = e.target.closest('[data-ei-val="size"]'); if (!v) return;
    const now = parseFloat(v.textContent) || 10, next = window.prompt('글자 크기(pt)', String(now)); if (!next) return;
    void run(async () => { const sdoc = studio(), s = sdoc?.getElementById('font-size'); if (!s) return; s.value = next; s.dispatchEvent(new sdoc.defaultView.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); ctx.refocus(); setTimeout(() => sync(), 60); });
  });
  show('text');
  return { sync, follow, show, get pane() { return pane; } };
}

// 5E 기능(예전 왼쪽 칸): 넣기 탭의 내용 넣기·지금 모드 도구, 다듬기 탭의 자동 다듬기. 모드 고르개는 머리줄(modeSeg).
export function installWorkTools(root, modeSeg, { ctx, run, focusTabs, palette, onMode }) {
  let mode = 'item';
  const tiles = root.querySelector('[data-el-modetools]');
  const items = () => focusTabs(ctx)[mode].filter(it => it !== '|' && it.length > 1);
  function render() {
    tiles.innerHTML = items().map((it, i) => `<button type="button" class="er-sm" data-el-i="${i}" title="${esc(it[1])}">${it[0]}</button>`).join('');
    modeSeg.querySelectorAll('[data-exam-ltab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.examLtab === mode)));
    root.querySelector('[data-el-modetitle]').textContent = MODE_TOOLS[mode];
    onMode?.(mode);
  }
  const ACT = {
    md: () => palette?.tool('convert'), excel: () => palette?.tool('exam_excel'), form: () => palette?.tool('form_fill'), photo: () => ctx.command('insert:image') /* 11-22: 팔레트 「사진」 창고는 집중 모드에서 안 보여 눌러도 아무 일이 없었다 — 리본 「그림」과 같은 그림 파일 넣기로 */,
    fit: () => palette?.tool('spacing_fit'), oneline: () => palette?.tool('spacing_fit'),
    chem: () => ctx.withBridge(b => { const n = applyScienceScripts(b); ctx.message(n ? `첨자 ${n}곳을 입혔습니다(실행 취소 ⌘Z).` : '첨자를 입힐 화학식·단위를 찾지 못했습니다.'); }),
    renum: () => ctx.withBridge(b => ctx.message(`문항 번호 ${renumberQuestions(b)}곳을 고쳤습니다.`)),
  };
  modeSeg.addEventListener('click', e => { const t = e.target.closest('[data-exam-ltab]'); if (!t) return; mode = t.dataset.examLtab; render(); });
  root.addEventListener('click', e => {
    const a = e.target.closest('[data-el-act]'); if (a && ACT[a.dataset.elAct]) { void run(async () => { await ACT[a.dataset.elAct](a); }); return; }
    const i = e.target.closest('[data-el-i]'); if (!i) return;
    const item = items()[Number(i.dataset.elI)];
    void run(async () => { await item[2](ctx, i); });
  });
  render();
  return { render, setMode: m => { mode = m; render(); }, get mode() { return mode; } };
}
