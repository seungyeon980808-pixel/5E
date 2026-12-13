import {createInlineLabelEditor} from '../../js/ai-inline-label-editor.js';
import {createEditTools} from '../../js/ai-edit-tools.js';
import {createLocalImageEraseController} from '../../js/ai-image-local-erase.js';
import {createCropPieces} from '../../js/ai-image-crop-pieces.js';
import {manualLabelPlan,moveLabel,changeLabelText} from '../../js/ai-label-edit-model.js';
import {visibleImagePng} from '../../js/ai-visible-image-output.js';
import {flattenPieces} from '../../js/ai-image-pieces-core.js';
const Native={createInlineLabelEditor,createEditTools,createLocalImageEraseController,createCropPieces,manualLabelPlan,moveLabel,changeLabelText,visibleImagePng,flattenPieces};
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],on=(s,f)=>$(s).onclick=f,cp=structuredClone;
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon=k=>'<svg class="i" aria-hidden="true"><use href="#i-'+k+'"/></svg>',press=(el,x)=>el.setAttribute('aria-pressed',!!x);
all('[data-i]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.i)));
const board={w:100,h:100},panel=$('#ai-image-panel'),img=$('#live'),stage=$('#stage'),surface=$('#surface'),signal=new AbortController().signal;
let serial=0,ver=0,view='live',type='pair',zoom=1,ratio=.5,busy=false,locked=false,page=0,le=null,tools=null,crop=null,runId=0,editor=true;
let toastID;
function toast(msg){$('#notice').textContent=msg;$('#notice').hidden=false;clearTimeout(toastID);toastID=setTimeout(()=>$('#notice').hidden=true,2450)}
function status(m,t){$('#status').textContent=String(m).replaceAll('수정 저장','편집 완료');if(['warn','error'].includes(t))toast(m)}
function modal(html,cb){
 $('#modalContent').innerHTML=html+'<div class="flow"><button id="dialogNo">'+(cb?'취소':'닫기')+'</button>'+(cb?'<button class="primary" id="dialogYes">확인</button>':'')+'</div>';
 on('#dialogNo',()=>$('#dialog').close());if(cb)on('#dialogYes',()=>{$('#dialog').close();cb()});
 if(!$('#dialog').open)$('#dialog').showModal()
}
let firstImage='',savedImage='',item={id:crypto.randomUUID(),card:stage,kind:'generated'};
const getTarget=()=>item,isBusy=()=>busy||locked,statusOpts={panel,getTarget,isBusy,status,signal};
const eraser=Native.createLocalImageEraseController({...statusOpts,resolveSource:i=>i.data,previewChanged:refresh,commit:()=>{}});
function draft(){return eraser.getDraft(item)}
function plan(){return draft()?.labelPlan||item.labelPlan}
const snap=()=>({data:draft()?.data||item.data,labelPlan:cp(plan()),pieces:cp(draft()?.pieces||[])});
const changed=()=>!!draft()&&(item.data!==draft().data||!!draft().pieces?.length||JSON.stringify(plan().labels)!==JSON.stringify(item.labelPlan.labels));
const hasRevision=()=>changed()||savedImage!==firstImage;
const compose=(data,p)=>Native.visibleImagePng({data,plan:p,artboard:board});
async function imageFor(s){return compose(await Native.flattenPieces(s.data,s.pieces),s.labelPlan)}
async function refresh(i=item){
 const token=++ver;
 if(!le||i!==item||!i.data)return;
 let src=draft()?.data||i.data;if(!le.active())src=await compose(src,plan());
 await le.prepare(i);if(token!==ver||i!==item)return;
 if(img.src!==src)img.src=src;
 try{await img.decode()}catch{}
 if(token!==ver||i!==item)return;
 le.presented(item);eraser.refresh();crop?.render();tools?.sync();sync();fit()
}
le=Native.createInlineLabelEditor({...statusOpts,getPlan:plan,artboard:()=>board,labelsVisible:()=>false,apply:(i,p,o)=>eraser.editLabels(i,p,o),displayChanged:refresh,enableLabels(){},cancelTools:()=>eraser.cancel()});
crop=Native.createCropPieces({...statusOpts,getPlan:plan,eraser,compose,copy:async o=>{const blob=await o.blob;await host.copy(blob)},onExit:()=>tools.choose('select')});
tools=Native.createEditTools({panel,labelEditor:le,eraser,crop,signal});
tools.grid.classList.add('tools');
$('.ai-manual-tools').after($('.ai-local-erase-options'));
all('[data-ai-edit-tool]').forEach(b=>b.title=b.getAttribute('aria-label'));
document.addEventListener('keydown',e=>{
 if(panel.inert||panel.hidden||e.target.closest('input,textarea,select,[contenteditable]'))return;
 if(view!=='live'||busy){
  if(e.key==='Escape'&&!busy)show('live');
  if(e.target.closest('#handle'))return;
  if(!e.metaKey&&!e.ctrlKey&&e.key!=='Tab'&&!e.target.closest('button'))e.stopImmediatePropagation()
 }
},true);
const select=$('[data-ai-edit-tool=select]');
select.insertAdjacentHTML('beforeend','<span class="menuArrow" title="선택 메뉴"></span>');
select.addEventListener('click',e=>{if(e.target.closest('.menuArrow')){$('#allMenu').hidden=!$('#allMenu').hidden;e.stopPropagation()}});
on('#allLabels',()=>{tools.choose('select');panel.tabIndex=-1;panel.focus();panel.dispatchEvent(new KeyboardEvent('keydown',{key:'a',code:'KeyA',metaKey:true,ctrlKey:!navigator.platform.includes('Mac'),bubbles:true}));$('#allMenu').hidden=true});
on('#none',()=>{le.clearSelection();$('#allMenu').hidden=true});
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('#allMenu,.menuArrow'))$('#allMenu').hidden=true;
 if(!e.target.closest('#detail,#format,.ai-label-big'))$('#detail').hidden=true;
 if(!e.target.closest('.composition'))all('.search').forEach(el=>el.hidden=true)
});
panel.addEventListener('click',e=>{if(e.target.closest('[data-label-close]')){e.stopImmediatePropagation();$('#detail').hidden=true}},true);
panel.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing){if(!$('#detail').hidden){$('#detail').hidden=true;return}if(crop.active()&&!crop.region()&&!crop.pendingMarks()||panel.dataset.aiLocalEraseActive==='true')tools.choose('select');else if(le.drawing())le.cancelDrawing();else if(le.tool()!=='select')tools.choose('select')}});
for(let n of ['ai-label-selection-change','ai-edit-draft-change','ai-local-erase-tool-change','ai-crop-tool-change','ai-label-tool-change'])panel.addEventListener('5e:'+n,()=>queueMicrotask(sync));
function sync(){
 if(!tools)return;
 const has=hasRevision(),ls=le.selectedLabels(),o=ls[0];
 if(!has)view='live';
 $('#revision').hidden=$('#compare').hidden=!has;
 press($('#original'),!has||view==='original');press($('#revision'),has&&view==='live');press($('#compare'),view==='compare');
 const inspect=view!=='live';
 $('#stage').hidden=inspect;$('#stage').inert=inspect||busy;
 $('#review').hidden=!inspect;$('#compTools').hidden=view!=='compare';$('.ai-manual-tools').hidden=inspect;
 $('#mini').hidden=!o||inspect||busy;$('#captionText').hidden=ls.length>1;
 if($('#mini').hidden)$('#detail').hidden=true;
 if(o&&document.activeElement!==$('#captionText'))$('#captionText').value=o.text;
 $('#sizeValue').textContent=ls.length>1?ls.length+'개':$('[data-label-size-value]')?.textContent||'크기';
 $('#restoreLabels').disabled=busy||locked||view!=='live'||!host?.restoreLabels;
 $('#apply').disabled=busy||view==='original';$('#sealer').hidden=!has;$('#sealer').disabled=busy||view==='original';$('#discard').disabled=busy;
 document.querySelectorAll('#compTools [data-c]').forEach(b=>press(b,type===b.dataset.c))
}
on('#format',()=>$('#detail').hidden=!$('#detail').hidden);
on('#remove',()=>$('[data-label-delete]').click());
on('#sizeUp',()=>$('[data-label-size-step="1"]').click());
on('#sizeDown',()=>$('[data-label-size-step="-1"]').click());
$('#captionText').onchange=e=>{
 const l=le.selectedLabels()[0];if(!l||!e.target.value.trim())return sync();
 const p=cp(plan());Native.changeLabelText(p.labels.find(o=>o.id===l.id),e.target.value);eraser.editLabels(item,p)
};
$('#captionText').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)e.target.blur()};
let paperX=1,paperY=1;
panel.aiWorkbench={resetPaperFit(){paperX=paperY=1;fit()},fitResultPaper({left,right,top,bottom}){
 paperX=1+2*Math.max(0,left,right);
 paperY=1+2*Math.max(0,top,bottom);
 fit();
}};
function fit(){
 const host=view==='live'?stage:$('#review');if(!host.clientWidth)return;
 const isPair=view==='compare'&&type==='pair',stack=host.clientWidth<700,tw=$('#twins');
 const cols=isPair&&!stack?2:1,rows=isPair&&stack?2:1;
 const aspect=img.naturalWidth/img.naturalHeight||1;let w=Math.max(1,Math.min((host.clientWidth-22-8*(cols-1))/cols,(host.clientHeight-20-8*(rows-1))/rows*aspect))*zoom;
 if(view==="live" && le.active())w=Math.min(w,(host.clientWidth-22)*zoom/paperX,(host.clientHeight-20)*aspect*zoom/paperY);
 let el=view==='live'?surface:tw;
 el.style.width=(w*cols+(cols-1)*8)+'px';el.style.height=(w/aspect*rows+(rows-1)*8)+'px';
 $('#percent').textContent=Math.round(zoom*100)+'%';$('#minus').disabled=zoom<=.5;$('#plus').disabled=zoom>=4;
 if(view==='live')return;
 tw.classList.toggle('stack',stack);tw.dataset.view=view==='original'?'single':type;
 $('#opacity').hidden=type!=='mix';
 $('#direction').textContent=type==='mix'?'수정본 '+$('#opacity').value+'%':stack?'위 · 아래':'왼쪽 · 오른쪽';
 const p=ratio*100+'%',handle=$('#handle'),b=$('#imgB');
 tw.style.setProperty('--split',p);handle.style.left=stack?'50%':p;handle.style.top=stack?p:'50%';handle.setAttribute('aria-valuenow',Math.round(ratio*100));
 b.parentElement.style.clipPath=type==='wipe'?(stack?'inset('+p+' 0 0 0)':'inset(0 0 0 '+p+')'):'none';
 b.style.opacity=type==='mix'?$('#opacity').value/100:1;
 $('#twins .photo:first-child b').style.visibility=type==='mix'?'hidden':'visible';
}
async function show(v){
 if(v!=='live'&&!hasRevision())return;
 if(v!=='live'){
  tools.choose('select');le.clearSelection();$('#imgA').src=firstImage;
  if(v==='compare')$('#imgB').src=await imageFor(snap())
 }
 view=v;zoom=1;sync();fit();if(v==='live')await refresh()
}
on('#original',()=>show(hasRevision()?'original':'live'));on('#revision',()=>show('live'));on('#compare',()=>show('compare'));
all('[data-c]').forEach(b=>b.onclick=()=>{type=b.dataset.c;zoom=1;sync();fit()});
$('#opacity').oninput=fit;
$('#handle').onpointerdown=e=>e.currentTarget.setPointerCapture(e.pointerId);
$('#handle').onpointermove=e=>{
 if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
 const b=$('#twins').getBoundingClientRect();
 ratio=Math.min(.98,Math.max(.02,$('#twins').classList.contains('stack')?(e.clientY-b.top)/b.height:(e.clientX-b.left)/b.width));fit()
};
$('#handle').onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();ratio=Math.max(.02,Math.min(.98,ratio+(['ArrowUp','ArrowLeft'].includes(e.key)?-.05:.05)));fit()}};
on('#minus',()=>{zoom=Math.max(.5,zoom-.25);fit()});on('#plus',()=>{zoom=Math.min(4,zoom+.25);fit()});on('#fit',()=>{zoom=1;fit()});
new ResizeObserver(()=>requestAnimationFrame(fit)).observe($('#workArea'));

