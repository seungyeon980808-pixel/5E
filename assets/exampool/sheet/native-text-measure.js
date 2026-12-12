import {restoreDocumentSnapshot} from '../../../js/rhwp-document.js?v=1.7.0-four-session-integration';
import {normalizeEquationScript,TEXT_WIDTH} from './typeset-model.js?v=1014-compact-panel';
// Measure with the same native font engine that paints and exports the paper.
// font·factor: 학교 양식 틀(10-29)이면 양식 글꼴과 그 장평·자간으로 잰다. 주지 않으면 수능 틀(함초롬바탕) 그대로.
export function createNativeTextMeasurer(Document,{font='함초롬바탕',factor=TEXT_WIDTH}={}){
  const cache=new Map(),escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function blank(){
    const d=Document.createEmpty();
    try{
      d.createBlankDocument();const page=JSON.parse(d.getPageDef(0));
      Object.assign(page,{width:2000000,marginLeft:0,marginRight:0});d.setPageDef(0,JSON.stringify(page));
      return d;
    }catch(error){d.free();throw error;}
  }
  // 문항마다 빈 용지 한 장을 따로 둔다. 글을 붙이기 전 상태로 되돌려 앞 낱말의 글꼴과 줄이 섞이지 않게 한다.
  // 배율을 곱하기 전 폭만 공유하며 캐시에 있는 낱말에는 문서를 만들지 않는다.
  function raw(text,fontSize,batch){
    const key=JSON.stringify([text,fontSize]);if(cache.has(key))return cache.get(key);
    const d=batch?batch():blank();
    try{
      d.pasteHtml(0,0,0,`<p><span style="font-family:${font};font-size:${fontSize}pt">${escape(text||' ')}</span></p>`);
      const runs=JSON.parse(d.getPageTextLayout(0)).runs;
      const width=text?runs.reduce((sum,run)=>sum+run.w,0):0;
      // 폭 없는 글자와 공백은 0도 정상이다. 보이는 글자를 못 잰 경우는 다음에 다시 잰다.
      const visible=/[^\s\u2060\u200b-\u200d\ufeff\u0332]/.test(String(text||''));
      if(Number.isFinite(width)&&(width>0||(!visible&&width===0))){
        if(cache.size>20000)cache.clear();
        cache.set(key,width);
      }
      return width;
    }finally{if(!batch)d.free();}
  }
  const measure=(text,fontSize=11)=>raw(text,fontSize)*measure.factor;
  // 한글 수식 개체의 실제 폭·높이(px). 표 칸 안 줄 나눔과 칸 높이를 수식 크기로 잰다(수식 자리표시 글자로 재면 수식마다 줄이 바뀐다).
  measure.equation=(script,fontSize=11)=>{
    const key=JSON.stringify(['eq',script,fontSize]);if(cache.has(key))return cache.get(key);
    const d=Document.createEmpty();
    try{
      d.createBlankDocument();const result=JSON.parse(d.insertEquation(0,0,0,normalizeEquationScript(script),Math.round(fontSize*100),0));
      const control=result.ok?(JSON.parse(d.getPageControlLayout(0)).controls||[]).find(c=>c.type==='equation'):null;
      const size=control?{w:control.w,h:control.h}:null;if(cache.size>20000)cache.clear();cache.set(key,size);return size;
    }finally{d.free();}
  };
  measure.factor=factor;
  // 조판 한 번에 쓸 재기 함수: 폭 기억은 함께 쓰고 배율(factor)만 따로 가진다.
  // 조판(buildQuestionHtml)이 시작할 때 배율을 적어 넣는데, 함께 쓰는 함수에 적으면 틀이 다른 조판이 겹쳐 돌 때 서로의 배율로 쟀다(12-01 점검 3).
  measure.scoped=(own=factor)=>{
    const m=(text,fontSize=11)=>raw(text,fontSize)*m.factor;
    m.equation=measure.equation;m.factor=own;m.withBatch=measure.withBatch;
    return m;
  };
  measure.withBatch=async function(work){
    let doc,snapshot;
    const acquire=()=>{
      if(doc){
        if(snapshot!=null){
          try{
            restoreDocumentSnapshot(doc,snapshot);
            return doc;
          }catch{/* 복원이 안 되면 아래에서 새 빈 용지로 다시 잰다. */}
        }
        doc.free();doc=null;
      }
      doc=blank();
      snapshot=doc.saveSnapshot?.();
      return doc;
    };
    const local=(text,fontSize=11)=>raw(text,fontSize,acquire)*local.factor;
    local.factor=this.factor;local.equation=this.equation;
    try{return await work(local);}
    finally{doc?.free();}
  };
  return measure;
}
