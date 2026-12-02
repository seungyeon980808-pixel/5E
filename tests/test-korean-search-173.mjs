// 1.7.3 시안 17: ⌘K 기능 찾기 — 이름 일부·초성으로 찾기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRank, bestRank, initialOf } from '../js/korean-search.js';

test('초성', () => {
  assert.equal(initialOf('복'), 'ㅂ');
  assert.equal(initialOf('제'), 'ㅈ');
  assert.equal(initialOf('A'), 'A');
});

test('이름 일부·초성·섞어 쓰기로 맞는다', () => {
  assert.equal(matchRank('복제', '복'), 0);
  assert.equal(matchRank('백업에서 복원', '복원'), 1);
  assert.equal(matchRank('복제', 'ㅂㅈ'), 2);
  assert.equal(matchRank('격자 간격 늘리기', 'ㄱㄱ'), 2);
  assert.equal(matchRank('격자 간격 늘리기', '간격ㄴ'), 2);
  assert.equal(matchRank('격자 간격 늘리기', '격자간격'), 0);
  assert.equal(matchRank('복제', 'ㄱㅈ'), -1);
  assert.equal(matchRank('Pro ↔ Lite', 'lite'), 1);
});

test('찾기 말로만 맞으면 뒤로', () => {
  assert.equal(bestRank('백업 만들기', ['설정 저장하기'], '백업'), 0);
  assert.equal(bestRank('백업 만들기', ['설정 저장하기'], '설정'), 3);
  assert.equal(bestRank('백업 만들기', ['설정 저장하기'], '그림'), -1);
});
