export function webPanel(root,{call,refresh,toast,propose}){
  root.innerHTML=`<form class="wt-bar">
    <button type="button" data-op="back" title="뒤로" disabled>←</button>
    <button type="button" data-op="forward" title="앞으로" disabled>→</button>
    <button type="button" data-op="reload" title="새로고침" disabled>↻</button>
    <input class="wt-grow" aria-label="웹 주소" placeholder="https://" autocomplete="off">
    <button>열기</button></form>
    <div class="wt-body"><p class="wt-empty">참고할 웹 주소를 입력하세요.</p></div>
    <div class="wt-bar"><span class="wt-grow"></span><button data-quote disabled>선택한 글을 해설에 넣기</button></div>`;
  const $=s=>root.querySelector(s),body=$('.wt-body'),addr=$('input'),status=$('span');
  let opened=false,native=false,live=true,ready=false,title='',timer,visible=false;
  const request=(op,payload)=>call('reference-browser',{op,...payload});
  const report=e=>toast(e.message);
  function update(r){
    if(!live||!r||r.unsupported)return;
    if(document.activeElement!==addr&&r.url)addr.value=r.url;
    $('[data-op=back]').disabled=!r.back;$('[data-op=forward]').disabled=!r.forward;
    $('[data-op=reload]').disabled=false;
    ready=!!r.url&&!r.loading&&r.url.startsWith('https:');
    title=ready?new URL(r.url).hostname:'';
    status.textContent=r.loading?'불러오는 중…':r.title;
    $('[data-quote]').disabled=!ready;refresh();
  }
  async function layout(){
    if(!live||!native||!opened)return;
    const {x,y,width,height}=body.getBoundingClientRect();
    const show=width>100&&height>50&&document.visibilityState==='visible'&&
      !document.body.classList.contains('tool-on')&&document.elementFromPoint(x+width/2,y+height/2)===body&&
      !document.querySelector('.wt-menu:not([hidden]),dialog[open],:popover-open');
    if(show)await request('bounds',{rect:{x,y,width,height}});
    else if(visible)await request('hide');
    visible=show;
  }
  const observe=new ResizeObserver(()=>layout().catch(report));observe.observe(body);
  const tick=async()=>{
    try{await layout();if(visible)update(await request('status'));}
    catch(e){if(live)status.textContent=e.message;}
    finally{if(live)timer=setTimeout(tick,550);}
  };
  async function open(){
    const raw=addr.value.trim(),u=new URL(raw.includes('://')?raw:'https://'+raw);
    if(u.protocol!=='https:'||u.username||u.password)throw Error('HTTPS 주소를 확인하세요.');
    addr.value=u.href;ready=false;refresh();
    status.textContent='불러오는 중…';
    const result=await request('open',{url:u.href});
    if(!live)return;
    opened=true;native=!result?.unsupported;body.replaceChildren();
    if(native){
      update(result);if(!timer)void tick();return;
    }
    // 일반 웹에서는 외부 문서의 DOM에 접근할 수 없다. 명시적으로 붙인 인용만 전달한다.
    const frame=document.createElement('iframe');
    frame.sandbox='allow-scripts';frame.referrerPolicy='no-referrer';frame.title='참고 페이지';frame.src=u.href;
    const link=document.createElement('a');link.href=u.href;link.target='_blank';link.rel='noreferrer noopener';link.textContent='새 창에서 열기';
    const quote=document.createElement('textarea');quote.placeholder='웹판에서는 참조할 글을 여기에 붙여 넣으세요.';quote.maxLength=6000;
    quote.oninput=()=>{ready=!!quote.value.trim();$('[data-quote]').disabled=!ready;refresh();};
    body.classList.add('wt-frame');body.append(frame,quote);status.replaceChildren('표시되지 않으면 ',link);
    $('[data-quote]').disabled=true;title=u.hostname;refresh();
  }
  $('form').onsubmit=e=>{e.preventDefault();addr.blur();open().catch(e=>{status.textContent='주소를 확인하세요.';report(e);});};
  const move=async op=>{
    if(!native)throw Error('설치판에서 사용할 수 있는 동작입니다.');
    update(await request(op));
  };
  for(const b of root.querySelectorAll('[data-op]'))b.onclick=()=>move(b.dataset.op).catch(report);
  async function read(selected=false){
    const r=native?await request('read'):{selection:true,text:$('textarea')?.value};
    if(!r?.text?.trim()||(selected&&!r.selection))throw Error('참고할 글을 먼저 선택하세요.');
    return {name:title+(r.selection?' · 선택한 글':' · 현재 화면'),text:r.text.trim()};
  }
  $('[data-quote]').onclick=()=>read(true).then(propose).catch(report);
  return {title:()=>title||'브라우저',get ready(){return ready;},read,move,layout,
    destroy(){live=false;clearTimeout(timer);observe.disconnect();void request('close').catch(report);}};
}
