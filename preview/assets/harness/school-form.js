import {createTypesetter} from '../exampool/sheet/typeset.js';
import {parseExamsetFile} from './model/file.js';
import {toSheetBundle} from './model/examset.js';
import {safeSvg} from '../exampool/sheet/svg-safe.js';
const $=s=>document.querySelector(s),ui=(t,v='')=>Object.assign(document.createElement(t),{value:v});
let eng;
function engine(){return eng??=createTypesetter({host:$('#native-editor'),status:ui('span'),paper:ui('input','B4'),columns:ui('input','2'),save:ui('button'),download:ui('button'),onSave:()=>{}})}
import {originalUrl} from './evidence.js';
import {newExamset} from './model/examset.js';
const initial=toSheetBundle(newExamset());
async function read(file){const buf=await file.arrayBuffer(),v=await engine().readSchoolForm(buf,file.name,'',true);return {name:file.name,id:crypto.randomUUID(),bytes:new Uint8Array(buf),empty:v.empty,structure:v.structure,standard:v.standard,keep:{head:true,score:true,foot:true,next:true}}}
async function builtin(file){
return {...await read(new File([await(await fetch('../exampool/forms/'+file)).arrayBuffer()],file)),builtin:true}}
async function preview(form,data=initial){const bytes=await engine().buildExam(data,data.exams[0],{form,fill:false});return engine().examPagesSvg(bytes)}


