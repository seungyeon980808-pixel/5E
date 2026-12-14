import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {mdLines,renderMarkdownHtml,renderInlineMathHtml} from '../assets/harness/markdown.js';
import {citeHtml} from '../assets/harness/evidence.js';
import {cardPaperHtml} from '../assets/harness/workspace-card.js';

const mockMath=(t,d)=>`<span class="katex${d?' display':''}">${t}</span>`;

test('구분선(---, ***, ___, 공백 포함)을 hr 블록으로 렌더링한다', () => {
  for(const rule of ['---','----','- - -','***','* * *','___','_ _ _','  ---  ']){
    assert.deepEqual(mdLines(rule),[{kind:'hr',html:''}],rule);
    assert.equal(renderMarkdownHtml(rule,{math:mockMath}),'<hr class="md-hr">',rule);
  }
  assert.deepEqual(mdLines('--'),[{kind:'p',html:'--'}]);
  assert.deepEqual(mdLines('--- 설명'),[{kind:'p',html:'--- 설명'}]);
  assert.equal(mdLines('* 별표 목록')[0].kind,'li');
  assert.deepEqual(mdLines('---',{md:false}),[{kind:'p',html:'---'}]);
});

test('GFM 표를 thead/tbody/정렬과 함께 렌더링하고 수식·굵게·이스케이프 파이프를 처리한다', () => {
  const md=[
    '| 문항 | 수식 | 배점 |',
    '| :--- | :---: | ---: |',
    '| **1번** | $\\frac{1}{2}mv^2$ | 3점 |',
    '| 2번 | $|a - b|$ 와 A\\|B | 2점 |',
  ].join('\n');
  const lines=mdLines(md,{math:mockMath});
  assert.equal(lines.length,1);
  assert.equal(lines[0].kind,'table');
  const html=lines[0].html;
  assert.match(html,/^<table class="md-table"><thead><tr>/);
  assert.ok(html.includes('<th style="text-align:left">문항</th>'));
  assert.ok(html.includes('<th style="text-align:center">수식</th>'));
  assert.ok(html.includes('<th style="text-align:right">배점</th>'));
  assert.ok(html.includes('<b>1번</b>'));
  assert.ok(html.includes('<span class="katex">\\frac{1}{2}mv^2</span>'));
  assert.ok(html.includes('<span class="katex">|a - b|</span> 와 A|B'));
  const wrapped=renderMarkdownHtml(md,{math:mockMath});
  assert.match(wrapped,/^<div class="md-table-wrap"><table class="md-table">.*<\/table><\/div>$/);
});

test('바깥 파이프 없는 표·1열 표·열 수 보정·빈 줄 종료·비표 파이프 문단을 구분한다', () => {
  const noOuter='항목 | 값\n---|---\n속력 | $sqrt{2}v$';
  const r1=mdLines(noOuter,{math:mockMath});
  assert.equal(r1.length,1);
  assert.equal(r1[0].kind,'table');
  assert.ok(r1[0].html.includes('<span class="katex">\\sqrt{2}v</span>'));

  const singleCol='| 항목 |\n| --- |\n| 하나 |';
  const r2=mdLines(singleCol,{math:mockMath});
  assert.equal(r2.length,1);
  assert.equal(r2[0].kind,'table');

  const padAndStop='| A | B |\n|---|---|\n| 1 |\n| 2 | 3 | 4 |\n\n일반 | 문단';
  const r3=mdLines(padAndStop,{math:mockMath});
  assert.equal(r3.length,2);
  assert.equal(r3[0].kind,'table');
  assert.ok(r3[0].html.includes('<tr><td>1</td><td></td></tr>'));
  assert.ok(r3[0].html.includes('<tr><td>2</td><td>3</td></tr>'));
  assert.ok(!r3[0].html.includes('<td>4</td>'));
  assert.deepEqual(r3[1],{kind:'p',html:'일반 | 문단'});

  const notTable='A | B\nC | D';
  assert.deepEqual(mdLines(notTable,{math:mockMath}),[
    {kind:'p',html:'A | B'},
    {kind:'p',html:'C | D'},
  ]);

  const plain=mdLines(noOuter,{math:mockMath,md:false});
  assert.equal(plain.every(l=>l.kind==='p'),true);
});

