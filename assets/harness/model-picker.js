// 표시용 이름과 연결 경로를 분리한다. 저장 값은 profiles.js의 기존 순위 번호다.
// 12-14: 회사별로 묶는다(ChatGPT·Claude·Gemini·DeepSeek·Grok). Antigravity는 Google 계정 연결이라 Gemini 아래.
const services={codex:'ChatGPT',claude:'Claude',gemini:'Gemini · API 키',antigravity:'Gemini · Google 계정',deepseek:'DeepSeek',grok:'Grok'};
const effort=['xhigh','high','medium','low'];
export function displayModel(id){
  return id.replace(/^agy:/,'').replace(/^gemini-pro-orchestrator-/,'Orchestrator ')
    .replace(/^gemini-pro-orchestrator$/,'Orchestrator Carbon')
    .replace(/^gemini-4-/,'Gemini 4 ').replace(/^claude-(opus|sonnet|haiku)-(\d+)-(\d+)/,'Claude $1 $2.$3')
    .replace(/-(xhigh|high|medium|low)$/,' $1').replace(/\b[a-z]/g,x=>x.toUpperCase()).replace(/Xhigh$/,'XHigh');
}
export const pickerStyle=`
.model-field{min-width:0}
.modes .model-field{flex:1;max-width:26%}
.model-field button,.catalog button{display:flex;align-items:center;justify-content:space-between;width:100%;gap:6px;padding:7px 9px;border-radius:8px;text-align:left;color:var(--ds-ink)}
.model-field span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.model-field button:after{content:'⌄';color:var(--ds-ink-2)}
.model-field button:hover,.catalog button:hover{background:var(--ds-hover)}
.catalog{background:var(--ds-raise);border:1px solid var(--ds-line);border-radius:14px;overflow:hidden;font:13px/1.5 "IBM Plex Sans KR",-apple-system,sans-serif}
.catalog header{display:flex;align-items:center;gap:12px;padding:8px 12px;border-bottom:1px solid var(--ds-line)}
.catalog header button{width:auto;color:var(--ds-soft-ink)}
.catalog header b{flex:1}
.catalog section{display:grid;grid-template-columns:minmax(112px,32%) 1fr;height:clamp(155px,min(42vh,var(--catalog-room)),365px)}
.catalog nav,.catalog article{overflow:auto;padding:8px;min-width:0}
.catalog nav{background:var(--ds-panel);border-right:1px solid var(--ds-line)}
.catalog small{font-size:11px;color:var(--ds-ink-3)}
.catalog h3{font-size:13px;margin:9px 9px 4px}
.catalog .levels{display:flex;gap:4px;flex-wrap:wrap;padding:0 8px 6px}
.catalog .levels button{width:auto;font-size:12px;background:var(--ds-panel);padding:5px 10px}
.catalog button.off{color:var(--ds-ink-3)}
.catalog button[aria-pressed=true],.catalog .levels button[aria-pressed=true]{background:var(--ds-selected);color:var(--ds-soft-ink)}
.catalog .levels button:hover{box-shadow:inset 0 0 0 1px var(--ds-soft-line)}
.catalog p{margin:9px;color:var(--ds-ink-2)}
.catalog footer{border-top:1px solid var(--ds-line);padding:8px 15px;color:var(--ds-ink-2);font-size:12px}
`;
function node(parent,tag,text,cls){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text)el.textContent=text;
  parent.append(el);return el;
}
function button(parent,title,fn,active=false,hint=''){
  const b=node(parent,'button',title);
  b.type='button';b.onclick=fn;
  b.setAttribute('aria-pressed',String(active));
  if(hint)node(b,'small',hint);
  return b;
}
export function bindModelPicker(root,{ids,providerOf,connected,position,connect,previous}){
  const heat=root.querySelector('.heat');
  const fields=root.querySelectorAll('select[data-col="0"],select[data-col="1"],select[data-solver]');
  fields.forEach((select,index)=>{
    const j=Number(select.dataset.col||0),solver=select.hasAttribute('data-solver');
    const options=[...select.options].filter(o=>!o.disabled&&o.value!==''&&Number(o.value)>=0);
    const label=select.getAttribute('aria-label');
    const field=document.createElement('div');field.className='model-field';
    select.replaceWith(field);field.append(select);select.hidden=true;
    const opener=node(field,'button');opener.type='button';opener.setAttribute('aria-label',label);
    const text=select.selectedOptions[0]?.textContent||'연결 필요';
    node(opener,'span',text);opener.title=label+' · '+text;
    const service=n=>providerOf[j][n]||connected.defaults?.[j];
    const keys=j?['codex','gemini']:solver?['codex','claude','gemini','antigravity']:Object.keys(services);
    const group=k=>options.filter(o=>Number(o.value)>0&&service(o.value)===k);
    const available=k=>group(k).length>0||(!solver&&service(0)===k&&options.some(o=>o.value==='0'));
    function open(current){
      const key=current||service(select.value)||keys.find(available)||keys[0];
      heat.hidden=true;
      root.querySelector('.catalog')?.remove();
      const card=node(root,'div','','catalog');card.dataset.index=index;card.dataset.key=key;
      const back=()=>{card.remove();heat.hidden=false;position();opener.focus({preventScroll:true})};
      const header=node(card,'header');
      button(header,'‹ 돌아가기',back).className='back';
      node(header,'b',label);button(header,'연결 설정',()=>connect(key));
      const body=node(card,'section'),left=node(body,'nav'),right=node(body,'article');
      const choose=o=>{
        select.value=o.value;
        back();
        select.dispatchEvent(new Event('change',{bubbles:true}));
        root.querySelectorAll('.model-field button')[index]?.focus({preventScroll:true});
      };
      for(const o of select.options){
        if(!o.disabled&&o.value!==''&&Number(o.value)<=0)button(left,o.textContent,()=>choose(o),false,o.selected?'✓':'').dataset.pick=o.value;
      }
      for(const k of keys){
        const enabled=available(k);
        const b=button(left,services[k],()=>enabled?open(k):connect(k),enabled&&key===k,enabled?'›':k==='grok'?'준비 중':connected[k]?'미지원':'연결');
        b.dataset.service=k;
        if(!enabled){b.className='off';b.title='설정에서 연결 확인'}
      }
      node(right,'h3',services[key]);
      // 숫자는 최신 버전부터, Claude 계열은 Opus → Sonnet → Haiku 순서로 둔다.
      const family=s=>/Opus/.test(s)?1:/Sonnet/.test(s)?2:/Haiku/.test(s)?3:0;
      const list=group(key).sort((a,b)=>family(a.textContent)-family(b.textContent)||
        b.textContent.localeCompare(a.textContent,'en',{numeric:true}));
      const pick=(parent,o,name)=>{
        const b=button(parent,name,()=>choose(o),o.selected,o.selected?'✓':'');
        b.dataset.pick=o.value;b.title=o.textContent;
      };
      if(!list.length)node(right,'p',connected[key]?'선택할 수 있는 개별 모델이 없습니다.':'연결 설정에서 로그인하거나 API 키를 확인해 주세요.');
      if(key==='antigravity'){
        const families=new Map();
        for(const o of list){
          const id=ids[0][o.value],level=id.split('-').at(-1);
          if(!effort.includes(level))continue;
          const name=displayModel(id.slice(0,-level.length-1));
          if(!families.has(name))families.set(name,new Map());
          families.get(name).set(level,o);
        }
        for(const [name,levels] of families){
          node(right,'h3',name);const row=node(right,'div','','levels');
          for(const l of effort)if(levels.has(l))pick(row,levels.get(l),l==='xhigh'?'XHigh':l[0].toUpperCase()+l.slice(1));
        }
        for(const o of list)if(!effort.includes(ids[0][o.value].split('-').at(-1)))pick(right,o,o.textContent);
      }else for(const o of list)pick(right,o,o.textContent);
      node(card,'footer',key==='antigravity'?'Google 계정(Antigravity) 연결 · 같은 모델의 생각 깊이를 선택하세요.':'연결된 서비스의 모델만 선택할 수 있습니다. 연결은 설정 › AI 연결에서 관리해요.');
      position();
      card.style.setProperty('--catalog-room',Math.max(155,parseFloat(root.host.style.maxHeight)-110)+'px');
      position();root.host.scrollTop=0;left.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    }
    opener.onclick=()=>open();
    if(previous?.index===String(index))open(previous.key);
  });
}
