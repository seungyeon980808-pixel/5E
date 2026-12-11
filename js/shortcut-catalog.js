// 1.7.3 시안 28 「단축키 다시 정하기」의 「바뀔 키」 표 — 단축키 목록 창(⌘/)과 ⌘K 찾기가 같은 표를 읽는다.
// 키를 바꾸면 실제 처리 코드와 함께 여기도 고친다(목록 창에 옛 이름·안 되는 키·빠진 키가 남지 않게: F009·F077·F095).
// 키 적는 법: 'Mod' = 맥 ⌘ · 윈도우 Ctrl, 'Alt' = ⌥ · Alt, 'Shift' = ⇧ · Shift, 'Ctrl' = ⌃(맥에서도 Control).
//   배열은 「또는」(' · '로 이어 보임: G · ⌘G), 배열 안 배열은 짝(' / '로 이어 보임: ⇧C / ⇧V).
//   '~'로 시작하면 글 그대로 두고 맥 기호만 윈도우 글로 바꾼다.
// 표기는 한 가지: 맥 ⇧⌘Z / 윈도우 Ctrl+Shift+Z.
import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';

export const SHORTCUT_GROUPS = [
  ['도구', [
    ['선택', 'V'], ['회전', 'R'], ['타원', 'O'], ['직각삼각형', 'Y'], ['사각형', 'S'], ['직선', 'L'], ['꺾은선', 'P'], ['곡선', 'C'],
    ['자유 그리기', 'D'], ['텍스트', 'T'], ['지시선 라벨', 'Shift+T'], ['점', 'N'], ['각도 호 / 직각 표시', [['A', 'Shift+A']]],
    ['그래프 (삼각형을 고르면 뒤집기)', 'F'], ['자르기 (Tab: 모양 바꾸기)', 'E'], ['지연 자르기 / 확정', [['Mod+E', 'Mod+Enter']]], ['지우개', 'Shift+E'],
  ]],
  ['편집', [
    ['실행 취소', 'Mod+Z'], ['다시 실행', 'Mod+Shift+Z'], ['복사 / 붙여넣기 / 오려 두기', [['Mod+C', 'Mod+V', 'Mod+X']]], ['모두 고르기', 'Mod+A'],
    ['지우기', '~Delete · ⌫'], ['복제', 'Mod+D'], ['묶기', 'Mod+G'], ['묶음 풀기', 'Mod+Shift+G'],
    ['한 겹 위로 / 한 겹 아래로', [['Mod+]', 'Mod+['], ['PageUp', 'PageDown']]], ['잠금', 'K'],
    ['스타일 복사 / 붙이기', [['Shift+C', 'Shift+V']]], ['조금 / 크게 옮기기', [['방향키', 'Shift+방향키']]],
    ['좌우 정렬 / 상하 정렬 (첫째로 고른 것 기준)', [['W', 'H']]],
    ['좌우 등간격 / 상하 등간격 (셋 이상)', [['Shift+W', 'Shift+H']]],
    ['좌우 간격 줄이기 / 상하 간격 줄이기 (1mm씩)', [['Ctrl+Alt+W', 'Ctrl+Alt+H']]],
    ['크기 5% 키우기 / 줄이기', [['Mod+↑', 'Mod+↓']]],
    ['크기 20% 키우기 / 줄이기', [['Mod+Shift+↑', 'Mod+Shift+↓']]],
    ['선 굵기 0.1 늘이기 / 줄이기', [['Alt+↑', 'Alt+↓']]], ['고른 것 풀기 / 도구 끝내기', 'Escape'],
  ]],
  ['보기', [
    ['화면 옮기기 (짧게 누르면 가운데)', '~Space 누른 채 끌기'], ['확대 / 축소', [['Mod+=', 'Mod+-']]], ['기본 배율', 'Mod+0'],
    ['도화지에 맞춤 / 고른 것에 맞춤', [['Shift+1', 'Shift+2']]], ['배율 고르기', 'Alt+Z'], ['전체 화면', 'Alt+Enter'],
    ['격자 켜기 · 끄기', "Mod+'"], ['자동 정렬(스냅) 켜기 · 끄기', 'Mod+Shift+;'], ['두 패널 한꺼번에 접기 · 펴기', 'Mod+\\'],
  ]],
  ['파일', [
    ['프로젝트 저장', 'Mod+S'], ['프로젝트 불러오기', 'Mod+O'], ['이미지 불러오기(한 페이지에)', 'Mod+Shift+O'],
    ['이미지로 내보내기', 'Alt+P'], ['빠른 캡처(자르기 상자)', 'Alt+C'], ['파일 메뉴', 'Alt+F'],
  ]],
  ['창 열기', [
    ['기능 찾기', 'Mod+K'], ['그림 찾기', 'Mod+F'], ['단축키 목록', 'Mod+/'], ['설정', 'Mod+,'], ['Pro ↔ Lite', 'Alt+M'], ['AI 연결', 'Alt+A'],
    ['이미지 객체화', 'Alt+B'], ['클립보드 (⚙에서 키 고름)', 'Alt+V'],
    ['오브젝트 · 라이브러리 · AI 그래프 · AI 이미지', ['Alt+O', 'Alt+L', 'Alt+G', 'Alt+I']],
    ['5E_exam 열기 / 문항 설계', [['Alt+E', 'Alt+D']]], ['5E 세 프로그램 바꾸기', ['Mod+Alt+1', 'Mod+Alt+2', 'Mod+Alt+3']],
  ]],
  // 1.8.0(A11): 하네스(대화 화면) 키도 이 한 목록에 — 따로 있던 첫 화면 책 단추 메뉴는 뺐다.
  ['대화 화면', [
    ['새 대화', 'Mod+N'], ['옆줄 접기 · 펴기', 'Mod+\\'], ['결과물 칸 / 크게', [['Mod+.', 'Mod+Shift+.']]], ['첫 화면', 'Mod+Alt+0'],
    ['image · exam · hwp · 라이브러리', ['Mod+Alt+1', 'Mod+Alt+2', 'Mod+Alt+3', 'Mod+Alt+4']], ['클립보드 (설정에서 키 고름)', 'Mod+Shift+V'],
    ['화면 색 바꾸기', 'Mod+Shift+L'], ['전체 화면', 'Ctrl+Mod+F'],
    ['문항 글 누르기', '~코멘트'], ['칸 두 번 누르기', '~그 자리 고치기'], ['그림 두 번 누르기', '~image로'],
  ]],
  ['AI 편집', [
    ['원본 · 수정본 · 비교', ['Alt+1', 'Alt+2', 'Alt+3']], ['원본 → 수정본 → 비교 넘기기 / 거꾸로 (그림 칸)', [['Tab', 'Shift+Tab']]], ['이미지 추가 (새 작업대)', 'Mod+N'], ['변환하기 / 실행 중이면 멈추기', 'Mod+Enter'], ['수정본 라벨 켜기·끄기', 'Space'],
    ['작업대 오가기 (작업 목록)', [['↑', '↓']]],
    ['선택 · 텍스트 · 지시선 라벨', ['V', 'T', 'Shift+T']], ['자르기 · 지연 자르기 · 지우개', ['E', 'Mod+E', 'Shift+E']],
    ['좌우 정렬 / 상하 정렬 (라벨 둘 이상)', [['W', 'H']]], ['좌우 등간격 / 상하 등간격 (라벨 셋 이상)', [['Shift+W', 'Shift+H']]], ['좌우 간격 줄이기 / 상하 간격 줄이기 (1mm씩)', [['Ctrl+Alt+W', 'Ctrl+Alt+H']]], ['글자 크기 / 간격', [['~[ ]', '~⇧[ ⇧]']]],
    ['라벨 옮기기 1점 / 10점', [['방향키', 'Shift+방향키']]], ['글씨 크기 0.5pt 키우기 / 줄이기', [['Mod+↑', 'Mod+↓']]], ['글씨 크기 2pt 키우기 / 줄이기', [['Mod+Shift+↑', 'Mod+Shift+↓']]], ['수정 저장', 'Mod+S'],
    ['자르기 막대: 잘라내기 · 지우기 · 복사', ['Enter', '~⌫', 'Mod+C']],
  ]],
];

