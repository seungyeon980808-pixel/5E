import test from 'node:test';
import assert from 'node:assert/strict';
import {smallWidth,autoSlot,applySmall,labelPlanForWidth} from '../assets/exampool/sheet/small-figure.js';
import {createPaperView} from '../assets/harness/view/paper.js';
const question=()=>({number:'1',id:'q',ask:'옳은 것은?',choices:[],blocks:[
  {kind:'text',text:'그림과 같이 실험하였다.',id:'intro'},
  {kind:'figure',id:'f',layout:'세로',figure:{data:'old'}}]});
test('캔버스 여백과 실제 그림을 구별하고 5% 단위로 정한다',()=>{
  assert.equal(smallWidth(1024,1536),35);
  assert.equal(smallWidth(1448,1086,1.43),40);
  assert.equal(smallWidth(1086,1448),40);
  assert.equal(smallWidth(1942,809),null);
  assert.equal(smallWidth(900,900,0),null);
});
test('복합 자료, 기출 원본, 직접 지정한 크기, 잠긴 칸에는 적용하지 않는다',()=>{
  for(const patch of [{size:65},{figure:{widthPt:77}},{align:'가운데'},{parent:'g'},{figure:{editable:{}}}]){
    const q=question();Object.assign(q.blocks[1],patch);assert.equal(autoSlot(q,'small'),null);
  }
  const q=question();assert.equal(autoSlot(q,'big'),null);
  q.locks=[{key:'block:f'}];assert.equal(autoSlot(q,'small'),null);
  q.locks=[];q.blocks.push({kind:'figure'});assert.equal(autoSlot(q,'small'),null);
});
test('작게 놓아도 출력 라벨 높이를 유지하며 수동 라벨과 원본은 보존한다',()=>{
  const edit={backgroundSize:{width:1000,height:1500},labelPlan:{labels:[
    {text:'도르래',position:{x:.70,y:.06}},{text:'A',manualStyle:{size:.04}}]}};
  const old=structuredClone(edit);
  for(const mm of [30,35,45]){
    const {labels}=labelPlanForWidth(edit,mm);
    assert.ok(Math.abs(labels[0].manualStyle.size*mm*1.5-3.35)<.001);
    assert.equal(labels[1].manualStyle.size,.04);
  }
  assert.deepEqual(edit,old);
});
test('본문 옆 한 장만 렌더링하며 복원 후 두 번 축소하지 않는다',()=>{
  const q=question(),slot=autoSlot(q,'small');
  assert.ok(applySmall(q,{slot,size:35,image:{data:'new'}}));
  assert.equal(autoSlot(q,'small'),null);
  const view=createPaperView({state:{},E:String});
  const html=view.paperHtml(q);
  assert.equal(html.match(/<img/g).length,1);
  assert.match(html,/--side-width:35%/);
  assert.ok(html.indexOf('<img')<html.indexOf('그림과 같이'));
});
test('두 칸의 가로로 긴 그림은 출력 폭으로 라벨을 키우고 위쪽 여백을 확보한다',()=>{
  const edit={backgroundSize:{width:1500,height:500},labelPlan:{labels:[{mode:'text',text:'A',position:{x:.25,y:.24},measuredSize:.06}]}};
  const l=labelPlanForWidth(edit,40.75).labels[0];
  assert.ok(Math.abs(l.manualStyle.size*40.75/3-3.65)<.01);
  assert.ok(l.position.y<.2);
  assert.equal(edit.labelPlan.labels[0].position.y,.24);
});
