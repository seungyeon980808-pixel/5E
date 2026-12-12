// 글자 폭 재기(native-text-measure.js): 폭 기억은 글꼴마다 함께 쓰고, 배율은 조판마다 따로(12-01 점검 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeTextMeasurer} from '../assets/exampool/sheet/native-text-measure.js';

// 한글 엔진 흉내: 글자 하나에 10px. widths로 다음에 돌려줄 폭을 정해 둘 수 있다(엔진이 잠깐 못 잰 경우).
function fakeEngine(){
  const state={made:0,widths:[]};
  class Document{
    static createEmpty(){state.made++;return new Document();}
    createBlankDocument(){}
    getPageDef(){return '{}';}
    setPageDef(){}
    pasteHtml(a,b,c,html){this.text=html.replace(/<[^>]+>/g,'').replace(/&amp;|&lt;|&gt;|&quot;|&#39;/g,'x');}
    getPageTextLayout(){const w=state.widths.length?state.widths.shift():this.text.length*10;return JSON.stringify({runs:w===null?[]:[{w}]});}
    free(){}
  }
  return {Document,state};
}

test('배율은 감싼 함수마다 따로, 폭 기억은 함께',()=>{
  const {Document,state}=fakeEngine(),base=createNativeTextMeasurer(Document),a=base.scoped(),b=base.scoped(0.5);
  a.factor=0.9;
  assert.equal(a('가나다'),27);
  assert.equal(b('가나다'),15);
  assert.equal(state.made,1,'같은 글은 엔진으로 한 번만 잰다');
  // 한쪽 배율을 바꿔도 다른 쪽·바탕 함수는 그대로다(예전에는 하나를 함께 써서 겹쳐 도는 조판이 서로의 배율로 쟀다).
  b.factor=2;
  assert.equal(a('가나다'),27);
  assert.equal(b('가나다'),60);
  assert.equal(base('가나다'),30*base.factor);
  assert.equal(a.equation,base.equation);
});

test('바탕 함수는 예전처럼 잰 폭 × 배율',()=>{
  const {Document}=fakeEngine(),m=createNativeTextMeasurer(Document,{font:'맑은 고딕',factor:0.8});
  assert.equal(m('가나'),16);
  assert.equal(m(''),0);
  m.factor=1;assert.equal(m('가나'),20);
});

test('보이는 글자를 0·NaN으로 잰 값은 기억하지 않고 다음에 다시 잰다',()=>{
  const {Document,state}=fakeEngine(),m=createNativeTextMeasurer(Document,{factor:1});
  state.widths=[0];assert.equal(m('가나다'),0);
  assert.equal(m('가나다'),30,'다시 재서 제 폭');
  assert.equal(state.made,2);
  assert.equal(m('가나다'),30);assert.equal(state.made,2,'제 폭은 기억');
  state.widths=['x'];assert.ok(!(m('라마')>0),'수가 아닌 폭');
  assert.equal(m('라마'),20);
  state.widths=[null];assert.equal(m('바'),0,'조각이 하나도 없을 때');assert.equal(m('바'),10);
  // 빈 글·폭 없는 글자(낱말 잇기 표시)는 0이 제 값이라 기억한다.
  const before=state.made;state.widths=[0,0];
  assert.equal(m('\u2060'),0);assert.equal(m('\u2060'),0);assert.equal(m(' '),0);assert.equal(m(' '),0);
  assert.equal(state.made,before+2);
  assert.equal(m(''),0);
});

test('겹쳐 조판해도 빈 문서와 배율은 분리하고, 완료·실패 때 모두 해제한다',async()=>{
  const {Document,state}=fakeEngine(),m=createNativeTextMeasurer(Document,{factor:1});
  let freed=0,restored=0;
  Document.prototype.saveSnapshot=()=>0;
  Document.prototype.restoreSnapshot=function(id){
    assert.equal(id,0);
    restored++;
    this.text='';
    return '{"ok":true}';
  };
  Document.prototype.free=()=>freed++;
  await m.withBatch(async first=>{
    first.factor=0.5;
    assert.equal(first('가나'),10);
    await m.withBatch(second=>{
      assert.equal(second('가나'),20);
      assert.equal(second('다라'),20);
    });
    assert.equal(first('마바사'),15);
  });
  assert.deepEqual([state.made,freed,restored],[2,2,1]);
  await assert.rejects(m.withBatch(local=>{local('다른 낱말');throw Error('조판 중단');}),/조판 중단/);
  assert.equal(freed,3);
  await m.withBatch(local=>assert.equal(local('가나'),20));
  assert.equal(state.made,3,'모두 기억한 폭이면 빈 문서가 필요 없다');
});

test('폭을 잰 뒤 빈 용지 복원이 안 되면 새 용지를 쓴다',async()=>{
  const {Document,state}=fakeEngine(),m=createNativeTextMeasurer(Document,{factor:1});
  Document.prototype.saveSnapshot=()=>0;
  Document.prototype.restoreSnapshot=()=>({ok:false});
  await m.withBatch(local=>{
    assert.equal(local('앞'),10);
    assert.equal(local('뒤쪽'),20);
  });
  assert.equal(state.made,2);
});
