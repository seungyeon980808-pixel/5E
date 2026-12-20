(()=>{
  const s=document.querySelector('#preview-demo'),steps=[...s.querySelectorAll('li')],frames=s.querySelectorAll('img'),pointer=s.querySelector('svg'),toggle=s.querySelector('.pd-toggle');
  let current=0,timer,visible=false,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  function render(i){
    clearTimeout(timer);current=i;
    steps.forEach((li,k)=>{li.classList.toggle('on',i===k);li.querySelector('button').setAttribute('aria-pressed',String(i===k));frames[k].classList.toggle('on',i===k)});
    const [x,y]=[[49,44],[79,50],[27,12],[50,44]][i];
    pointer.style.left=x+'%';pointer.style.top=y+'%';
    toggle.textContent=playing?'일시 정지':'재생';
    if(visible && playing)timer=setTimeout(()=>render((i+1)%4),[1400,1850,2400,2800][i]);
  }
  steps.forEach((li,k)=>li.querySelector('button').onclick=()=>{playing=false;render(k)});
  toggle.onclick=()=>{playing=!playing;render(current)};
  render(0);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;render(current)},{threshold:.2}).observe(s);
})();

// 첫 화면 연출로 위치가 바뀐 경우에도 출제 스킬 직접 링크를 유지한다.
if(location.hash==='#g-maker'){
  const entry=document.getElementById('g-maker');
  const stop=new AbortController();
  for(const event of ['wheel','touchstart','keydown','pointerdown']){
    addEventListener(event,()=>stop.abort(),{once:true,passive:true,signal:stop.signal});
  }
  addEventListener('load',()=>requestAnimationFrame(()=>{
    if(!stop.signal.aborted && location.hash==='#g-maker' && scrollY<1)
      entry.scrollIntoView({behavior:'instant'});
    stop.abort();
  }),{once:true});
}