const before=$('#baseline');
let previous=null,dual=false;
function svgInto(box,raw){
 box.replaceChildren();
 if(!raw){box.textContent='해당 쪽 없음';return}
 box.innerHTML=safeSvg(raw);
 const svg=box.querySelector('svg');
 if(svg&&!svg.getAttribute('viewBox'))svg.setAttribute('viewBox','0 0 '+parseFloat(svg.getAttribute('width'))+' '+parseFloat(svg.getAttribute('height')));
}
const forms=new Map(),fmt=$('#format'),info=$('#msg'),viewport=$('#viewport'),doc=$('#doc');
let mode='raw',example=null,live=structuredClone(initial),busy=false,sheet,page=0,zoom=0;
const current=()=>forms.get(fmt.value);
const facing=document.createElement('div');facing.id='facing';facing.hidden=true;doc.after(facing);
function paint(){
 if(!sheet)return;
 const pair=!dual&&zoom===0&&sheet.pages.length===2&&viewport.clientWidth>820;
 page=Math.max(0,Math.min(page,sheet.pages.length-1));
 $('#pg').textContent=pair?'1–2쪽':(page+1)+' / '+sheet.pages.length+'쪽';
 $('#prev').hidden=$('#next').hidden=pair||sheet.pages.length===1;
 $('#prev').disabled=!page;$('#next').disabled=page===sheet.pages.length-1;
 svgInto(doc,sheet.pages[pair?0:page]);
 before.hidden=!dual;viewport.classList.toggle('dual',dual);$('#comparefmt').classList.toggle('on',dual);
 if(dual)svgInto(before,previous?.pages[page]);
 facing.hidden=!pair;viewport.classList.toggle('pair',pair);
 if(pair)svgInto(facing,sheet.pages[1]);else facing.replaceChildren();
 const ratio=sheet.widthMm/sheet.heightMm;
 const width=dual||pair?(viewport.clientWidth-36)/2:viewport.clientWidth-25;
 doc.style.width=Math.max(160,zoom?width*zoom:Math.min(width,(viewport.clientHeight-(dual?51:25))*ratio))+'px';
 facing.style.width=before.style.width=doc.style.width;
 $('#minus').disabled=!zoom;$('#zoom').textContent=zoom?Math.round(zoom*100)+'% · 맞춤':'쪽 맞춤';
 viewport.scrollTop=0;viewport.scrollLeft=0
}
function fit(){if(sheet&&!$('#forms').hidden)paint()}
for(const [i,box] of [doc,facing].entries())box.onclick=()=>{if(!sheet||dual)return;if(!zoom){if(!facing.hidden)page=i;zoom=1}else zoom=0;paint()};
window.addEventListener('resize',fit);
$('#minus').onclick=()=>{if(zoom){zoom=Math.max(0,zoom-.2);if(zoom<.45)zoom=0;fit()}};
$('#plus').onclick=()=>{zoom=zoom?Math.min(3,zoom+.2):1;fit()};
$('#zoom').onclick=()=>{zoom=0;fit()};
$('#prev').onclick=()=>{page--;paint()};$('#next').onclick=()=>{page++;paint()};
const entries=[['head','머리 표'],['score','배점표'],['foot','꼬리말'],['next','다음 쪽 머리']];
function defaults(f){
 const st=f.structure,keepExamples=!(mode==='live'&&f.builtin);
 return {pt:f.standard.text.size,spacing:f.standard.text.lineSpacing,columns:st.columns,firstQuestion:st.firstQuestion,tailStart:st.tailStart,keep:{head:keepExamples,score:keepExamples,foot:keepExamples,next:true}}
}
function fillLayout(f){
 const cfg=f.cfg||defaults(f),st=f.structure;
 $('#fontpt').value=cfg.pt;$('#fontgap').value=cfg.spacing;
 const cols=$('#schoolcols');cols.replaceChildren();for(let k=1;k<=Math.max(3,st.columns);k++)cols.add(new Option(k+'단',k));cols.value=cfg.columns;
 const from=$('#schoolfirst'),to=$('#schoolend');
 from.replaceChildren(new Option('첫 문항을 지정하세요',-1));to.replaceChildren(new Option('문서 끝까지 교체',-1));
 for(const [i,text] of (st.rows||[]).entries()){
 const label=(i+1)+' · '+text;from.add(new Option(label,i));to.add(new Option(label,i))}
 from.add(new Option('문서 끝에 추가',st.paragraphs));
 from.value=cfg.firstQuestion;to.value=cfg.tailStart;
 $('#keeps').innerHTML=entries.map(([k,t])=>`<label><input type="checkbox" data-keep="${k}" ${cfg.keep[k]?'checked':''}>${t}</label>`).join('');
 $('#layoutoptions summary').textContent='양식 조정 · '+cfg.columns+'단 · '+cfg.pt+' pt · '+cfg.spacing+'%';
 if(cfg.firstQuestion<0&&mode!=='live'){tune(true);$('#layoutoptions').open=true}
}
function options(){
 const cfg={pt:+$('#fontpt').value,spacing:+$('#fontgap').value,columns:+$('#schoolcols').value,firstQuestion:+$('#schoolfirst').value,tailStart:+$('#schoolend').value,keep:{}};
 for(const item of document.querySelectorAll('[data-keep]'))cfg.keep[item.dataset.keep]=item.checked;
 if(!$('#fontpt').checkValidity()||!$('#fontgap').checkValidity()||!cfg.pt||!cfg.spacing)throw Error('글자 크기와 줄 간격을 확인하세요.');
 if(cfg.firstQuestion<0||cfg.tailStart!==-1&&cfg.firstQuestion>=cfg.tailStart)throw Error('문항 시작과 끝 위치를 양식 조정에서 골라 주세요.');
 return cfg
}
function configured(f,cfg){
 const id=f.id+JSON.stringify(cfg),standard=structuredClone(f.standard);standard.id='std_'+id;standard.text.size=cfg.pt;standard.text.lineSpacing=cfg.spacing;standard.paper.columns=cfg.columns;
 return {...f,id,standard,manual:cfg,keep:cfg.keep}
}
$('#comparefmt').onclick=async()=>{
 if(!sheet||busy)return;
 if(!previous){$('#comparefmt').textContent='비교 중…';const f=current(),cfg=defaults(f);if(cfg.firstQuestion<0)cfg.firstQuestion=f.cfg.firstQuestion;
 $('#comparefmt').disabled=true;const token=sheet;
 try{const result=await preview(configured(f,cfg),lastData);if(token!==sheet)return;previous=result}
 catch(e){info.textContent='조정 전 양식을 비교하지 못했습니다. '+e.message;return}
 finally{$('#comparefmt').disabled=false;$('#comparefmt').textContent='조정 전후'}}
 dual=!dual;paint()
};
let lastData;
let imported=null,customName='';
const subject=$('#kice'),recent=new Map();
const originals={"p1": [6, 12, 13, 16], "p2": [1, 4, 11, 12], "c1": [3, 8, 15, 12], "c2": [1, 9, 12, 4], "b1": [2, 7, 8, 14], "b2": [1, 4, 16, 7], "e1": [1, 12, 4, 5], "e2": [4, 11, 13, 18]};
async function examExamples(){
 const bundle=structuredClone(initial);
 const set=await Promise.all(originals[subject.value].map(async no=>{
   const id=subject.value+'_2026_11_'+String(no).padStart(2,'0');
   const res=await fetch(originalUrl(id),{credentials:'omit',signal:AbortSignal.timeout(20000)});
   const row=res.ok?await res.json():null;
   if(row?.id!==id||!row.question)throw Error('수능 기출을 불러오지 못했습니다.');
   return {...row.question,id,source:'수능 '+no+'번'};
 }));
 bundle.questions=[set[0],set[2],set[1],set[3]].map((q,i)=>({...q,number:String(i+1)}));
 const exam=bundle.exams[0];exam.items=bundle.questions.map(q=>q.id);exam.after={};exam.breaks={};
 return bundle
}
function caption(){
 return '2026학년도 수능 · '+example.questions.map(q=>q.source.split(' ').at(-1).replace('번','')).join('·')+'번';
}
function editExamples(){
 const host=$('#questionset');host.replaceChildren();
 for(const q of example.questions){
  const label=document.createElement('label');label.textContent=q.number+'번 · '+q.source;
  const block=q.blocks.find(b=>b.kind==='text');
  for(const field of [block,q].filter(Boolean)){
   const k=field===q?'ask':'text',box=ui('textarea',field[k]);box.rows=Math.max(2,Math.ceil(box.value.length/21));box.oninput=()=>{field[k]=box.value};label.append(box)
  }
  host.append(label)
 }
}
function tune(open){
 $('#fmtedit').hidden=!open;$('.formgrid').classList.toggle('folded',!open);$('#tune').classList.toggle('on',open);
 $('#comparefmt').hidden=!open||mode==='raw';if(dual&&!open){dual=false;paint()}else fit()
}
$('#tune').onclick=()=>tune($('#fmtedit').hidden);$('#collapse').onclick=()=>tune(false);
function showMode(){
 const inPaper=mode==='live';
 $('#samplearea').hidden=mode!=='sample';$('#paperedit').hidden=!inPaper;subject.hidden=mode!=='sample';
 $('#fh').textContent='시험지 양식';
 $('#backedit').textContent=imported?'검토본으로 돌아가기':'문항 수정';
 for(const [id,screen] of [['raw','raw'],['sample','sample'],['mine','live']])$('#'+id).classList.toggle('on',mode===screen);
 $('#persist').hidden=inPaper;
}
async function renderForm(selected=mode,file=null){
 if(busy)return;
 const f0=current();
 if(f0&&selected!=='raw'&&$('#schoolfirst').options.length){
  try{f0.cfg=options()}catch(e){info.textContent=e.message;tune(true);$('#layoutoptions').open=true;return}
 }
 $('#saved').textContent='';dual=false;previous=null;before.hidden=true;facing.hidden=true;facing.replaceChildren();viewport.classList.remove('pair');viewport.classList.remove('dual');$('#comparefmt').hidden=true;$('#forminfo').textContent='';$('#pg').textContent='…';$('#prev').hidden=$('#next').hidden=true;
 busy=true;document.querySelectorAll('[data-screen]').forEach(b=>b.disabled=true);mode=selected;sheet=null;showMode();page=0;zoom=0;doc.replaceChildren();
 info.textContent=mode==='raw'?'한글 양식을 읽는 중…':mode==='sample'?'기출 4문항을 넣는 중…':'현재 문항을 조판하는 중…';
 const controls=[...document.querySelectorAll('#forms button:not(#prev):not(#next),#forms select,#forms input,#forms textarea')];controls.forEach(b=>b.disabled=true);
 try{
  if(file){
   if(!/\.hwpx?$/i.test(file.name)||file.size>25*1024*1024)throw Error('여기서는 25 MB 이하 한글 파일을 엽니다.');
   const f=await read(file);forms.set(f.id,f);fmt.add(new Option(file.name,f.id));fmt.value=f.id;
  }
  if(!current())forms.set(fmt.value,await builtin(fmt.value));
  const f=current();
  fillLayout(f);
  const empty=mode==='raw'&&f.empty?.pages?.length&&f.structure.firstQuestion>=0;


  if(mode==='raw'){sheet=empty?{pages:f.empty.pages.map(x=>x.svg),widthMm:f.empty.width*25.4/96,heightMm:f.empty.height*25.4/96}:await engine().examPagesSvg(f.bytes)}
  else{
   if(mode==='live'&&!(imported||live).questions.length){info.textContent='검토 중인 문항이 없습니다. .5e 파일을 열어 주세요.';return}
   if(mode==='sample'){example??=await examExamples();editExamples()}
   const data=structuredClone(mode==='sample'?example:(imported||live));

   const cfg=f.cfg||defaults(f);
   if(cfg.firstQuestion<0){tune(true);$('#layoutoptions').open=true;throw Error('양식 조정에서 첫 문항 또는 문서 끝에 추가를 선택하세요.')}
   if(mode==='sample'){
     const ex=data.exams[0];
     const cut=cfg.columns===1?[2]:[1,2,3];
     for(const i of cut)ex.breaks[ex.items[i]]=true;
   }
   lastData=data;
   const memo=f.id+JSON.stringify(cfg)+subject.value+JSON.stringify(data.questions.map(q=>[q.ask,q.blocks.map(x=>x.text)]));
   if(mode==='sample'&&recent.has(memo))sheet=recent.get(memo);
   else{sheet=await preview(configured(f,cfg),data);
    if(mode==='sample'){recent.set(memo,sheet);if(recent.size>9)recent.delete(recent.keys().next().value)}}
   $('#comparefmt').hidden=mode==='raw'||$('#fmtedit').hidden;

  }
  $('#forminfo').textContent=Math.round(sheet.widthMm)+' × '+Math.round(sheet.heightMm)+' mm　·　'+sheet.pages.length+'쪽';
  info.textContent=mode==='raw'?(f.structure.firstQuestion<0?'첫 문항을 찾지 못했습니다. 양식 조정에서 위치를 지정하세요.':(empty?'양식만 표시':'기존 문항 미리보기 · 한글과 배치가 다를 수 있습니다')+' · '+f.structure.columns+'단 · '+f.structure.questions+'문항 감지'):mode==='sample'?caption():(imported?customName:'검토 중인 문항')+' · '+(imported||live).questions.length+'문항';
  if(mode!=='raw'){
   const q=mode==='sample'?example.questions[0]:(imported||live).questions[0];
   const needle=(q.blocks.find(b=>b.kind==='text')?.text||q.ask).replace(/\s/g,'').slice(0,11);
   const idx=sheet.pages.findIndex(x=>x.replace(/<[^>]+>/g,'').replace(/\s/g,'').includes(needle));
   if(idx>=0)page=idx;
  }
  paint()
 }catch(e){console.warn(e);info.textContent='미리보기를 열지 못했습니다. '+(e.needsPassword?'암호 없는 사본을 선택하세요.':e.message);$('#pg').textContent='—';$('#forminfo').textContent=''}
 finally{busy=false;document.querySelectorAll('[data-screen]').forEach(b=>b.disabled=false);controls.forEach(b=>b.disabled=false);$('#minus').disabled=!zoom}
}
$('#restoreSample').onclick=()=>{example=null;renderForm('sample')};
$('#rebuild').onclick=()=>renderForm('sample');
$('#sample').onclick=()=>renderForm('sample');
subject.onchange=()=>{example=null;renderForm('sample')};
$('#mine').onclick=()=>renderForm('live');
$('#open5').onclick=()=>$('#from5').click();
$('#from5').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
   if(file.size>25*1024*1024)throw Error('여기서는 25 MB까지 열 수 있습니다.');
   const w=await parseExamsetFile(new Uint8Array(await file.arrayBuffer())),bundle=toSheetBundle(w);
   if(!bundle.questions.length)throw Error('문항이 없습니다.');
   imported=bundle;customName=file.name;renderForm('live')
 }catch(error){info.textContent='출제 파일을 읽지 못했습니다. '+error.message}
};
$('#raw').onclick=()=>{renderForm('raw')};
$('#tryfmt').onclick=()=>renderForm(mode==='live'?'live':'sample');
$('#defaultfmt').onclick=()=>{if(current()){current().cfg=defaults(current());fillLayout(current());renderForm(mode==='live'?'live':'sample')}};

