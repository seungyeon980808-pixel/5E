import * as X from './model/examset.js';
import {peekKind,parseExamsetFile} from './model/file.js';
import {block,newQuestion} from '../exampool/sheet/model.js';
import {freshIds} from '../exampool/sheet/preconverted.js';
import {escapeHtml,katexMathHtml,renderInlineMathHtml,renderMarkdownHtml} from './markdown.js';

export function cardPaperHtml(q,{E=escapeHtml,paperHtml,math=katexMathHtml}={}){
  if(!q)return '빈 문항을 만들거나 .5e 파일을 열어 주세요.';
  const answerHtml=q.type==='서술형'
    ?(q.modelAnswer?renderInlineMathHtml(q.modelAnswer,{math}):'–')
    :E(q.answer==null?'–':String(q.answer+1));
  const explanationHtml=renderMarkdownHtml(q.explanation||'',{math});
  return `<div class="kq">${paperHtml(q)}</div><hr><b>정답　${answerHtml}</b>${explanationHtml?`<div class="wt-explanation">${explanationHtml}</div>`:''}`;
}

export function cardPanel(root,api){
  const {work,current,select,E,paperHtml,changed,edit,importSheet,toast,refresh}=api;
  root.innerHTML=`<div class="wt-bar"><select aria-label="문항 선택"></select>
    <button data-file>문항 열기</button><input type="file" accept=".5e" hidden>
    <button data-add>＋ 빈 문항</button><span class="wt-grow"></span><button data-write>직접 작성</button></div>
    <div class="wt-body"><div class="wt-paper"></div><div class="wt-fields"></div></div>
    <div class="wt-bar"><span class="wt-grow"></span><button data-wt-undo>되돌리기</button><button data-fig-lock hidden></button><button data-image>이미지 편집</button><button data-graph>그래프 편집</button></div>`;
  const $=s=>root.querySelector(s),paper=$('.wt-paper'),fields=$('.wt-fields');
  let writing=false,imports=[],source='',preview=null,last;
  function add(raw){
    const w=work(),no=Math.max(0,...w.plan.map(p=>p.no),...w.questions.map(q=>Number(q.number)||0))+1;
    const q=raw?freshIds(raw):newQuestion(String(no));
    q.number=String(no);
    if(w.questions.some(x=>x.id===q.id))q.id=crypto.randomUUID();
    X.addQuestion(w,q,{by:raw?'import':'teacher',planNo:no});
    X.setPlanRows(w,[{no,qid:q.id,unit:q.unitSmall||q.unitMiddle||'',points:q.points,status:'set',
      form:q.type==='서술형'?'essay':q.type==='합답형'?'combo':'single',figure:q.blocks.some(b=>b.figure)?'reuse':'none'}],'teacher');
    preview=null;writing=!raw;select(q);changed(q,'question',raw?'문항 가져오기':'빈 문항 추가');draw();
    if(writing)fields.querySelector('textarea')?.focus();
  }
  function field(label,value,save,rows=2){
    const el=document.createElement('label'),ta=document.createElement('textarea');
    el.textContent=label;ta.rows=rows;ta.value=value??'';ta.setAttribute('aria-label',label);
    ta.onchange=()=>{try{save(ta.value);}catch(e){ta.value=value??'';toast(e.message);}};
    el.append(ta);fields.append(el);
  }
  function fill(q){
    fields.replaceChildren();
    const bind=(label,obj,prop,key,rows)=>field(label,obj[prop],v=>commit(key,label,()=>obj[prop]=v),rows);
    function commit(key,label,apply){
      if(!work().questions.includes(q))throw Error('문항을 다시 열어 주세요.');
      apply();
      if(key==='explanation'){
        X.resplitExplanation(q);
        for(const p of q.explanationParts)X.lockCell(q,'expl:'+p.id);
      }else X.lockCell(q,key);
      changed(q,key,label);paint(q);
    }
    for(const b of q.blocks){
      if(b.kind==='text')bind(b.label||'지문',b,'text','block:'+b.id);
      for(const l of b.lines||[])bind(l.label,l,'text','line:'+l.id,1);
    }
    bind('발문',q,'ask','ask');
    if(q.type==='서술형')bind('모범 답안',q,'modelAnswer','answer');
    else{
      if(q.style!=='대응표')q.choices.forEach((c,i)=>bind('선지 '+(i+1),c,'text','choice:'+c.id,1));
      field('정답 번호',q.answer==null?'':q.answer+1,v=>{
        if(v&&!/^[1-5]$/.test(v))throw Error('정답 번호는 1~5로 입력하세요.');
        commit('answer','정답',()=>q.answer=v?Number(v)-1:null);
      },1);
    }
    bind('해설',q,'explanation','explanation',4);
  }
  function paint(q){
    paper.innerHTML=cardPaperHtml(q,{E,paperHtml});
  }
  const lockButton=$('[data-fig-lock]');
  function updateLock(q,id){
    lockButton.hidden=!id||!!preview;
    if(lockButton.hidden)return;
    const key='block:'+id;
    lockButton.textContent=X.closed(q,key)?'그림 잠금 해제':'그림 잠금';
    lockButton.disabled=X.closed(q,'question');
    lockButton.onclick=()=>{
      if(q!==current()||X.closed(q,'question'))return;
      if(X.closed(q,key))X.unlockCell(q,key);else X.lockCell(q,key);
      api.changed(q,key,'그림 잠금 변경');updateLock(q,id);
    };
  }
  function draw(){
    updateLock(null,null);
    const qs=X.orderedQuestions(work()),q=preview||current();last=q;
    $('select').innerHTML=qs.map((item,i)=>`<option value="q${i}" ${q===item?'selected':''}>${E(item.number)}번 문항</option>`).join('')+
      imports.map((item,i)=>`<option value="f${i}" ${q===item?'selected':''}>${E(source)} · ${E(item.number)}번</option>`).join('');
    $('select').disabled=!q;
    $('[data-write]').textContent=preview?'시험지에 추가':writing?'작성 마치기':'직접 작성';
    $('[data-write]').disabled=!q;
    $('[data-wt-undo]').disabled=!api.canUndo(q);
    $('[data-image]').disabled=$('[data-graph]').disabled=!q||!!preview;
    $('.wt-bar:last-child span').textContent=preview?'가져오기 전 미리보기':q?'직접 작성한 칸은 AI가 덮어쓰지 않습니다.':'';
    paint(q);fields.hidden=!writing;
    if(writing&&q)fill(q);
    refresh();
  }
  $('select').onchange=e=>{
    const v=e.target.value,i=Number(v.slice(1));preview=v[0]==='f'?imports[i]:null;
    if(!preview)select(X.orderedQuestions(work())[i]);
    writing=false;draw();
  };
  $('[data-add]').onclick=()=>add();
  $('[data-write]').onclick=()=>{
    if(preview)return add(preview);
    writing=!writing;draw();if(writing)fields.querySelector('textarea')?.focus();
    else $('.wt-body').scrollTop=0;
  };
  $('[data-file]').onclick=()=>$('input').click();
  $('input').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      const bytes=new Uint8Array(await f.arrayBuffer());
      const w=peekKind(bytes)==='examset'?await parseExamsetFile(bytes):await importSheet(f.name,bytes);
      const list=X.orderedQuestions(w);
      if(!list.length)throw Error('문항이 없습니다.');
      if(!root.isConnected)return;
      imports=list;source=f.name;writing=false;preview=imports[0];draw();
    }catch(e){toast('문항을 열 수 없습니다. '+e.message);}
  };
  paper.onclick=e=>{
    if(preview)return;
    const id=e.target.closest('img[data-cell]')?.dataset.cell.split('|block:')[1];
    if(!id)return;
    select(current(),id);updateLock(current(),id);
    for(const el of paper.querySelectorAll('img.fig'))el.classList.toggle('wt-picked',el===e.target);
  };
  paper.ondblclick=e=>{
    if(preview)return;
    const id=e.target.closest('img[data-cell]')?.dataset.cell.split('|block:')[1];
    if(id)edit(current(),id);
  };
  $('[data-wt-undo]').onclick=()=>api.undo();
  for(const k of ['image','graph'])$('[data-'+k+']').onclick=()=>api.open(k);
  return {draw,update(){if(last!==(preview||current()))draw();else if(!writing)paint(last);},
    focus(){preview=null;writing=false;draw();$('.wt-body').scrollTop=0;},
    get ready(){return !!this.question;},get question(){return preview||current();},get label(){return this.question?this.question.number+'번 문항':'문항 카드';},
    read(){return {name:this.label,text:paper.innerText.trim().slice(0,8000)};}};
}

