import {closed} from './model/examset.js';
import {manualLabelPlan,changeLabelText,moveLabel} from '../../js/ai-label-edit-model.js';
import {visibleImagePng} from '../../js/ai-visible-image-output.js';

async function plot(x,y,values){
  const points=values.trim().split(/\n/).map(row=>row.trim().split(/[,\s]+/).map(Number));
  if(points.length<2||points.length>500||points.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error('한 줄에 x, y 좌표 한 쌍씩 두 줄 이상 입력하세요.');
  const range=i=>{
    const nums=points.map(p=>p[i]),min=Math.min(...nums,0),max=Math.max(0,...nums);
    return [min,max===min?min+1:max];
  };
  const [xMin,xMax]=range(0),[yMin,yMax]=range(1);
  const ticks=i=>{
    const values=[...new Set([0,...points.map(p=>p[i])])].sort((a,b)=>a-b);
    return (values.length<=6?values:[values[0],values.at(-1)]).map(value=>({value,label:String(value)}));
  };
  const graphPlan={xMin,xMax,yMin,yMax,labelX:x,labelY:y,xTicks:ticks(0),yTicks:ticks(1),series:[{points,smooth:false,dashed:false,thin:false}],guides:[],labels:[]};
  const {graphPictureToNative}=await import('../../js/ai-engines.js');
  const result=await graphPictureToNative(graphPlan,{request:[x,y].join(' · ')});
  if(!result)throw Error('좌표와 축 범위를 확인하세요.');
  return {...result,engine:'native-graph',graphPlan:{graphPlan}};
}
const fileData=f=>new Promise((resolve,reject)=>{
  const r=new FileReader();r.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));
  r.onload=()=>resolve(r.result);r.readAsDataURL(f);
});
export function visualPanel(root,api,kind,target,source){
  const {E,call,toast,refresh,cancelGroup}=api,graph=kind==='graph',q=target.q;
  const GROUP='wt-figure';// 이 패널에서 시작한 figure 요청의 그룹 키
  const title=()=>(q?q.number+'번 · ':'')+(graph?'그래프':'이미지')+' 편집';
  const original=source?.data||'';let reference=source?.imageEdit?.reference||original;
  let result=source,base=source?.imageEdit?.data||original,plan=manualLabelPlan(source?.imageEdit),generation=0,busy=false;
  root.innerHTML=`<div class="wt-bar"><strong>${E(title())}</strong><span class="wt-grow"></span>
    ${graph?'':'<button data-load>이미지 열기</button><input type="file" accept="image/png,image/jpeg,image/webp" hidden>'}
    <button data-ref>레퍼런스</button><button data-current aria-pressed="true">작업본</button></div>
    <div class="wt-body"><div class="wt-picture"><img alt="작업본" hidden><p class="wt-empty"></p></div>
    <div class="wt-fields"></div></div>
    <div class="wt-bar"><span class="wt-status wt-grow"></span><button data-cancel hidden>멈추기</button><button data-reset>되돌리기</button>
    <button class="wt-primary" data-apply>${q?'문항에 반영':'대화에 추가'}</button></div>`;
  const $=s=>root.querySelector(s),fields=$('.wt-fields'),img=$('img'),apply=$('[data-apply]');
  let viewingReference=false;
  function display(ref=viewingReference){
    viewingReference=ref;
    const data=ref?reference:result?.data;
    $('[data-ref]').disabled=!reference;
    $('[data-ref]').setAttribute('aria-pressed',ref);$('[data-current]').setAttribute('aria-pressed',!ref);
    fields.inert=ref||busy;
    img.hidden=!data&&!base;if(data)img.src=data;
    $('.wt-picture p').hidden=!!data||!!base;
    $('.wt-picture p').textContent=graph?'좌표를 입력해 그래프를 그려 보세요.':'사용할 이미지를 열어 주세요.';
    apply.disabled=ref||busy||!result?.data;
    const cancelBtn=$('[data-cancel]');cancelBtn.hidden=!busy;
    const status=$('.wt-status');status.textContent=busy?'그림 생성 중…':result?.data?'완료':q?`${q.number}번 그림 칸만 바뀝니다.`:'';
    status.className='wt-status wt-grow'+(busy?' wt-loading':result?.data?' wt-done':'');
    refresh();
  }
  async function run(fn){
    const id=++generation;busy=true;display(false);
    try{const next=await fn();if(id===generation&&next){result=next;draw();}}
    catch(e){if(id===generation&&!e?.cancelled)toast(e.message);}
    finally{if(id===generation){busy=false;display();}}
  }
  function redraw(){
    const id=++generation;result=null;display(false);
    const labelPlan=structuredClone(plan);
    visibleImagePng({data:base,plan:labelPlan,artboard:{w:100,h:100},isCurrent:()=>generation===id}).then(data=>{
      if(id!==generation)return;
      result={data,engine:'image-editor',imageEdit:{data:base,labelPlan,reference:reference||base}};display();
    }).catch(e=>{if(id===generation)toast(e.message);});
  }
  function draw(){
    if(graph){
      fields.innerHTML=`<button data-native>그래프 편집기 열기</button>
        <details ${result?.graph?'':'open'}><summary>새 좌표로 그리기</summary>
        <div class="wt-bar"><label>가로축<input data-x value="x"></label><label>세로축<input data-y value="y"></label></div>
        <label>좌표 · 한 줄에 한 쌍<textarea data-points rows="4" placeholder="0, 0&#10;4, 8"></textarea></label>
        <button data-plot>그리기</button></details>`;
      const gp=result?.graphPlan?.graphPlan;
      const points=gp?.series?.[0]?.points;
      if(gp?.series?.length===1&&Array.isArray(points)&&points.every(a=>Array.isArray(a))){
        $('[data-x]').value=gp.labelX||'x';$('[data-y]').value=gp.labelY||'y';
        $('[data-points]').value=points.map(pair=>pair.join(', ')).join('\n');
      }
      $('[data-native]').disabled=!result?.graph;
      $('[data-native]').onclick=()=>run(()=>call('figure-edit-graph',{qid:q?.id,graph:result.graph},{group:GROUP}));
      $('[data-plot]').onclick=()=>run(()=>plot($('[data-x]').value,$('[data-y]').value,$('[data-points]').value));
      return;
    }
    fields.innerHTML='';
    if(!base)return;
    fields.innerHTML=`<div class="wt-bar"><b class="wt-grow">직접 편집</b>
      <button data-new="text">문자</button><button data-new="leader">화살표</button><button data-new="dim">길이 표시 M</button></div>
      ${plan.labels.length?'':'<p>합쳐진 그림입니다. 새 라벨을 올리거나 파일을 교체할 수 있습니다.</p>'}`;
    for(const button of fields.querySelectorAll('[data-new]'))button.onclick=()=>{
      const type=button.dataset.new,leader=type==='leader',dim=type==='dim';
      const position={x:leader ? .82 : .5,y:dim ? .82 : leader ? .22 : .45};
      for(let n=0;n<8&&plan.labels.some(l=>Math.hypot(l.position.x-position.x,l.position.y-position.y)<.10);n++)
        position.y=position.y>.8 ? .12 : position.y+.12;
      const anchor=leader?{x:.63,y:.38}:{...position};
      plan.labels.push({id:crypto.randomUUID(),mode:leader?'leader':'text',position,anchor,
        text:dim?'1 m':'A',contentMode:'plain',typography:{role:dim?'quantity':'text'},measuredSize:.06,
        ...(leader?{leaderArrowHead:'target'}:{}),...(dim?{dimension:{a:{x:.25,y:position.y},b:{x:.75,y:position.y}}}:{})});
      draw();redraw();fields.querySelectorAll('[data-caption]').item(plan.labels.length-1).select();
    };
    plan.labels.forEach((l,i)=>{
      const row=document.createElement('div');row.className='wt-bar wt-label';
      row.innerHTML=`<input data-caption aria-label="라벨 ${i+1}" value="${E(l.text)}" maxlength="1000">
        <button title="라벨 삭제">×</button>`;
      row.querySelector('input').oninput=e=>{if(e.target.value.trim()){changeLabelText(l,e.target.value);redraw();}};
      row.querySelector('input').onchange=e=>e.target.value=l.text;
      row.querySelector('button').onclick=()=>{plan.labels.splice(i,1);draw();redraw();};
      const slider=(label,value,move)=>{
        const el=document.createElement('label'),input=document.createElement('input');
        input.type='range';input.min=0;input.max=1000;input.value=Math.round(value*1000);
        input.oninput=()=>{move(+input.value/1000);redraw();};el.textContent=label;el.append(input);row.insertBefore(el,row.lastElementChild);
      };
      for(const axis of ['x','y'])slider(axis==='x'?'좌우':'상하',l.position[axis],v=>moveLabel(l,axis==='x'?v-l.position.x:0,axis==='y'?v-l.position.y:0));
      if(l.mode==='leader')for(const a of ['x','y'])slider('끝 '+a,l.anchor[a],v=>moveLabel(l,a==='x'?v-l.anchor.x:0,a==='y'?v-l.anchor.y:0,'anchor'));
      if(l.dimension)for(const k of ['a','b'])for(const a of ['x','y'])slider((k==='a'?'시작 ':'끝 ')+a,l.dimension[k][a],v=>l.dimension[k][a]=v);
      fields.append(row);
    });
    fields.insertAdjacentHTML('beforeend','<div class="wt-bar"><input class="wt-grow" data-request placeholder="이 그림에 요청할 수정 사항"><button data-revise>이 그림만 AI 수정</button></div>');
    const sealed=()=>closed(q,'block:'+target.id);
    $('[data-revise]').disabled=sealed();
    $('[data-revise]').onclick=()=>{
      if(sealed())return toast('마감된 그림입니다.');
      const description=$('[data-request]').value.trim();
      if(!description||!result?.data)return toast('작업본과 수정할 내용을 확인하세요.');
      run(async()=>{
        const r=await call('figure',{qid:q?.id||'reference',kind:'image',description,prior:result.data},{group:GROUP});
        if(sealed())throw Error('마감된 그림입니다.');
        if(!r?.data)throw Error('수정한 그림이 없습니다.');
        base=r.imageEdit?.data||r.data;plan=manualLabelPlan(r.imageEdit);
        return {...r,imageEdit:{data:base,labelPlan:plan,reference:reference||original||base}};
      });
    };
  }
  if(!graph){
    $('[data-load]').onclick=()=>$('input[type=file]').click();
    $('input[type=file]').onchange=e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      run(async()=>{
        if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('PNG, JPEG, WebP 파일을 선택하세요.');
        const data=await visibleImagePng({data:await fileData(file),artboard:{w:100,h:100}});
        base=data;reference||=data;plan=manualLabelPlan(null);
        return {data,engine:'image-file',imageEdit:{data,labelPlan:plan,reference:reference||data}};
      });
    };
  }
  $('[data-cancel]').onclick=()=>{if(cancelGroup)cancelGroup(GROUP);generation++;busy=false;display(false);toast('멈췄어요');};
  $('[data-reset]').onclick=()=>{generation++;busy=false;result=source;base=source?.imageEdit?.data||original;plan=manualLabelPlan(source?.imageEdit);draw();display(false);};
  $('[data-ref]').onclick=()=>display(true);$('[data-current]').onclick=()=>display();
  apply.onclick=()=>api.apply(target,result);
  draw();
  const caption=()=>title()+(viewingReference?' · 레퍼런스':' · 작업본');
  return {title:caption,display,get ready(){return !!(viewingReference?reference:result?.data)&&!busy;},snapshot:()=>({name:caption(),data:viewingReference?reference:result?.data}),destroy(){generation++;}};
}
