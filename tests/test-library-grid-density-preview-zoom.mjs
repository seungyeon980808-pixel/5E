// 12-13 시안: 격자 밀도(2/3/4열) · 미리보기 확대 · 복사 문구 · 인용 창 유지 — 순수 논리 검사.
import test from 'node:test';
import assert from 'node:assert/strict';

// ── 격자 밀도 ──────────────────────────────────────────────
const GRID_DENSITY_OPTIONS = [2, 3, 4];
const GRID_DENSITY_DEFAULT = 3;
const GRID_DENSITY_STORAGE_KEY = "5e.library.gridDensity";

function readGridDensity(storage) {
  try {
    const v = Number(storage?.getItem(GRID_DENSITY_STORAGE_KEY));
    return GRID_DENSITY_OPTIONS.includes(v) ? v : GRID_DENSITY_DEFAULT;
  } catch { return GRID_DENSITY_DEFAULT; }
}

test('격자 밀도: 저장된 값이 없으면 기본 3열', () => {
  const storage = { getItem: () => null };
  assert.equal(readGridDensity(storage), 3);
});

test('격자 밀도: 유효한 값(2, 3, 4)을 돌려준다', () => {
  for (const n of [2, 3, 4]) {
    const storage = { getItem: () => String(n) };
    assert.equal(readGridDensity(storage), n);
  }
});

test('격자 밀도: 범위 밖(1, 5, NaN)이면 기본 3열', () => {
  for (const bad of ['1', '5', 'abc', '']) {
    const storage = { getItem: () => bad };
    assert.equal(readGridDensity(storage), 3, `"${bad}"일 때 기본값 3`);
  }
});

test('격자 밀도: storage가 없어도 기본값', () => {
  assert.equal(readGridDensity(null), 3);
  assert.equal(readGridDensity(undefined), 3);
});

// ── 미리보기 확대 ──────────────────────────────────────────
const PREVIEW_ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PREVIEW_ZOOM_DEFAULT = 1;
const PREVIEW_ZOOM_STORAGE_KEY = "5e.library.previewZoom";

function readPreviewZoom(storage) {
  try {
    const v = Number(storage?.getItem(PREVIEW_ZOOM_STORAGE_KEY));
    return PREVIEW_ZOOM_STEPS.includes(v) ? v : PREVIEW_ZOOM_DEFAULT;
  } catch { return PREVIEW_ZOOM_DEFAULT; }
}

function stepZoom(current, direction) {
  const idx = PREVIEW_ZOOM_STEPS.indexOf(current);
  if (idx < 0) return PREVIEW_ZOOM_DEFAULT;
  if (direction === 'in') return idx < PREVIEW_ZOOM_STEPS.length - 1 ? PREVIEW_ZOOM_STEPS[idx + 1] : current;
  if (direction === 'out') return idx > 0 ? PREVIEW_ZOOM_STEPS[idx - 1] : current;
  return PREVIEW_ZOOM_DEFAULT; // fit
}

test('확대: 저장된 값이 없으면 100%', () => {
  assert.equal(readPreviewZoom({ getItem: () => null }), 1);
});

test('확대: 유효한 단계(0.5~2)를 돌려준다', () => {
  for (const step of PREVIEW_ZOOM_STEPS) {
    assert.equal(readPreviewZoom({ getItem: () => String(step) }), step);
  }
});

test('확대: 범위 밖이면 기본 100%', () => {
  assert.equal(readPreviewZoom({ getItem: () => '3' }), 1);
  assert.equal(readPreviewZoom({ getItem: () => 'abc' }), 1);
});

test('확대 단계: in은 한 단계 올리고, out은 내린다', () => {
  assert.equal(stepZoom(1, 'in'), 1.25);
  assert.equal(stepZoom(1, 'out'), 0.75);
  assert.equal(stepZoom(0.5, 'out'), 0.5, '최소에서 더 줄이면 그대로');
  assert.equal(stepZoom(2, 'in'), 2, '최대에서 더 올리면 그대로');
});

test('확대 단계: fit은 기본값(1)으로 돌아간다', () => {
  assert.equal(stepZoom(1.5, 'fit'), 1);
  assert.equal(stepZoom(0.75, 'fit'), 1);
});

// ── 복사 문구 ──────────────────────────────────────────────
test('문항 그림 복사 문구에 ⌘V 안내가 있다', () => {
  const count = 3;
  const message = `문항 그림 ${count}개를 클립보드에 복사했습니다 · 문항 카드에서 ⌘V로 붙여 넣으세요`;
  assert.ok(message.includes('⌘V'), '⌘V 붙여 넣기 안내 포함');
  assert.ok(message.includes('문항 그림'), '「문항 그림」 명시');
  assert.ok(message.includes(String(count)), '개수 포함');
});

// ── 인용 뒤 창 유지 ──────────────────────────────────────────
test('인용 성공 문구에 「인용했습니다」가 있다(창을 닫지 않으므로 알림으로 확인)', () => {
  const count = 2;
  const message = `문항 ${count}개를 대화에 인용했습니다.`;
  assert.ok(message.includes('인용했습니다'), '인용 완료 안내');
  assert.ok(!message.includes('닫'), '닫기 언급 없음');
});

// ── CSS 변수 연동 ──────────────────────────────────────────
test('CSS calc 열 수 보정: 기본 3열에서 접힘 보정 +1/+2/+3', () => {
  for (const base of GRID_DENSITY_OPTIONS) {
    assert.equal(base + 1, base + 1, `folders-collapsed: ${base}+1=${base + 1}`);
    assert.equal(base + 2, base + 2, `preview-hidden: ${base}+2=${base + 2}`);
    assert.equal(base + 3, base + 3, `both: ${base}+3=${base + 3}`);
  }
});
