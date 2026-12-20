import * as X from './model/examset.js';
const node=(type,text='')=>Object.assign(document.createElement(type),{textContent:text});
const rect=n=>n.getBoundingClientRect();
export function installReview({work,field,save,render,toast,label,evidence}){
  let panel,link,selected=[],anchor,drag,delay,observer;
  const drafts=new WeakMap();
  function close(){
    clearTimeout(delay);observer?.disconnect();panel?.remove();link?.remove();
    selected.forEach(n=>n.classList.remove('ir-selected'));selected=[];panel=null;
  }
  const button=(box,text,fn)=>{
    const b=node('button',text);b.onclick=e=>{e.stopPropagation();fn()};box.append(b);return b
  };
  function open(el,group=null,edit=false){
    close();
    const card=el.closest('.kq'),raw=el.dataset.tcell||el.dataset.cell;
    if(!card||!raw)return;
    const [id,key]=raw.split('|'),owner=work(),q=owner.questions.find(x=>x.id===id);
    if(!q)return;
    const table=el.closest('table.dt');
    const all=group==='question',whole=group==='block';
    if(all)selected=[card];
    else if(Array.isArray(group))selected=group;
    else selected=[whole?(table||el.closest('[data-cell]')):el];
    const part=whole?null:el.dataset.sentence;
    const addresses=all?['question']:whole?[key]:selected.map(n=>n.dataset.tcell?.slice(id.length+1)||key+(part!=null?'|s|'+part:''));
    const targets=addresses.join(','),cellNames=addresses.map(k=>k.split('|')).map(([,r,c])=>r==='s'?(+c+1)+'번째 문장':r!=null?(+r+1)+'행 '+(+c+1)+'열':'');
    const title=all?'문항 전체':whole?(table?'표 전체':'문두 전체'):cellNames[0]?cellNames.join(', '):label(q,key);
    const fields=(whole&&table?[...table.querySelectorAll('[data-tcell]')]:selected).map(n=>{
      const [,k,r,c]=(n.dataset.tcell||raw).split('|');
      const f=all?null:field(q,k,r,c);
      return f?{f,addr:[k,r,c].filter(x=>x!=null).join('|'),original:f.get()}:null
    }).filter(Boolean);
    const locked=addresses.every(k=>q.locks?.some(l=>l.key===k));
    selected.forEach(n=>n.classList.add('ir-selected'));
    const box=panel=node('section');box.className='ir-box';
    const head=node('div');box.append(head);head.append(node('strong',q.number+'번 · '+title));
    button(head,'×',close);
    const actions=node('div');const active=()=>owner===work()&&owner.questions.includes(q);
    const commit=()=>{owner.dirty=true;close();save();render()};
    if(edit&&fields.length){
      for(const entry of fields){
        const ta=entry.input=node('textarea');
        ta.value=part!=null?el.dataset.original:entry.original;
        ta.rows=fields.length>1?1:3;box.append(ta);
      }
      button(actions,'취소',close);
      button(actions,'수정 반영',()=>{
        if(part!=null&&!fields[0].input.value.trim())return toast('문장을 입력해 주세요.');
        if(!active()||fields.some(x=>x.f.get()!==x.original))return toast('문항이 바뀌었습니다. 다시 선택해 주세요.');
        for(const {f,original,input,addr} of fields){
          const start=Number(el.dataset.offset);
          const value=part==null?input.value:original.slice(0,start)+input.value+original.slice(start+el.dataset.original.length);
          if(original===value)continue;
          f.set(value);X.lockCell(q,part!=null?addresses[0]:addr);
          (owner.pendingEdits??=[]).push({qid:id,key:addr,label:f.label,at:new Date().toISOString(),prior:original,after:value});
        }
        commit()
      });
    }else{
      const stash=drafts.get(q)||new Map();drafts.set(q,stash);
      for(const c of owner.comments.filter(c=>c.qid===id&&c.target===targets&&!['dropped','applied'].includes(c.status)).slice(-2))box.append(node('p',c.text));
      const row=node('div'),input=node('textarea');input.rows=1;input.placeholder='코멘트 남기기';input.value=stash.get(targets)||'';
      input.oninput=()=>{stash.set(targets,input.value);input.style.height='auto';input.style.height=Math.min(input.scrollHeight+4,120)+'px'};
      row.append(input);box.append(row);
      const submit=()=>{
        const v=input.value.trim();if(!v||!active())return;
        const detail=cellNames[0]?'['+title+' · '+(part!=null?el.dataset.original:selected.map(n=>n.textContent).join(', ')).slice(0,160)+'] ':'';
        X.addComment(owner,{qid:id,target:targets,text:detail+v,onVersion:owner.head});stash.delete(targets);commit()
      };
      button(row,'등록',submit);input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit()}};
      if(fields.length||el.matches('img.fig'))button(actions,'직접 수정',()=>{if(fields.length)open(el,group,true);else{close();el.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))}});
      if(!all&&!whole&&(table||part!=null))button(actions,table?'표 전체':'문두 전체',()=>open(el,'block'));
      if(!all)button(actions,'문항 전체',()=>open(el,'question'));
      if(!all)button(actions,'근거',()=>{close();evidence(el.closest('[data-cell]'))});
      button(actions,locked?'마감 해제':'마감',()=>{
        if(!active())return;
        for(const k of addresses)locked?X.unlockCell(q,k):X.lockCell(q,k);
        commit()
      });
    }
    box.append(actions);document.body.append(box);
    const focus=selected.at(-1);
    function place(){
      if(!focus.isConnected||!focus.getClientRects().length)return close();
      const r=rect(focus),paper=rect(card),w=box.offsetWidth,h=box.offsetHeight;
      const right=paper.right+18,wide=right+w<innerWidth-6;
      const x=wide?right:Math.min(innerWidth-w-6,Math.max(6,r.left+(r.width-w)/2));
      const y=Math.max(6,Math.min(innerHeight-h-6,wide?r.top-5:r.bottom+7));
      Object.assign(box.style,{top:y+'px',left:x+'px'});
      if(!link){link=document.createElementNS('http://www.w3.org/2000/svg','svg');link.classList.add('ir-link');document.body.append(link)}
      const a=wide?r.right:r.left+r.width/2,b=wide?r.top+r.height/2:r.bottom;
      link.innerHTML=`<path d="M${a} ${b} ${wide?'H'+(x-9)+' V'+(y+20)+' H'+x:'V'+y}" fill="none" stroke="#4994df" stroke-width="1.5"/><circle cx="${a}" cy="${b}" r="3" fill="#287bc9"/>`;
    }
    observer=new ResizeObserver(place);observer.observe(box);observer.observe(card);place();
    box.querySelector('textarea')?.focus({preventScroll:true});
    box.reposition=place;
  }
  const pick=t=>t.closest(':is(#t-review .qleft,#t-sheet .qblock) :is([data-tcell],[data-sentence],[data-cell])');
  document.addEventListener('pointerdown',e=>{
    if(panel?.contains(e.target))return;
    close();const n=pick(e.target);
    if(!n?.dataset.tcell||n.closest('.hx-edit'))return;
    if(!e.shiftKey||anchor?.closest('table')!==n.closest('table'))anchor=n;
    drag=anchor;e.preventDefault()
  },true);
  document.addEventListener('pointerup',e=>{
    const a=drag;drag=null;const b=pick(e.target);
    if(!a||a===b||!b?.dataset.tcell||a.closest('table')!==b.closest('table'))return;
    const between=(x,y,z)=>(z-x)*(z-y)<=0;
    const range=[...a.closest('table').querySelectorAll('td')].filter(n=>between(a.cellIndex,b.cellIndex,n.cellIndex)&&between(a.parentNode.rowIndex,b.parentNode.rowIndex,n.parentNode.rowIndex));
    open(b,range)
  },true);
  document.addEventListener('click',e=>{
    if(e.target.closest('.edot,.hx-edit,.ir-box'))return;
    const n=pick(e.target);if(!n)return;
    e.stopPropagation();clearTimeout(delay);
    if(panel&&selected.length>1)return;
    if(e.detail<2){
      const pane=n.closest('#t-review,#t-sheet');
      const attr=n.dataset.tcell?'data-tcell':'data-cell',key=n.getAttribute(attr);
      const text=n.textContent;
      delay=setTimeout(()=>{
        if(n.isConnected)return open(n);
        // 단일 클릭 판정 대기 중 다른 카드의 작성·검사가 끝나면 행이 교체된다.
        if(!pane||!key||pane.hidden)return;
        const fresh=[...pane.querySelectorAll(`${n.localName}[${attr}="${CSS.escape(key)}"]`)]
          .find(el=>el.dataset.sentence===n.dataset.sentence&&el.textContent===text);
        if(fresh)open(fresh);
      },300);
    }
  },true);
  document.addEventListener('dblclick',e=>{
    clearTimeout(delay);
    const n=pick(e.target);if(!n||n.matches('img')||n.closest('.hx-edit'))return;
    if(n.dataset.sentence!=null||n.dataset.tcell){e.stopPropagation();open(n,null,true)}
  },true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel)close()});
  window.addEventListener('scroll',()=>panel?.reposition(),true);
  return close
}