fmt.onchange=()=>{const f=current();if(f)fillLayout(f);renderForm(mode==='live'?'live':'raw')};
$('#upload').onclick=()=>$('#file').click();
$('#file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f){renderForm('raw',f)}};
$('#backedit').onclick=()=>{if(imported){imported=null;renderForm('live')}else document.querySelector('[data-screen=compose]').click()};
export function showForms(s,data){
 live=data;imported=null;tune(false);renderForm(s==='preview'?'live':s==='sample'?'sample':'raw')
}
async function registry(write=null){
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('5e-school-forms',1);r.onupgradeneeded=()=>r.result.createObjectStore('forms',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 try{return await new Promise((ok,no)=>{
 const tx=db.transaction('forms',write?'readwrite':'readonly'),store=tx.objectStore('forms'),r=write?store.put(write):store.getAll();
 tx.oncomplete=()=>ok(r.result);tx.onabort=()=>no(tx.error)
 })}finally{db.close()}
}
$('#persist').onclick=async()=>{
 try{const f=current();if(!f)throw Error('양식을 먼저 선택하세요.');f.cfg=options();await registry(f);localStorage.setItem('5e.school.last',f.id);$('#saved').textContent='이 브라우저에 저장됨'}
 catch(e){$('#saved').textContent='저장하지 못했습니다. '+e.message}
};
try{for(const f of await registry()){forms.set(f.id,f);fmt.add(new Option('저장됨 · '+f.name,f.id))}}catch{}
const last=localStorage.getItem('5e.school.last');
if(forms.has(last))fmt.value=last;
const frame=window.frameElement;
document.querySelector('[data-screen=compose]').onclick=()=>frame?.closest('dialog')?.close();
document.addEventListener('keydown',e=>{if(e.key==='Escape')frame?.closest('dialog')?.close()});
const bundle=frame?.examBundle;
showForms(bundle?.questions?.length?'preview':'settings',bundle||initial);
