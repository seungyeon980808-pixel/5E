// 원문은 이 탭에만 보관한다. 선택 영역은 화면 배율에 무관한 비율로 기록한다.
export function pdfPanel(root,{refresh,toast,propose}){
  root.innerHTML=`<div class="wt-bar">
    <button data-wt-open>PDF 열기</button><input type="file" accept="application/pdf,.pdf" hidden>
    <span class="wt-grow"></span><button data-prev aria-label="이전 쪽">‹</button><output>–</output><button data-next aria-label="다음 쪽">›</button>
    <span class="wt-grow"></span><button data-fit>폭 맞춤</button><button data-select aria-pressed="true">영역 선택</button>
  </div><div class="wt-body"><p class="wt-empty">참고할 PDF를 열어 주세요.</p>
    <div class="wt-page" hidden><canvas></canvas><div class="wt-rect" hidden></div></div>
  </div><div class="wt-bar"><span class="wt-grow"></span><button data-clear>선택 해제</button><button data-place class="wt-primary">문항에 넣기</button></div>`;
  const $=s=>root.querySelector(s), body=$('.wt-body'), wrap=$('.wt-page'), box=$('.wt-rect');
  let job,doc,name='',page=0,rect,drag,fit=true,select=true,epoch=0,loading=false,task;
  const title=()=>name?`${name} · ${page}쪽${rect?' · 선택 영역':''}`:'PDF';
  function controls(){
    $('[data-prev]').disabled=loading||page<=1;
    $('[data-next]').disabled=loading||!doc||page>=doc.numPages;
    $('output').textContent=loading?'읽는 중…':page?`${page} / ${doc.numPages}`:'–';
    $('[data-clear]').disabled=$('[data-place]').disabled=!rect||loading||!!drag;
    $('[data-fit]').textContent=fit?'폭 맞춤':'한 쪽';
    wrap.classList.toggle('fit',fit);
    $('.wt-bar:last-child span').textContent=rect?'선택한 부분만 대화에 참조합니다.':page?'드래그해서 그림을 선택하세요.':'';
    refresh();
  }
  function region(r){
    rect=r;box.hidden=!r;
    if(r)Object.assign(box.style,{left:r.x*100+'%',top:r.y*100+'%',width:r.w*100+'%',height:r.h*100+'%'});
  }
  function point(e){
    const b=$('canvas').getBoundingClientRect(),clamp=x=>Math.min(1,Math.max(0,x));
    return {x:clamp((e.clientX-b.left)/b.width),y:clamp((e.clientY-b.top)/b.height)};
  }
  wrap.onpointerdown=e=>{
    if(!select||loading||!e.isPrimary||e.button!==0)return;
    wrap.setPointerCapture(e.pointerId);drag=point(e);region(null);controls();
  };
  wrap.onpointermove=e=>{
    if(!drag||!wrap.hasPointerCapture(e.pointerId))return;
    const {x,y}=point(e);
    region({x:Math.min(x,drag.x),y:Math.min(y,drag.y),w:Math.abs(x-drag.x),h:Math.abs(y-drag.y)});
  };
  wrap.onpointerup=wrap.onpointercancel=e=>{
    if(!drag)return;
    wrap.onpointermove(e);drag=null;
    if(e.type==='pointercancel'||!rect||rect.w<.01||rect.h<.01)region(null);
    controls();
  };
  async function show(n,file){
    if(!file&&(!doc||n<1||n>doc.numPages))throw Error('해당 쪽이 없습니다.');
    const id=++epoch;task?.cancel();loading=true;controls();
    let next;
    try{
      if(file){
        const pdf=await import('../../vendor/pdfjs/pdf.mjs');
        const url=s=>new URL('../../vendor/pdfjs/'+s,import.meta.url).href;
        pdf.GlobalWorkerOptions.workerSrc=url('pdf.worker.mjs');
        next=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
          cMapUrl:url('cmaps/'),cMapPacked:true,standardFontDataUrl:url('standard_fonts/'),wasmUrl:url('wasm/')});
      }
      const source=next?await next.promise:doc,p=await source.getPage(n);
      if(id!==epoch)return;
      const b=p.getViewport({scale:1}),viewport=p.getViewport({scale:Math.min(3,2304/Math.max(b.width,b.height))});
      const c=document.createElement('canvas');c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);
      task=p.render({canvasContext:c.getContext('2d'),viewport});await task.promise;
      if(id!==epoch)return;
      if(next){void job?.destroy();job=next;next=null;doc=source;name=file.name;}
      $('canvas').replaceWith(c);$('.wt-empty').hidden=true;wrap.hidden=false;
      page=n;drag=null;region(null);body.scrollTop=0;
    }catch(e){if(id===epoch)throw Error('PDF를 열 수 없습니다. '+e.message);}
    finally{void next?.destroy();if(id===epoch){loading=false;task=null;controls();}}
  }
  function snapshot(selectionOnly=false){
    if(loading||!page||drag)throw Error('PDF를 연 뒤 다시 시도하세요.');
    if(selectionOnly&&!rect)throw Error('먼저 사용할 영역을 드래그하세요.');
    const c=$('canvas'),r=rect||{x:0,y:0,w:1,h:1},out=document.createElement('canvas');
    out.width=Math.round(c.width*r.w);out.height=Math.round(c.height*r.h);
    out.getContext('2d').drawImage(c,r.x*c.width,r.y*c.height,c.width*r.w,c.height*r.h,0,0,out.width,out.height);
    return {name:title(),data:out.toDataURL()};
  }
  const run=p=>p.catch(e=>toast(e.message));
  $('[data-wt-open]').onclick=()=>$('input').click();
  $('input').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)run(show(1,f));};
  for(const [k,d] of [['prev',-1],['next',1]])$('[data-'+k+']').onclick=()=>run(show(page+d));
  $('[data-fit]').onclick=()=>{fit=!fit;controls();};
  $('[data-select]').onclick=e=>{select=!select;e.target.setAttribute('aria-pressed',select);wrap.classList.toggle('pan',!select);};
  $('[data-clear]').onclick=()=>{region(null);controls();};
  $('[data-place]').onclick=()=>propose(snapshot(true));
  return {title,get label(){return name||'PDF';},get count(){return doc?.numPages;},get page(){return page;},get ready(){return !!page&&!loading&&!drag;},
    get selected(){return !!rect;},show,snapshot,controls,scroll(d){fit=false;controls();body.scrollBy(0,d*body.clientHeight*.75);},
    destroy(){epoch++;task?.cancel();void job?.destroy();}};
}
