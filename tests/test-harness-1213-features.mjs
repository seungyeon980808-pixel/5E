// 12-13 구현 세 가지: 접힌 사이드바 두 글자 라벨, 대화 왼쪽 눈금, 이미지 생성 상태 연동 — 단위 검사
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');

// ── 1. 접힌 사이드바 두 글자 라벨: HTML에 data-rail 속성이 있는지 ──
test('사이드바 도구 다섯에 data-rail 약어가 있다', () => {
  const html = readFileSync(resolve(ROOT, 'assets/harness/index.html'), 'utf8');
  const expected = [
    ['image', 'im'],
    ['exam', 'ex'],
    ['hwp', 'hw'],
    ['lib', 'li'],
  ];
  for (const [tool, rail] of expected) {
    const re = new RegExp(`data-tool="${tool}"[^>]*data-rail="${rail}"`);
    assert.ok(re.test(html), `data-tool="${tool}"에 data-rail="${rail}"이 있어야 합니다`);
  }
  // clipboard(bClip)는 data-tool 대신 id
  assert.ok(/id="bClip"[^>]*data-rail="cl"/.test(html), 'bClip에 data-rail="cl"이 있어야 합니다');
});

test('접힌 사이드바 CSS에 data-rail 의사 요소 규칙이 있다', () => {
  const css = readFileSync(resolve(ROOT, 'assets/harness/harness.css'), 'utf8');
  assert.ok(css.includes('.side-off .nav[data-rail]:after'), '접힌 상태 두 글자 라벨 CSS 규칙이 있어야 합니다');
  assert.ok(css.includes('content:attr(data-rail)'), 'data-rail 값을 content로 쓰는 규칙이 있어야 합니다');
});

// ── 2. 대화 왼쪽 눈금: 정규식과 HTML 생성 로직 검사 ──
test('문항 번호 감지 정규식이 @N번, N번 패턴을 잡는다', () => {
  const RE_QREF = /(?:@|^|\s)(\d{1,2})번/g;
  const cases = [
    ['@3번 그림을 고쳐 주세요', [3]],
    ['1번과 2번을 비교해 주세요', [1, 2]],
    ['@10번 해설이 틀렸어요', [10]],
    ['100번은 없어요', []],  // 세 자리는 무시
    ['그림이 잘 안 보여요', []],
  ];
  for (const [text, expected] of cases) {
    RE_QREF.lastIndex = 0;
    const found = new Set();
    for (const m of text.matchAll(RE_QREF)) found.add(Number(m[1]));
    assert.deepEqual([...found].sort(), expected.sort(), `"${text}"에서 ${JSON.stringify(expected)}를 찾아야 합니다`);
  }
});

test('대화 눈금 표시와 클릭 핸들러·CSS 규칙을 연결한다', () => {
  const js = readFileSync(resolve(ROOT, 'assets/harness/app.js'), 'utf8');
  const view=readFileSync(resolve(ROOT,'assets/harness/view/chat.js'),'utf8');
  assert.ok(js.includes('data-ruler-q') && view.includes('data-ruler-q'), 'data-ruler-q 속성이 렌더링 코드에 있어야 합니다');
  assert.ok(view.includes('hx-ruler'), 'hx-ruler 클래스가 있어야 합니다');
  assert.ok(js.includes("hx-flash"), 'hx-flash 반짝 클래스가 있어야 합니다');

  const css = readFileSync(resolve(ROOT, 'assets/harness/harness.css'), 'utf8');
  assert.ok(css.includes('.hx-ruler-mark'), '눈금 마커 CSS가 있어야 합니다');
  assert.ok(css.includes('.hx-ruler-mark:hover'), '눈금 hover 스타일이 있어야 합니다');
  assert.ok(css.includes('.qrow.hx-flash'), '문항 행 반짝 CSS가 있어야 합니다');
});

// ── 3. 이미지 생성 상태 연동 ──
test('workspace-visual에 그룹 키와 취소 연동이 있다', () => {
  const js = readFileSync(resolve(ROOT, 'assets/harness/workspace-visual.js'), 'utf8');
  assert.ok(js.includes("GROUP='wt-figure'"), 'wt-figure 그룹 키가 있어야 합니다');
  assert.ok(js.includes('{group:GROUP}'), 'call에 group 옵션을 전달해야 합니다');
  assert.ok(js.includes('data-cancel'), '취소 버튼이 있어야 합니다');
  assert.ok(js.includes('cancelGroup'), 'cancelGroup을 받아 써야 합니다');
});

test('workspace-tabs에서 cancelGroup을 받는다', () => {
  const js = readFileSync(resolve(ROOT, 'assets/harness/workspace-tabs.js'), 'utf8');
  assert.ok(js.includes('cancelGroup'), 'cancelGroup을 destructure해야 합니다');
});

test('installWorkspaceTabs 호출에 cancelGroup이 전달된다', () => {
  const js = readFileSync(resolve(ROOT, 'assets/harness/app.js'), 'utf8');
  assert.ok(
    /installWorkspaceTabs\(\{[^}]*cancelGroup/.test(js),
    'installWorkspaceTabs 호출 인자에 cancelGroup이 있어야 합니다'
  );
});

test('workspace-tabs.css에 로딩·완료 상태 스타일이 있다', () => {
  const css = readFileSync(resolve(ROOT, 'assets/harness/workspace-tabs.css'), 'utf8');
  assert.ok(css.includes('.wt-loading'), '로딩 상태 클래스가 있어야 합니다');
  assert.ok(css.includes('.wt-done'), '완료 상태 클래스가 있어야 합니다');
  assert.ok(css.includes('wt-pulse'), '로딩 애니메이션이 있어야 합니다');
});
