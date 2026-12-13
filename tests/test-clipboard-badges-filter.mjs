// 12-13 검수 시안: 클립보드 3종 배지·필터·열·미리보기·곡선 모션·알림 구현 검증
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = await readFile(resolve(root, 'css/clipboard-strip.css'), 'utf8');
const js = await readFile(resolve(root, 'js/clipboard-view.js'), 'utf8');

// ── 1. 3종 배지 색상 ──
test('CSS: img·obj·graph 종류별 배지 색상이 있다', () => {
  for (const kind of ['img', 'obj', 'graph']) {
    assert.ok(css.includes(`[data-kind="${kind}"]`), `data-kind="${kind}" 선택자 없음`);
    assert.ok(css.includes(`[data-kind="${kind}"] .cbs-kind`), `${kind} 배지 색상 규칙 없음`);
  }
});

test('JS: 카드 HTML에 data-kind 속성이 있다', () => {
  assert.ok(js.includes('data-kind="${kindOf(it)}"'), 'card() 에 data-kind 없음');
});

// ── 2. 종류 필터 ──
test('CSS: 필터 단추(.cbs-fb) 스타일이 있다', () => {
  assert.ok(css.includes('.cbs-fb'), '.cbs-fb 선택자 없음');
  assert.ok(css.includes('.cbs-fb[aria-pressed="true"]'), '필터 단추 활성 상태 없음');
});

test('JS: kindFilter 상태가 있고 visible()에서 걸러진다', () => {
  assert.ok(js.includes('kindFilter'), 'kindFilter 변수 없음');
  assert.ok(js.includes('kindFilter || kindOf(i)'), 'visible() 에 kindFilter 필터링 없음');
});

test('JS: 필터 단추가 머리줄에 렌더링된다', () => {
  assert.ok(js.includes('data-cbs-filter="img"'), '이미지 필터 단추 없음');
  assert.ok(js.includes('data-cbs-filter="obj"'), '객체 필터 단추 없음');
  assert.ok(js.includes('data-cbs-filter="graph"'), '그래프 필터 단추 없음');
});

test('JS: 필터 클릭 처리기가 있다', () => {
  assert.ok(js.includes('[data-cbs-filter]'), '필터 클릭 처리기 없음');
  assert.ok(js.includes('kindFilter === k ? null : k'), '필터 토글 로직 없음');
});

// ── 3. 2/3/4열 ──
test('CSS: cols-2·3·4 클래스로 열 수가 바뀐다', () => {
  for (const n of [2, 3, 4]) {
    assert.ok(css.includes(`.cols-${n}`), `cols-${n} 클래스 없음`);
    assert.ok(css.includes(`repeat(${n},1fr)`), `${n}열 grid 규칙 없음`);
  }
});

test('JS: cols 상태와 열 수 단추가 있다', () => {
  assert.ok(js.includes(', cols = 0'), 'cols 초기값 없음');
  assert.ok(js.includes('data-cbs-col='), '열 수 단추 없음');
  assert.ok(js.includes("classList.toggle(`cols-${c}`"), '열 수 클래스 토글 없음');
});

test('CSS: 열 수 단추(.cbs-cb) 스타일이 있다', () => {
  assert.ok(css.includes('.cbs-cb'), '.cbs-cb 선택자 없음');
  assert.ok(css.includes('.cbs-cols'), '.cbs-cols 컨테이너 없음');
});

// ── 4. 미리보기 ──
test('CSS: 미리보기 tooltip(.cbs-hover-tip) 스타일이 있다', () => {
  assert.ok(css.includes('.cbs-hover-tip'), '.cbs-hover-tip 선택자 없음');
  assert.ok(css.includes('.cbs-hover-tip.show'), '.cbs-hover-tip.show 없음');
});

test('JS: 미리보기 tooltip 요소와 이벤트 처리가 있다', () => {
  assert.ok(js.includes('cbs-hover-tip'), 'hover-tip 요소 생성 없음');
  assert.ok(js.includes('hoverTimer'), 'hoverTimer 변수 없음');
  assert.ok(js.includes("hoverTip.classList.add('show')"), 'hover tip 보이기 없음');
  assert.ok(js.includes("hoverTip.classList.remove('show')"), 'hover tip 숨기기 없음');
});

// ── 5. 복사 모션 곡선 ──
test('CSS: 곡선 모션(.curve-fly) 스타일이 있다', () => {
  assert.ok(css.includes('.cbs-ghost.curve-fly'), '.curve-fly 선택자 없음');
});

test('JS: fly()에서 4키프레임 곡선 애니메이션을 쓴다', () => {
  assert.ok(js.includes("g.classList.add('curve-fly')"), 'fly() 에 curve-fly 클래스 없음');
  // 기존 3키프레임이 아닌 4키프레임인지
  const flySection = js.slice(js.indexOf("g.classList.add('curve-fly')"), js.indexOf("g.classList.add('curve-fly')") + 600);
  const offsets = flySection.match(/offset:\s*\.\d+/g) || [];
  assert.ok(offsets.length >= 2, `4키프레임(중간 2개 이상) 필요, 실제 ${offsets.length}개`);
});

// ── 6. 알림 개선 ──
test('CSS: 알림 ok 상태와 진입 애니메이션이 있다', () => {
  assert.ok(css.includes('.cbs-toast.ok'), '.cbs-toast.ok 없음');
  assert.ok(css.includes('cbs-toast-in'), 'cbs-toast-in 애니메이션 없음');
});

test('JS: toastAt에 ok 매개변수가 있다', () => {
  assert.ok(js.includes('ok = false'), 'toastAt ok 매개변수 없음');
  assert.ok(js.includes("'ok'"), '토스트 ok 클래스 토글 없음');
});

// ── 7. 열기 시 초기화 ──
test('JS: 닫을 때 kindFilter가 초기화된다', () => {
  assert.ok(js.includes('kindFilter = null; lastMulti'), '닫을 때 kindFilter 초기화 없음');
});

// ── 8. kindSvg 헬퍼 ──
test('JS: kindSvg 헬퍼가 필터 단추에 쓰인다', () => {
  assert.ok(js.includes('const kindSvg'), 'kindSvg 함수 없음');
  assert.ok(js.includes('${kindSvg('), '필터 단추에서 kindSvg 호출 없음');
});
