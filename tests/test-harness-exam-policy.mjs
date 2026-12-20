import test from 'node:test';
import assert from 'node:assert/strict';
import {planFigures,pairedFigures,incomplete,illustration} from '../assets/harness/model/exam-policy.js';
import {examModels} from '../assets/harness/model/exam-models.js';
import {familyFallback} from '../js/ai-model-fallback.js';
import native from '../desktop/model-fallback.cjs';

test('catalog order, older aliases and model family fallback cannot downgrade exam calls',()=>{
  const old=['gpt-6.1-sol','gpt-6-astra','gpt-6-luna','anthropic/claude-opus-4-6'];
  assert.deepEqual(examModels(old),[]);
  assert.deepEqual(examModels([...old,'gpt-6.3-astra','gpt-6.2-sol','gpt-6.2-astra','gpt-6.10-astra','anthropic/claude-sonnet-5-5']),
    ['gpt-6.2-sol','gpt-6.10-astra','anthropic/claude-sonnet-5-5']);
  for(const fallback of [familyFallback,native.familyFallback])
    for(const model of ['gpt-6.2-sol','gpt-6.3-astra'])assert.equal(fallback(model,old),null);
});
test('new plans meet the quotas and a second pass preserves them',()=>{
  for(let n=1;n<=120;n++){
    const plan=Array.from({length:n},(_,i)=>({no:i+1,form:'single',figure:i===1?'code':'none',twist:'그래프 없이',structure:i===0?'small':'big'}));
    const w={meta:{},questions:[],plan};
    planFigures(w,plan);
    assert.equal(plan.filter(r=>r.figure==='new').length,n);
    assert.equal(plan.filter(r=>r.form==='combo').length,Math.ceil(7*n/10));
    assert.equal(plan.filter(pairedFigures).length,n===1?0:Math.ceil(n/5));
    const before=structuredClone(w);planFigures(w,plan);assert.deepEqual(w,before);
  }
  assert.match(illustration(true),/세로형/);assert.match(illustration(false),/가로형/);
});
test('an empty illustration, graph alone or invalid bogi blocks finalization after reload',()=>{
  const img=name=>({kind:'figure',figure:{name,data:'data:image/png;base64,AA=='}});
  const q={number:'1',type:'합답형',blocks:[img('그림.png'),{kind:'bogi',lines:[...'ㄱㄴㄷ'].map(label=>({label,text:label}))}],choices:['ㄱ','ㄴ','ㄱ, ㄷ','ㄴ, ㄷ','ㄱ, ㄴ, ㄷ'].map(text=>({text}))};
  const w=JSON.parse(JSON.stringify({meta:{visualPolicy:true},questions:[q],plan:[]}));
  assert.equal(incomplete(w),'');
  const b=w.questions[0].blocks;
  b[0]=img('그래프.png');assert.match(incomplete(w),/1번/);
  b[0]=img('그림.png');b[0].figure.data='';assert.match(incomplete(w),/1번/);
  b[0]=img('그림.png');b[1].lines.pop();assert.match(incomplete(w),/합답형/);
  w.meta={};assert.equal(incomplete(w),'');
});