export function decorate(root,owner){
  for(const n of root.querySelectorAll('.kq [data-cell],.kq [data-tcell]')){
    const [id,...path]=(n.dataset.tcell||n.dataset.cell).split('|'),k=path.join('|');
    const q=owner.questions.find(x=>x.id===id);
    n.classList.toggle('ir-mark',owner.comments.some(c=>c.qid===id&&c.status!=='dropped'&&c.target?.split(',').includes(k)));
    n.classList.toggle('ir-locked',X.closed(q,k))
  }
}
export function segments(text){
  return [...new Intl.Segmenter('ko',{granularity:'sentence'}).segment(text)];
}
export function annotated(q,key,value,owner,tex,escape){
  const last=owner.pendingEdits?.findLast(e=>e.qid===q.id&&e.key===key);
  const changed=last?.prior!=null&&last.after===value;
  const chunks=key.startsWith('block:')&&!key.includes('|')?segments(value):[];
  const body=chunks.length<2?tex(value):chunks.map(({segment,index},i)=>{
    const target=key+'|s|'+i;
    const mark=owner.comments.some(c=>c.qid===q.id&&c.target===target&&c.status!=='dropped');
    return `<span class="${mark?'ir-mark ':''}${X.closed(q,target)?'ir-locked':''}" data-cell="${escape(q.id+'|'+key)}" data-sentence="${i}" data-offset="${index}" data-original="${escape(segment)}">${tex(segment)}</span>`
  }).join('');
  return changed?`<del class="ir-prior">${tex(last.prior)}</del><ins class="ir-new">${body}</ins>`:body
}
import {createWorkbenchLoading} from '../../js/loading/workbench-loading.js';
const running=new Map();
export function syncLoading(){
  for(const [host,loader] of running)if(!host.isConnected){loader.destroy();running.delete(host)}
  for(const host of document.querySelectorAll('.ir-loading')){
    if(running.has(host))continue;
    const legacy=node('img');legacy.hidden=true;host.append(legacy);
    const loader=createWorkbenchLoading({host,legacy,panel:host});running.set(host,loader);
    const canvas=node('canvas');canvas.width=480;canvas.height=170;
    loader.begin({token:1,kind:'figure',source:canvas.toDataURL(),plan:'figure',phased:true});
    loader.stage('draw')
  }
}
