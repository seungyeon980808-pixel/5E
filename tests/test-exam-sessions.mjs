// 12-14 개편안 「exam」: 세션 목록의 순수 함수 — 하네스 목록 줄 거르기·정렬, 수정일 글, 찾기, 화면 글.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionRows, editedLabel, matchSession, sessionsHtml, tabsHtml, openHarnessSession } from '../assets/exampool/sheet/session-view.js';

const now = new Date(2026, 11, 14, 15, 0);
const list = [
  { id: 'a', title: '물리학Ⅱ · 포물선 운동', head: 'v0.2', stage: 'design', at: new Date(2026, 11, 14, 9).toISOString(), empty: false, n: 1 },
  { id: 'b', title: '빈 새 대화', stage: 'design', at: new Date(2026, 11, 14, 10).toISOString(), empty: true, n: 0 },
  { id: 'c', title: '생명과학Ⅰ 기말', stage: 'review', at: new Date(2026, 11, 13, 9).toISOString(), empty: false, n: 20 },
  { id: 'd', title: '보관한 대화', stage: 'final', at: new Date(2026, 11, 14, 11).toISOString(), empty: false, n: 3 },
  { id: 'e', title: '고정한 옛 대화', stage: 'typeset', at: new Date(2026, 10, 2).toISOString(), empty: false, n: 8 },
  null, { title: 'id 없음' },
];
const meta = { d: { archived: 1 }, e: { pinned: 1 } };

test('빈 대화·보관한 대화를 빼고 고정 먼저, 그다음 최근 고친 순', () => {
  const rows = sessionRows(list, meta);
  assert.deepEqual(rows.map(r => r.id), ['e', 'a', 'c']);
  assert.deepEqual(rows[1], { id: 'a', title: '물리학Ⅱ · 포물선 운동', at: list[0].at, n: 1, stage: '설계 중', head: 'v0.2', pinned: false });
  assert.equal(rows[0].pinned, true);
  assert.deepEqual(sessionRows(undefined), []);
});

test('수정일은 오늘·어제·날짜로', () => {
  assert.equal(editedLabel(list[0].at, now), '오늘 수정');
  assert.equal(editedLabel(list[2].at, now), '어제 수정');
  assert.equal(editedLabel(list[4].at, now), '11월 2일 수정');
  assert.equal(editedLabel(new Date(2025, 0, 5).toISOString(), now), '2025. 1. 5. 수정');
  assert.equal(editedLabel('엉터리', now), '');
});

test('찾기는 제목·단계·판 이름에서', () => {
  const [, a, c] = sessionRows(list, meta);
  assert.equal(matchSession(a, '포물선'), true);
  assert.equal(matchSession(c, '검토'), true);
  assert.equal(matchSession(a, 'V0.2'), true);
  assert.equal(matchSession(a, '화학'), false);
  assert.equal(matchSession(a, '  '), true);
});

test('세션 줄: 제목 · 이어하기 · 수정일 · 문항 수 · 상태(시안 그대로), 제목은 이스케이프', () => {
  const rows = sessionRows([{ ...list[0], title: '<b>위험</b>' }, list[2]], {});
  const html = sessionsHtml(rows, { now });
  assert.match(html, /<h1>출제 세션<\/h1><p>2개<\/p>/);
  assert.match(html, /&lt;b&gt;위험&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>위험<\/b>/);
  assert.match(html, /<span>오늘 수정<\/span><span>문항 1개<\/span><span>설계 중<\/span>/);
  assert.equal((html.match(/data-sv-resume=/g) || []).length, 2);
  assert.match(sessionsHtml(rows, { query: '생명', now }), /2개 · 찾은 것 1/);
  assert.match(sessionsHtml(rows, { query: '없는 것', now }), /찾는 세션이 없습니다/);
  assert.match(sessionsHtml([], { now }), /아직 출제 대화가 없습니다/);
});

test('위 줄: 출제 세션 · 모든 문항 · 시험지 · 가져오기, 지금 화면만 눌림', () => {
  const html = tabsHtml('library');
  assert.deepEqual([...html.matchAll(/data-sv-tab="(\w+)" aria-pressed="(\w+)">([^<]+)</g)].map(m => [m[1], m[2], m[3]]),
    [['sessions', 'false', '출제 세션'], ['library', 'true', '모든 문항'], ['exams', 'false', '시험지']]);
  assert.match(html, /data-sv-import[^>]*>가져오기/);
  assert.match(html, /data-sv-imp="file"/);
  assert.match(html, /data-sv-imp="template"[^>]*>엑셀 양식 받기/);
});

test('이어하기: 본창 함수가 있을 때만 연다', () => {
  const calls = [];
  const parent = { fiveEHarnessOpenSession: id => { calls.push(id); return true; } };
  assert.equal(openHarnessSession('a', { parent }), true);
  assert.deepEqual(calls, ['a']);
  const alone = {}; alone.parent = alone;
  assert.equal(openHarnessSession('a', alone), false);
  assert.equal(openHarnessSession('a', { parent: {} }), false);
});
