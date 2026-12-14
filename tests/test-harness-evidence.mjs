// 11-29 하네스 근거 자료(evidence.js): 평가원 문장 세기·기출 카드 찾기·2015 교육과정·칩 그리기. AI 없음.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const E=await import('../assets/harness/evidence.js');
E.setLoader(async p=>JSON.parse(fs.readFileSync(new URL('../assets/harness/data/'+p,import.meta.url),'utf8')));
test('학평에만 쓰는 발문은 평가원 0회·학평 횟수로 알려 준다',async()=>{const r=await E.checkPhrase('이에 대한 옳은 설명만을 <보기>에서 있는 대로 고른 것은?','발문');
  assert.equal(r.kiceCount,0);assert.ok(r.hakCount>1000);assert.match(r.verdict,/학평에서만/);assert.ok(r.closestKice[0].text.includes('설명으로 옳은 것만을'));});
test('기호·수가 달라도 같은 꼴로 센다',()=>{assert.equal(E.tpl('$A$의 질량은 $2$ kg이다.'),E.tpl('B의 질량은 3 kg이다.'));});
test('기출 카드: 과목·낱말·수법으로 찾고 ref는 실제 문항',async()=>{const r=await E.findKice({query:'충격량',subject:'물리학Ⅰ',limit:3});assert.ok(r.results.length>0);for(const x of r.results)assert.match(x.ref,/^p1_20(1[89]|2\d)_\d{2}_\d{2}$/);
  const t=await E.findKice({subject:'생명과학Ⅰ',technique:'대상 바꾸기',limit:2});assert.ok(t.results.every(x=>x.statements.every(s=>s.truth===false&&/대상 바꾸기/.test(s.technique))));});
test('과목 이름 알아듣기',()=>{assert.deepEqual(E.subjectCodes('물리학Ⅰ'),['p1']);assert.deepEqual(E.subjectCodes('물리2'),['p2']);assert.deepEqual(E.subjectCodes('물리').sort(),['p1','p2']);assert.deepEqual(E.subjectCodes('국어'),[]);});
test('2015 교육과정: 코드로 원문·해설',async()=>{const [x]=await E.find2015({code:'12물리Ⅰ01-02'});assert.equal(x.edition,'2015 개정');assert.match(x.text,/뉴턴 운동 법칙/);assert.equal(x.unit,'역학과 에너지');});
test('2022 해설·범위: 해설에 있는 문장은 범위에 다시 넣지 않는다',async()=>{const n=await E.notes2022('[9과09-01]');assert.match(n.commentary[0],/지진파의 특성은 다루지 않는다/);assert.ok(!(n.limits||[]).some(l=>n.commentary.some(c=>c.includes(l))));});
test('성취기준 출제 통계',async()=>{const s=await E.standardStats('[12물리Ⅰ01-03]');assert.ok(s.items>=5);assert.ok(Object.keys(s.byYear).length>=3);});
test('칩: [근거:]·[기출:]만 바꾸고 이상한 id는 그대로',()=>{const h=E.citeHtml('a [근거:12물리Ⅰ01-03] b [기출:p1_2025_11_05] c [기출:<x>]');assert.match(h,/data-std="12물리Ⅰ01-03"/);assert.match(h,/2025학년도 수능 물리학Ⅰ 5번/);assert.match(h,/\[기출:<x>\]/);});
test('숫자 붙은 기호(2p)도 기호로 알아본다',()=>{assert.equal(E.tpl('B의 운동량의 크기는 2p이다.'),E.tpl('A의 운동량의 크기는 3q이다.'));assert.match(E.tpl('2p'),/#v/);});
test('여러 문장을 한 번에 센다',async()=>{const r=await E.checkPhrases(['속력은 A가 B보다 크다.','A의 질량은 B의 2배이다.'],'보기');assert.equal(r.results.length,2);assert.ok(r.results[0].kiceCount>0);});
test('경향은 summary 한 번으로: 과목 전체면 안 나온 성취기준도',async()=>{const r=await E.findKice({subject:'물리학Ⅰ'});assert.ok(r.summary.count>500);assert.ok(Object.keys(r.summary.byYear).length>=9);assert.ok(Array.isArray(r.neverAsked));});
test('과목을 주면 그 과목 문장에서 비슷한 예를 찾는다',async()=>{const r=await E.checkPhrases(['(가)에서 B의 운동량의 크기는 2p이다.'],'선지','물리학Ⅰ');assert.ok(r.results[0].closestKice.every(x=>/^p1_/.test(x.ref)));});
test('2015↔2022 대응: 양쪽으로',async()=>{const a=await E.mapEditions('[12물리Ⅰ01-01]');assert.ok(a.to2022.length>0);const b=await E.mapEditions(a.to2022[0].code);assert.ok(b.from2015.some(x=>x.code==='[12물리Ⅰ01-01]'));});
test('2028 예시문항: 통합과학 성취기준으로 찾고 칩으로',async()=>{const r=await E.samples2028('[10통과1-01-02]');assert.ok(r.items.length>0||r.examNos.length>0);const x=await E.sampleById(r.items[0].ref);assert.ok(x.stem.length>20);assert.match(E.citeHtml('[예시:'+x.id+']'),/data-sample=/);});
test('판단 어미는 끝맺음 횟수로 드문 것을 알린다',async()=>{const r=await E.checkPhrases(['온도가 높을수록 반응 속도가 빠르다는 것을 알 수 있다.'],'보기');assert.equal(r.results[0].ending.ending,'알 수 있다');assert.ok(r.results[0].ending.rate<0.5);});

test('기출 칩은 짧은 코드로 표시하고 원래 식별자와 전체 제목을 보존한다',()=>{
  const html=E.citeHtml('[기출:p1_2027_06_01]');
  assert.match(html,/>p1_270601<\/button>/);
  assert.match(html,/data-kice="p1_2027_06_01"/);
  assert.match(html,/aria-label="2027학년도 6월 모평 물리학Ⅰ 1번 원문 문항 보기"/);
  assert.equal(E.citeHtml(html),html);
});

test('수동 설계에서 15개정 물리학2 고난이도 요청의 조건을 그대로 읽는다',async()=>{
  const {readConditions}=await import('../assets/harness/model/manual-steps.js');
  for(const name of ['물리학2','물리2','물리학Ⅱ','물리학 2']){
    for(const level of ['고난이도','고난도']){
      const c=readConditions('15개정 '+name+' 수준의 '+level+' 문항을 출제하려고 해\n나한테 다양한거를 물어서 한번 설계해보자고');
      assert.equal(c.subject,'물리학Ⅱ');
      assert.equal(c.edition,'2015');
      assert.equal(c.difficulty,'심화');
    }
  }
});