let host;
async function loadSource(source){
 const base=source.imageEdit?.data||source.data;
 const check=new Image();check.src=base;await check.decode();
 crop.close();eraser.cancel();le.close();
 savedImage=source.data;
 item={id:crypto.randomUUID(),data:base,labelPlan:Native.manualLabelPlan(source.imageEdit),pieces:[],card:stage,kind:'generated'};
 img.src=base;await img.decode();eraser.bind(item,surface,img);
 view='live';zoom=1;eraser.refresh();le.refresh();tools.choose('select');await refresh();fit();
}
window.mountFigureEditor=async api=>{
 Object.assign(document.documentElement.dataset,{theme:parent.document.documentElement.dataset.theme||"dark",palette:parent.document.documentElement.dataset.palette||"classic"});
 host=api;firstImage=api.source.imageEdit?.reference||api.source.data;
 await loadSource(api.source);
};
async function read(){
 const s=snap(),data=await Native.flattenPieces(s.data,s.pieces);
 return {name:'그림.png',data:await compose(data,s.labelPlan),imageEdit:{data,labelPlan:s.labelPlan,reference:firstImage},engine:'image-editor'};
}
window.readFigure=read;
async function finish(seal){
 if(busy)return;
 try{
  if(crop.pendingMarks())await crop.cutPendingMarks();
  busy=true;sync();host.apply({...await read(),seal});
 }catch(e){toast(e.message)}finally{busy=false;sync()}
}
on('#apply',()=>finish(false));
on('#discard',()=>host.cancel());
on('#sealer',()=>modal('문항에 반영하고 AI 수정을 잠글까요?',()=>finish(true)));
$('#load').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file||busy)return;
 const reader=new FileReader();
 reader.onload=()=>loadSource({data:reader.result}).catch(()=>toast('그림을 열 수 없습니다.'));
 reader.readAsDataURL(file);
};
function working(on){
 busy=on;$('#progress').hidden=!on;
 $('#local').inert=on;sync();
}
on('#stop',()=>{runId++;host.stop();working(false);toast('수정을 중지했습니다.')});
$('#local').onsubmit=async e=>{
 e.preventDefault();const text=$('#request').value.trim();if(!text||busy)return;
 const token=++runId;working(true);
 try{
  const prior=await imageFor(snap());if(token!==runId)return;
  const r=await host.revise(text,prior);if(token!==runId)return;
  if(!r?.data)throw Error('수정한 그림이 없습니다.');
  await loadSource(r);$('#request').value='';
  $('#messages').hidden=false;$('#messages').textContent=text+' · 수정 완료';
 }catch(e){if(token===runId)toast(e.message)}finally{if(token===runId)working(false)}
};

on('#restoreLabels',async()=>{
 if(busy||locked||view!=='live')return;
 const token=++runId,target=item;
 working(true);$('#progress b').textContent='라벨 복원 중';
 try{
  if(crop.pendingMarks())throw Error('자르기를 마친 뒤 라벨을 복원하세요.');
  const before=snap();
  const result=await host.restoreLabels(await Native.flattenPieces(before.data,before.pieces));
  if(token!==runId||target!==item)return;
  const restored=cp(result.labelPlan),existing=cp(before.labelPlan);
  restored.labels=restored.labels.map(label=>({...label,id:crypto.randomUUID()}));
  const labelPlan={...existing,labels:[...existing.labels,...restored.labels]};
  // updateDraft가 기존 실행 취소 이력과 원본을 함께 보존한다.
  working(false);
  if(!await eraser.updateDraft(item,{data:result.data,labelPlan,pieces:[]},'라벨 복원 완료'))throw Error('라벨 복원을 반영하지 못했습니다.');
  await refresh();toast('라벨 '+restored.labels.length+'개를 복원했습니다.');
 }catch(e){if(token===runId)toast(e.message);}
 finally{if(token===runId){working(false);$('#progress b').textContent='그림 수정 중';}}
});
