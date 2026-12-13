import test from 'node:test';
import assert from 'node:assert/strict';
import {buildQuestionHtml} from '../assets/exampool/sheet/handoff.js';
import {questionFromShape} from '../assets/exampool/sheet/templates.js';
import {buildTextMap,mapTextEdit,applyTextEdit} from '../assets/exampool/sheet/text-sync.js';

test('가져온 발문 끝 배점은 현재 카드 배점으로 한 번만 조판한다',async()=>{
  for(const [tail,points,expected] of [
    [' [3점]',3,' [3점]'],[' (3점)',3,' [3점]'],
    [' [3점] [3점]',3,' [3점]'],[' [ 3 점 ]  ',4,' [4점]'],
    [' [2.5점]',2.5,' [2.5점]'],[' [3점]',2,''],['',3,' [3점]'],
  ]){
    const q=questionFromShape({form:'single',struct:'none'},'1');
    q.ask='옳은 것은?'+tail;q.points=points;
    const before=structuredClone(q),plan=await buildQuestionHtml(q);
    const ask=plan.textSegments.find(s=>s.owner?.kind==='ask');
    assert.ok(ask.value.endsWith('옳은 것은?'+expected),ask.value);
    assert.deepEqual(q,before,'원본 발문과 문항은 조판 때문에 바뀌지 않는다');
    const doc=plan.textSegments.map(s=>s.value).join('\n');
    const edit=mapTextEdit(buildTextMap(doc,plan.textSegments),doc.replace('옳은 것은?','틀린 것은?'));
    assert.equal(edit.ok,true,edit.reason);
    applyTextEdit(q,edit.changes[0].owner,edit.changes[0].value);
    assert.equal(q.ask,'틀린 것은?','한글에서 고친 발문에 배점 꼬리가 섞이지 않는다');
  }
});

test('발문 중간의 배점 언급은 지우지 않는다',async()=>{
  const q=questionFromShape({form:'single',struct:'none'},'1');
  q.ask='[3점] 문항과 비교하여 옳은 것은?';q.points=3;
  const plan=await buildQuestionHtml(q);
  assert.ok(plan.textSegments.some(s=>s.value.includes('[3점] 문항과 비교하여 옳은 것은? [3점]')));
});
