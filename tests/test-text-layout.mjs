// 12-14 캔버스 글자 배치(쓰기 방향 · 가로/세로 정렬) — 순수 규칙 검사.
import assert from 'node:assert/strict';
import {
  alignOf, valignOf, writingOf, textRenderAnchor, normalizeTextLayout, relayoutText,
  layoutFieldsFromDefaults, textBlockSize,
} from '../js/text-layout.js';

const base = { id: 't', type: 'text', x: 10, y: 20, fontSize: 4, text: 'AB\nCDEF', rotation: 0 };

// 옛 파일(필드 없음)은 옛 그림 그대로: 가로 = 왼쪽·위, 세로 = 가운데·위
assert.deepEqual([writingOf(base), alignOf(base), valignOf(base)], ['horizontal', 'left', 'top']);
assert.deepEqual(textRenderAnchor(base), { anchor: 'start', x: 10, y: 20, vertical: false });
const v = { ...base, textOrient: 'vertical' };
assert.deepEqual([alignOf(v), valignOf(v)], ['center', 'top']);
assert.deepEqual(textRenderAnchor(v), { anchor: 'middle', x: 10, y: 20, vertical: true });

// 정렬별 앵커: 가로 정렬 = text-anchor, 세로 정렬 = 묶음 높이만큼 위로
const h2 = textBlockSize(base).h; // 두 줄 = 4 + 4×1.4
assert.equal(h2, 4 + 4 * 1.4);
assert.equal(textRenderAnchor({ ...base, textAlign: 'right' }).anchor, 'end');
assert.equal(textRenderAnchor({ ...base, textAlign: 'center' }).anchor, 'middle');
assert.equal(textRenderAnchor({ ...base, textVAlign: 'bottom' }).y, 20 - h2);
assert.equal(textRenderAnchor({ ...base, textVAlign: 'middle' }).y, 20 - h2 / 2);
// 세로쓰기 가로 정렬: 기둥 가운데 x가 왼쪽이면 +반 글자, 오른쪽이면 -반 글자
assert.equal(textRenderAnchor({ ...v, textAlign: 'left' }).x, 12);
assert.equal(textRenderAnchor({ ...v, textAlign: 'right' }).x, 8);
// 세로쓰기는 줄바꿈을 무시하고 6자 기둥
assert.equal(textBlockSize(v).h, 4 + 5 * 4 * 1.05);

// 불러오기 다듬기: 모르는 값·기본값은 지운다
const dirty = normalizeTextLayout({ type: 'text', textOrient: 'sideways', textAlign: 'left', textVAlign: 'nope' });
assert.deepEqual(Object.keys(dirty).sort(), ['type']);
const vClean = normalizeTextLayout({ type: 'text', textOrient: 'vertical', textAlign: 'center', textVAlign: 'bottom' });
assert.deepEqual(vClean, { type: 'text', textOrient: 'vertical', textVAlign: 'bottom' });

// 정렬을 바꿔도 화면의 묶음 왼쪽 위는 제자리(기준점만 옮김)
const W = 16; // 잰 너비
const toCenter = relayoutText(base, { align: 'center' }, { measuredWidth: W });
assert.deepEqual(toCenter, { x: 18, y: 20, textOrient: undefined, textAlign: 'center', textVAlign: undefined });
const toBottom = relayoutText(base, { valign: 'bottom' }, { measuredWidth: W });
assert.equal(toBottom.y, Math.round((20 + h2) * 1000) / 1000);
// 장평 1.5면 화면 너비가 1.5배라 기준점도 1.5배 옮긴다
assert.equal(relayoutText(base, { align: 'right' }, { measuredWidth: W, widthScale: 1.5 }).x, 10 + 24);
// 회전 90°: 오른쪽 정렬로 바꾸면 기준점이 돌아간 방향(아래)으로 옮겨진다
const rot = relayoutText({ ...base, rotation: 90 }, { align: 'right' }, { measuredWidth: W });
assert.ok(Math.abs(rot.x - 10) < 1e-9 && Math.abs(rot.y - 36) < 1e-9, JSON.stringify(rot));
// 회전과 쓰기 방향은 따로: 세로쓰기로 바꿔도 rotation은 그대로 두고 배치 필드만 준다
const toV = relayoutText({ ...base, rotation: 30 }, { writing: 'vertical' }, { measuredWidth: W });
assert.equal(toV.textOrient, 'vertical');
assert.ok(!('rotation' in toV));
// 가로쓰기 → 세로쓰기(회전 0): 왼쪽 위 모서리 유지 → 기둥 가운데 = 왼쪽 + 반 글자
assert.deepEqual([relayoutText(base, { writing: 'vertical' }, { measuredWidth: W }).x, relayoutText(base, { writing: 'vertical' }).y], [12, 20]);
// 되돌리면 제자리
const back = relayoutText({ ...base, ...relayoutText(base, { writing: 'vertical' }) }, { writing: 'horizontal' });
assert.deepEqual([back.x, back.y, back.textOrient], [10, 20, undefined]);

// 새 글자 기본값 → 필드(기본은 넣지 않음)
assert.deepEqual(layoutFieldsFromDefaults({ writing: 'horizontal', align: 'left', valign: 'top' }), {});
assert.deepEqual(layoutFieldsFromDefaults({ writing: 'vertical', align: 'right', valign: 'middle' }), { textOrient: 'vertical', textAlign: 'right', textVAlign: 'middle' });

console.log('text layout rules passed');
