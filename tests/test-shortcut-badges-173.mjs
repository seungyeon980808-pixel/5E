// 1.7.3(시안 5·7 단축키 보이기): title 「이름 (키)」에서 키를 읽어 단추에 키 표를 붙인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shortcutFromTitle, shortcutLabel } from '../js/shortcut-hints.js';

test('title 끝 괄호의 키만 읽는다 — 키가 아닌 괄호는 무시', () => {
  assert.equal(shortcutFromTitle('선택 (V)'), 'V');
  assert.equal(shortcutFromTitle('실행 취소 (Ctrl+Z)'), 'Ctrl+Z');
  assert.equal(shortcutFromTitle('다시 실행 (Ctrl+Shift+Z)'), 'Ctrl+Shift+Z');
  assert.equal(shortcutFromTitle('지시선 라벨 (⇧T)'), '⇧T');
  assert.equal(shortcutFromTitle('닫기 (Esc)'), 'Esc');
  assert.equal(shortcutFromTitle('소스코드 (GitHub)'), '');
  assert.equal(shortcutFromTitle('자'), '');
});

test('맥은 ⌘⇧⌥ 기호로, 윈도우는 그대로', () => {
  assert.equal(shortcutLabel('Ctrl+Shift+Z', true), '⌘⇧Z');
  assert.equal(shortcutLabel('Alt+Enter', true), '⌥Enter');
  assert.equal(shortcutLabel('Ctrl+Space', true), '⌘Space');
  assert.equal(shortcutLabel('Ctrl+Z', false), 'Ctrl+Z');
  assert.equal(shortcutLabel('V', true), 'V');
});