// 한 칸만 교체한다. 문항 전체 스냅샷으로 되돌리면 이후 다른 칸에서 한 작성까지 사라진다.
export function figureTarget(q,id){
  const slots=q.blocks.filter(b=>b.kind==='figure');
  const slot=id?slots.find(b=>b.id===id):slots.find(b=>!b.figure)||slots[0];
  if(id&&!slot)throw Error('그림 칸을 다시 선택하세요.');
  if(!id&&slots.length>1&&!slots.some(b=>!b.figure))throw Error('문항 카드에서 바꿀 그림을 두 번 누르세요.');
  return {q,id:slot?.id||null,stamp:stamp(q,slot?.id)};
}
function stamp(q,id){
  if(!id)return JSON.stringify(q.blocks.filter(b=>b.kind==='figure').map(b=>b.id));
  return JSON.stringify([q.blocks.find(b=>b.id===id),q.figureSpecs?.find(f=>f.blockId===id),
    q.authoring?.figures?.find(f=>f.blockId===id),q.locks?.find(l=>l.key==='block:'+id)]);
}
export function replaceFigure(target,result,linkFigure){
  const {q,id}=target;
  if(stamp(q,id)!==target.stamp)throw Error('그림 칸이 바뀌었습니다. 다시 선택하세요.');
  const b=id?q.blocks.find(b=>b.id===id):block('figure'),key='block:'+b.id;
  const prev=structuredClone(b.figure),locked=q.locks?.some(l=>l.key===key);
  const oldSpec=id&&q.figureSpecs?.find(f=>f.blockId===id),oldLink=id&&q.authoring?.figures?.find(f=>f.blockId===id);
  if(!id){
    const at=q.blocks.findIndex(v=>v.kind==='bogi');
    q.blocks.splice(at<0?q.blocks.length:at,0,b);
  }
  const kind=result.graph?'graph':'image';
  const spec={...(oldSpec||{}),done:true,kind,blockId:b.id,description:result.description||oldSpec?.description||''};
  q.figureSpecs??=[];
  if(oldSpec)q.figureSpecs[q.figureSpecs.indexOf(oldSpec)]=spec;else q.figureSpecs.push(spec);
  b.figure={name:kind==='graph'?'그래프.png':'그림.png',data:result.data,...(result.width?{width:result.width,height:result.height}:{})};
  linkFigure(q,b,spec,result);if(result.seal!==false)X.lockCell(q,key);
  const after=stamp(q,b.id);
  return {q,key,restore(){
    if(after!==stamp(q,b.id))throw Error('그림이 다시 바뀌어 되돌리지 않았습니다.');
    const live=q.blocks.find(v=>v.id===b.id);
    if(id)live.figure=prev;else q.blocks.splice(q.blocks.indexOf(live),1);
    q.figureSpecs=q.figureSpecs.flatMap(f=>f.blockId===b.id?(oldSpec?[oldSpec]:[]):[f]);
    q.authoring.figures=q.authoring.figures.filter(f=>f.blockId!==b.id);
    if(oldLink)q.authoring.figures.push(oldLink);
    if(!locked)X.unlockCell(q,key);
  }};
}
