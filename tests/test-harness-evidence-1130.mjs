// 11-30 밤 고도화 검사: 과목 줄임말 · 없는 코드 · 문장 꼴 정규화 · 칩 · 평가 누출 막기 · 출제 틀 묶음 · 안 쓴 조합 · 임베딩 순위
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const E=await import('../assets/harness/evidence.js');
E.setLoader(async p=>JSON.parse(fs.readFileSync(new URL('../assets/harness/data/'+p,import.meta.url),'utf8')));
test('과목 줄임말(p1·물1·화2·생Ⅰ·지1)',()=>{for(const [s,c] of [['p1','p1'],['물1','p1'],['화2','c2'],['생Ⅰ','b1'],['지1','e1'],['물리학 II','p2']])assert.deepEqual(E.subjectCodes(s),[c]);});
test('없는 성취기준 코드는 빈 결과(엉뚱한 성취기준을 주지 않음)',async()=>{assert.equal((await E.find2015({code:'12물리Ⅰ09-99'})).length,0);});
test('〈보기〉·[3점]·물음표 없음·ㄱ. 머리도 같은 꼴로 센다',async()=>{const a=await E.checkPhrase('이에 대한 설명으로 옳은 것만을 <보기>에서 있는 대로 고른 것은?','발문');
  for(const t of ['이에 대한 설명으로 옳은 것만을 〈보기〉에서 있는 대로 고른 것은?','이에 대한 설명으로 옳은 것만을 <보기>에서 있는 대로 고른 것은? [3점]','이에 대한 설명으로 옳은 것만을 〈보기〉에서 있는 대로 고른 것은'])assert.equal((await E.checkPhrase(t,'발문')).kiceCount,a.kiceCount);
  assert.ok(a.kiceCount>1000);});
test('붙여 쓴 낱말도 찾는다(광전효과)',async()=>{const r=await E.findKice({query:'광전효과',subject:'물리학Ⅰ'});assert.ok(r.total>5);});
test('경향 횟수가 낱말 하나만 걸린 문항으로 부풀지 않는다',async()=>{const a=(await E.findKice({query:'충격량',subject:'물리학Ⅰ'})).total,b=(await E.findKice({query:'충격량 충돌 시간',subject:'물리학Ⅰ'})).total;assert.ok(b<=a*2,`${a} ${b}`);});
test('근거 칩: 코드 꼴만 칩, 여러 개·겹친 대괄호도',()=>{const h=E.citeHtml('[근거:교과서 32쪽] [근거:[12물리Ⅰ01-03], 12물리Ⅰ01-04] [기출:p1_2025_11_05, p1_2024_11_03]');
  assert.ok(h.includes('[근거:교과서 32쪽]'));assert.equal((h.match(/data-std=/g)||[]).length,2);assert.equal((h.match(/data-kice=/g)||[]).length,2);});
test('평가 때만: 검토 문항 자신을 근거에서 뺀다',async()=>{const q={query:'광전 효과',subject:'물리학Ⅰ',limit:10};const r=await E.findKice(q);const id=r.results[0].ref;
  globalThis.__5eEvalExclude=new Set([id]);try{assert.ok(!(await E.findKice(q)).results.some(x=>x.ref===id));}finally{globalThis.__5eEvalExclude=undefined;}});
test('출제 틀 묶음·안 쓴 조합',async()=>{const r=await E.findKice({query:'운동량 보존 충돌',subject:'물리학Ⅰ'});assert.ok(Object.keys(r.summary.frames).length>0);
  const s=await E.standardStats('[12물리Ⅰ01-03]');assert.ok(s.combosUntried.length===5&&s.combosUsed.length>0);});
test('임베딩 순위 다듬기가 결과를 잃지 않는다',async()=>{const r=await E.findKice({query:'v-t 그래프 충돌 속도',subject:'물리학Ⅰ',limit:10});assert.equal(r.results.length,10);assert.equal(new Set(r.results.map(x=>x.ref)).size,10);});