test('표·문단·수식에서 XSS 이스케이프와 인용 칩 변환 안전성을 보존한다', () => {
  const xssMd=[
    '| <img src=x onerror=alert(1)> | 근거 |',
    '|---|---|',
    '| <script>evil()</script> | [근거:12물리Ⅰ01-01] |',
    '',
    '---',
    '',
    '속력 $x<y$ 는 [12물리Ⅰ01-03] 참고.',
  ].join('\n');
  const html=renderMarkdownHtml(xssMd,{
    math:mockMath,
    transform:citeHtml,
  });
  assert.ok(!/<img|<script/i.test(html));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('&lt;script&gt;evil()&lt;/script&gt;'));
  assert.ok(html.includes('<hr class="md-hr">'));
  assert.ok(html.includes('data-std="12물리Ⅰ01-01"'));
  assert.ok(html.includes('data-std="12물리Ⅰ01-03"'));
  assert.ok(html.includes('<span class="katex">x<y</span>'));

  const brokenMath=renderInlineMathHtml('$<img src=x>$ <b>안전</b>',{math:()=>{throw new Error('fail');}});
  assert.ok(!/<img|<b>/.test(brokenMath));
  assert.ok(brokenMath.includes('&lt;img src=x&gt;'));
});

test('문항 카드(workspace-card) 해설과 서술형 모범 답안에서 LaTeX 원문이 노출되지 않는다', () => {
  const q={
    number:'1',
    type:'객관식',
    answer:2,
    explanation:'운동 에너지는 $E_k = \\frac{1}{2}mv^2$이고,\n$$\nv = sqrt{2gh}\n$$\n---\n| 구간 | 속력 |\n|---|---|\n| A | \\(v_0\\) |',
  };
  const html=cardPaperHtml(q,{paperHtml:()=>'<p>본문</p>',math:mockMath});
  assert.ok(html.includes('<b>정답　3</b>'));
  assert.ok(html.includes('<span class="katex">E_k = \\frac{1}{2}mv^2</span>'));
  assert.ok(html.includes('<span class="katex display">v = \\sqrt{2gh}</span>'));
  assert.ok(html.includes('<span class="katex">v_0</span>'));
  assert.ok(html.includes('<hr class="md-hr">'));
  assert.ok(html.includes('<table class="md-table">'));
  assert.ok(!html.includes('$E_k'));
  assert.ok(!html.includes('\\(v_0\\)'));

  const essay={
    number:'2',
    type:'서술형',
    modelAnswer:'$F = ma$ <script>x</script>',
    explanation:'<img src=x onerror=1> 힘은 $F=ma$',
  };
  const essayHtml=cardPaperHtml(essay,{paperHtml:()=>'<p>서술</p>',math:mockMath});
  assert.ok(essayHtml.includes('<b>정답　<span class="katex">F = ma</span> &lt;script&gt;x&lt;/script&gt;</b>'));
  assert.ok(!/<script|<img/.test(essayHtml));
  assert.ok(essayHtml.includes('<span class="katex">F=ma</span>'));

  assert.equal(cardPaperHtml(null,{paperHtml:()=>''}),'빈 문항을 만들거나 .5e 파일을 열어 주세요.');
});

test('app.js mdHtml 정의가 hr과 table 블록을 p로 감싸지 않고 렌더링한다', () => {
  const appSrc=readFileSync(new URL('../assets/harness/app.js',import.meta.url),'utf8');
  const line=appSrc.split(/\r?\n/).find(l=>l.startsWith('const mdHtml='));
  assert.ok(line,'mdHtml 정의가 있어야 함');
  assert.ok(line.includes("l.kind==='hr'?'<hr class=\"md-hr\">'"),'hr을 <hr>로 출력');
  assert.ok(line.includes("l.kind==='table'?`<div class=\"md-table-wrap\">${answerCites(l.html)}</div>`"),'table을 wrapper로 출력');
});

test('실제 vendor KaTeX로 해설 LaTeX를 렌더링해도 원문이 노출되지 않는다', () => {
  const require=createRequire(import.meta.url);
  const katex=require('../vendor/katex/katex.min.js');
  const realMath=(t,d)=>katex.renderToString(t,{throwOnError:false,displayMode:!!d,output:'html'});
  const q={
    number:'3',
    type:'객관식',
    answer:0,
    explanation:'에너지는 $E = \\frac{1}{2}mv^2$이다.\n\n---\n\n| 항 | 식 |\n|---|---|\n| 속력 | $sqrt{2gh}$ |',
  };
  const html=cardPaperHtml(q,{paperHtml:()=>'<p>문항</p>',math:realMath});
  assert.ok(html.includes('class="katex"'));
  assert.ok(!html.includes('\\frac{1}{2}'));
  assert.ok(!html.includes('$sqrt{2gh}$'));
  assert.ok(html.includes('<hr class="md-hr">'));
  assert.ok(html.includes('<table class="md-table">'));
});
