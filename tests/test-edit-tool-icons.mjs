// 결정 E01: 캔버스 도구 칸과 AI 이미지 창 「직접 편집」은 같은 아이콘을 쓴다(js/edit-tool-icons.js ↔ index.html).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EDIT_TOOL_ICONS } from '../js/edit-tool-icons.js';
import { EDIT_TOOLS } from '../js/ai-edit-tools.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const norm = s => s.replace(/\s+/g, ' ').trim();
const canvasIcon = selector => {
  const at = html.indexOf(selector);
  assert.ok(at >= 0, `index.html에 ${selector}`);
  const svg = html.slice(at).match(/<svg[^>]*>([\s\S]*?)<\/svg>/);
  return norm(svg[1]);
};
test('AI 창 직접 편집 아이콘 = 캔버스 도구 칸 아이콘', () => {
  const pairs = { select: 'data-tool="V"', rotate: 'data-tool="rotate"', erase: 'data-tool="ERASE"', crop: 'data-tool="CROP"',
    text: 'id="tool-text-merged"', leader: 'data-symbol="labeler" data-lite-label', line: 'id="tool-line-merged"',
    arrow: 'data-symbol="arrowline"', dimension: 'data-symbol="lengthline"', 'align-y': 'data-arrange-cmd="align-y"', 'align-x': 'data-arrange-cmd="align-x"' };
  for (const [id, selector] of Object.entries(pairs)) assert.equal(norm(EDIT_TOOL_ICONS[id]), canvasIcon(selector), id);
  for (const tool of EDIT_TOOLS) assert.ok(EDIT_TOOL_ICONS[tool.id], `AI 도구 ${tool.id}의 아이콘이 한 벌 안에 있다`);
});
