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
