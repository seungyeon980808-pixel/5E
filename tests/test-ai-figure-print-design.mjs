import test from 'node:test';
import assert from 'node:assert/strict';
import { moleculeRules, buildFigurePrompt, printRules, expandPromptWithSearch } from '../js/ai-figure/prompt.js';
import { printCandidates } from '../js/ai-figure/retrieve.js';
import { runFigureEngine } from '../js/ai-engines.js';

test('인쇄 높이와 단위, 임의의 물체 길이는 인쇄 폭으로 쓰지 않는다', () => {
  assert.match(printRules('길이 10 cm인 막대'), /3.20%.*2.86%.*2.70%/);
  assert.match(printRules('출력 폭 6.4 cm'), /4.00%/);
  assert.match(printRules('인쇄 폭 100mm'), /2.56%/);
});

test('설계에 방향·검증 조건을 넣고 출력의 과목별 상충 규칙을 뺀다', () => {
  const fix = { printDesign:true, noInventNames:2, sources:['학평'] };
  const s = expandPromptWithSearch({ request:'경사면 분력', fix });
  assert.match(s,/법선 성분은 오른쪽 아래/);
  assert.match(s,/정확해야 할 수치·구조/);
  assert.match(s,/keywords/);
  const text = buildFigurePrompt({ request:'공 막대 모형', subject:'화학', fix, refs:['a'] });
  assert.match(text,/1번 학평/);
  assert.doesNotMatch(text,/모두 실제 평가원|그림 크기에 비해 작게|원을 맞붙인/);
});

test('구조식·중복 문항 제외, 표현이 맞는 평가원 그림 우선, 맞는 자료가 없으면 빈 목록', () => {
  const tag = { tags:['분자 모형'], desc:'구 모형', type:'분자', src:'kice' };
  const tags = [{...tag,id:'h-1',src:'hak'}, {...tag,id:'k-1'}, {...tag,id:'k-2'}, {...tag,id:'s-1',desc:'구조식'}];
  const c = {types:['분자']};
  assert.deepEqual(printCandidates(tags,c,'공 막대').map(x=>x.t.id),['k-1']);
  assert.deepEqual(printCandidates(tags,c,'시냅스'),[]);
});

test('편집·없음·교사 첨부에는 인쇄용 일반 생성 규칙을 적용하지 않는다', async () => {
  for(const opts of [{labelMode:'editable'}, {labelMode:'none'}, {userImages:['data:image/png;base64,QQ==']}]) {
    let args;
    const engine = { makeFigureSet: async o => {args=o;return {scenes:[],errors:[]};} };
    await runFigureEngine({engine, ai:{}, request:'구조', ...opts});
    assert.equal(args.fix.printDesign,undefined);
  }
});

test('물 공 막대의 반각을 중심 간 거리로 변환하고 다른 그림에 혼입하지 않는다', () => {
  const rule = moleculeRules('물의 공 막대 모형 결합각 104.5°');
  assert.match(rule, /158[.]1.*61[.]2/);
  assert.match(rule, /그라데이션 금지/);
  assert.equal(moleculeRules('경사면 30°'), '');
  assert.doesNotMatch(moleculeRules('화합물의 공 막대 모형 결합각 120°'), /H–O–H/);
  assert.doesNotMatch(moleculeRules('물 분자 공 막대 각도 104.5°와 120°'), /H–O–H/);
});

test('판형별 글자 높이와 전체 폭 우선순위', () => {
  assert.match(printRules('세로형 실험 장치'), /45 mm.*세로형[\s\S]*5\.69%/);
  assert.match(printRules('정사각형 구도'), /60 mm.*정방형[\s\S]*4\.27%/);
  assert.match(printRules('가로로 두 칸 비교 그림에 정사각형 용기와 분별 깔때기'), /80 mm.*복합형[\s\S]*3\.20%/);
  assert.match(printRules('세로형 출력 폭 5cm'), /50 mm[\s\S]*5\.12%/);
  assert.match(printRules('가로형 분별 깔때기'), /80 mm/);
  assert.match(printRules('세로로 배열된 세포와 정사각형 물체'), /80 mm/);
});

test('일반 선화의 설계와 제작 지시가 일치하고 필요한 무늬를 남긴다', () => {
  const fix = { printDesign:true, printRequest:'세로형 화학 장치' };
  assert.match(expandPromptWithSearch({ request:fix.printRequest, fix }), /세로형은 긴 축/);
  const text = buildFigurePrompt({ request:'화학 장치', fix });
  assert.match(text, /45 mm.*세로형/);
  assert.match(text, /명시한 무늬·반점/);
  assert.doesNotMatch(buildFigurePrompt({request:'화학 장치'}), /예상 배치 폭/);
});