// 키를 뺀 기능(시안 28 결정 A) — 목록 창 맨 아래 한 줄. ⌘K에서 이 이름으로 찾는다.
export const KEYLESS_NAMES = ['격자 간격', '도구 기본값', '기본 글꼴', '백업', '복원', '화면 색', '공유', '패널 하나씩', '단축키 늘 보이기', '가운데 고정'];

const MAC = { Mod: '⌘', Alt: '⌥', Shift: '⇧', Ctrl: '⌃' }, ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod'];
const MAC_KEY = { Enter: '↩', Escape: 'Esc', '-': '−' }, WIN_KEY = { Escape: 'Esc', '-': '−' };
const WIN_MODS = { '⌥⇧⌘': 'Ctrl+Alt+Shift+', '⌥⌘': 'Ctrl+Alt+', '⇧⌘': 'Ctrl+Shift+', '⌘': 'Ctrl+', '⌥⇧': 'Alt+Shift+', '⌥': 'Alt+', '⇧': 'Shift+', '⌃': 'Ctrl+' };
const winText = text => text.replace(/⌥⇧⌘|⌥⌘|⇧⌘|⌘|⌥⇧|⌥|⇧|⌃/g, m => WIN_MODS[m]).replace(/↩/g, 'Enter').replace(/⌫/g, 'Backspace');

// 'Mod+Shift+Z' → 맥 「⇧⌘Z」 / 윈도우 「Ctrl+Shift+Z」. mac을 주지 않으면 지금 단축키 기준(설정)을 따른다.
export function formatKey(spec, mac = IS_MAC) {
  if (spec.startsWith('~')) return mac ? spec.slice(1) : winText(spec.slice(1));
  const parts = spec.split('+');
  let key = parts.pop();
  if (key === '') { key = '+'; parts.pop(); }
  const mods = new Set(parts);
  if (mac) return ORDER.filter(m => mods.has(m)).map(m => MAC[m]).join('') + (MAC_KEY[key] || key);
  const win = [(mods.has('Mod') || mods.has('Ctrl')) && 'Ctrl', mods.has('Alt') && 'Alt', mods.has('Shift') && 'Shift'].filter(Boolean);
  return [...win, WIN_KEY[key] || key].join('+');
}

export const formatKeys = (keys, mac = IS_MAC) => (Array.isArray(keys) ? keys : [keys])
  .map(item => (Array.isArray(item) ? item.map(spec => formatKey(spec, mac)).join(' / ') : formatKey(item, mac))).join(' · ');
