(()=>{
'use strict';
const published = ['https://www.5e.ai.kr','https://5e.ai.kr'].includes(location.origin);
const api = published ? 'https://5e-reviews.5e-desktop.workers.dev/api/reviews' : '/api/reviews';
const REPO='seungyeon980808-pixel/5E',STAR=`https://github.com/${REPO}`;
const download=document.getElementById('download');
let offices = null, list = [], fresh = null, adminKey = '', last = null;
let busy = false, attempt = null, generation = 0;
class ReviewFailure extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function request(path = '', init = {}) {
  const response = await fetch(api + path, {
    cache:'no-store', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(9000), ...init,
  });
  const value = await response.json();
  if (!response.ok) throw new ReviewFailure(response.status, value.error);
  return value;
}

const star='<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 .9l2.2 4.5 4.9.7-3.6 3.5.9 4.9L8 12.2l-4.4 2.3.9-4.9L.9 6.1l4.9-.7z"/></svg>';
const box=document.createElement('section');box.className='wrap dlsec';box.id='voices';
box.innerHTML=`<div class="group"><b>reviews</b><span>먼저 써 본 선생님들의 이야기.</span></div>
<div class="vband"><div class="vtrack"></div></div>
<p class="vstatus" role="status">후기를 불러오는 중입니다.</p>
<p class="vmsg" role="status"></p>
<dl class="vnums"><div><dt>누적 이용</dt><dd data-total>—</dd></div><div><dt>오늘 이용</dt><dd data-today>—</dd></div><div><dt>내려받기</dt><dd data-downloads>—</dd></div>
<div class="vstar"><dt><a href="${STAR}" target="_blank" rel="noopener" aria-label="깃허브 스타 주러 가기"><span class="off">${star}깃허브 스타</span><span class="on">스타 주러 가기 ↗</span></a></dt><dd>—</dd></div></dl>
<p class="vnote">이용 수는 웹 기준이며, 내려받기는 최신 정식판 기준입니다.</p>
<div class="vbox">
<button type="button" class="vask" data-write>써 보니 어떠셨나요?<b>후기 남기기</b></button>
<form hidden>
<div class="vfields">
<div><label class="vlabel" for="vtext"><span>후기</span><span class="vcount">0 / 200</span></label><textarea id="vtext" name="text" rows="4" maxlength="200" placeholder="한 줄만 쓰셔도 됩니다."></textarea></div>
<div role="group" aria-labelledby="vwho"><span class="vlabel" id="vwho">모두 선택입니다. 닉네임을 비우면 「익명」으로 올라갑니다.</span><div class="vwho"><input name="nick" maxlength="10" autocomplete="off" placeholder="닉네임" aria-label="닉네임"><select name="subject" aria-label="과목" disabled><option value="">과목</option></select><select name="edu" aria-label="소속 교육청" disabled><option value="">소속 교육청 (선생님만)</option></select></div></div>
<span class="vlabel">올리면 바로 공개됩니다. 학생 이름이나 연락처는 적지 마세요.</span>
</div>
<div class="vprev empty"><span class="vlabel">이렇게 올라갑니다</span><ul></ul></div>
<div class="vact"><p class="verr" role="alert"></p><button type="button" data-cancel>취소</button><button class="go">올리기</button></div>
</form>
<div class="vdone" hidden><h3 tabindex="-1">후기가 올라갔습니다. 고맙습니다!</h3><p>5E가 마음에 드셨다면 깃허브 스타도 부탁드립니다.<br>이런 관심이 개발자에게 큰 힘이 됩니다.</p><div><a class="vgo go" href="${STAR}" target="_blank" rel="noopener">${star}깃허브 스타 주러 가기</a><button type="button" data-close>닫기</button></div></div>
</div>`;
download.before(box);
const tab=document.createElement('li');tab.innerHTML='<a href="#voices" data-nav="reviews">reviews</a>';
tab.firstChild.addEventListener('click',e=>{e.preventDefault();box.scrollIntoView({behavior:'smooth'});});
document.querySelector('.nav__links a[data-nav=download]').parentNode.before(tab);
const $=s=>box.querySelector(s),msg=$('.vmsg'),form=$('form'),err=$('.verr'),still=matchMedia('(prefers-reduced-motion:reduce)');
const status = $('.vstatus');
request('/contact').then(({email})=>{
  if (!/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email)) return;
  const row=document.querySelector('[data-mail-row]');
  row.querySelector('span').textContent=email;
  row.querySelector('button').dataset.copy=email;
  document.querySelectorAll('[data-mail]').forEach(link=>{
    link.href='mailto:'+email;
    link.hidden=false;
    if(link.hasAttribute('data-contact'))link.textContent='메일';
  });
  row.hidden=false;
}).catch(()=>{document.querySelector('[data-mail-row]').hidden=true;});

function action(label, name) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.dataset[name] = '';
  return button;
}

async function refresh() {
  if (busy) return;
  const current = ++generation;
  try {
    const data = await request();
    if (current !== generation) return;
    if (!Array.isArray(data.reviews) || !data.offices || !Array.isArray(data.subjects)) throw new TypeError();
    if (!offices) {
      for (const [key, label] of Object.entries(data.offices)) form.edu.add(new Option(label, key));
      for (const subject of data.subjects) form.subject.add(new Option(subject, subject));
      form.edu.disabled = form.subject.disabled = false;
      offices = data.offices;
    }
    if (JSON.stringify(list) !== JSON.stringify(data.reviews)) {
      list = data.reviews;
      draw();
    }
    status.textContent = list.length ? '' : '아직 후기가 없습니다. 첫 후기를 남겨 주세요.';
  } catch (error) {
    if (current !== generation) return;
    status.textContent = list.length ? '최근 후기를 확인하지 못해 이전 목록을 보여 드립니다.' : '후기를 불러오지 못했습니다.';
    status.append(action('다시 불러오기', 'retry'));
  }
}

function card(v,removable){
  const li=document.createElement('li');if(v.id===fresh)li.className='fresh';
  const p=document.createElement('p');p.append(...v.text.split(/(\s+)/).map(w=>{if(!w.includes('('))return w;const s=document.createElement('i');s.textContent=w;return s;}));
  const d=document.createElement('div'),by=document.createElement('span'),nick=document.createElement('b'),s=document.createElement('span');
  by.className='vby';nick.textContent=v.nick||'익명';by.append(nick);
  const office=offices&&Object.hasOwn(offices,v.edu)?offices[v.edu]:'';
  s.className='vfrom';s.textContent=[office,v.subject].filter(Boolean).join(' · ');
  if(office){const m=new Image(20,20);m.src=`img/edu/${encodeURIComponent(v.edu)}.svg`;m.alt='';s.prepend(m);}
  if(s.textContent)by.append(s);
  d.append(by);
  if(removable){const b=document.createElement('button');b.type='button';b.textContent='삭제';b.dataset.del=v.id;b.setAttribute('aria-label','삭제: '+v.text.slice(0,30));d.append(b);}
  li.append(p,d);return li;
}
function draw(){
  const admin=Boolean(adminKey);
  box.classList.toggle('admin',admin);
  const t=$('.vtrack');t.replaceChildren();
  const ul=()=>{const u=document.createElement('ul');t.append(u);return u;};
  const first=ul();list.forEach(v=>first.append(card(v,admin)));
  const fits = first.scrollWidth <= $('.vband').clientWidth;
  box.classList.toggle('stationary',fits||still.matches);
  if(admin||fits||still.matches)return;
  const second=ul();second.setAttribute('aria-hidden','true');[...first.children].forEach(c=>second.append(c.cloneNode(true)));
  const w=first.getBoundingClientRect().width,sec=Math.round(w/36);
  t.style.animationDuration=sec+'s';
  // 방금 올린 후기는 띠 한가운데에서 보이기 시작한다.
  const mid=($('.vband').clientWidth-first.firstElementChild.offsetWidth)/2;
  t.style.animationDelay=list[0].id===fresh?-(w-mid)/w*sec+'s':'0s';
  t.style.animationName='none';t.offsetWidth;t.style.animationName='';
}
function show(part){
  $('.vask').hidden=part!=='ask';form.hidden=part!=='form';$('.vdone').hidden=part!=='done';
}
const draft=()=>({text:form.text.value.trim(),nick:form.nick.value.trim(),edu:form.edu.value,subject:form.subject.value});
function preview(){
  const v=draft();$('.vcount').textContent=form.text.value.length+' / 200';err.textContent='';
  $('.vprev').classList.toggle('empty',!v.text);
  $('.vprev ul').replaceChildren(card({...v,text:v.text||'쓰시는 글이 여기에 바로 보입니다.'}));
}

box.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if('retry'in b.dataset)void refresh();
  if('write'in b.dataset){show('form');preview();form.text.focus({preventScroll:true});$('.vbox').scrollIntoView({block:'nearest',behavior:still.matches?'auto':'smooth'});}
  if('cancel'in b.dataset||'close'in b.dataset){show('ask');$('.vask').focus();}
  if(b.dataset.del)void moderate(b.dataset.del, false);
  if('undo'in b.dataset&&last)void moderate(last, true);
});
form.addEventListener('input',preview);
function lock(locked) {
  busy = locked;
  generation++;
  box.querySelectorAll('button,input,select,textarea').forEach(control=>{
    control.disabled = locked || (!offices && control.tagName === 'SELECT');
  });
}
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if (busy) return;
  const v=draft();
  const wrong=!v.text?'후기를 한 줄 써 주세요.':/https?:|www\./i.test(v.text+' '+v.nick)?'링크는 넣을 수 없습니다. 링크를 지우고 다시 올려 주세요.':'';
  if(wrong){err.textContent=wrong;form.text.focus();return;}
  const key = JSON.stringify(v);
  if (attempt?.key !== key) attempt = { key, id:crypto.randomUUID() };
  const id = attempt.id;
  lock(true);
  err.textContent='올리는 중입니다.';
  try {
    const { review } = await request('', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ id, ...v }) });
    if (review?.id !== id || review.text !== v.text) throw new TypeError();
    fresh=id;
    attempt=null;
    list=[review,...list.filter(row=>row.id!==id)].slice(0,50);
    form.reset();
    err.textContent=status.textContent='';
    draw();
    show('done');
    $('.vdone h3').focus({preventScroll:true});
    $('.group').scrollIntoView({block:'start',behavior:still.matches?'auto':'smooth'});
  } catch (error) {
    if(error instanceof ReviewFailure && error.status===409)attempt=null;
    err.textContent=error instanceof ReviewFailure && error.message ? error.message :
      '등록 여부를 확인하지 못했습니다. 입력한 내용은 그대로입니다. 다시 올려 주세요.';
  } finally {
    lock(false);
    if(!offices || attempt)void refresh();
  }
});

async function moderate(id, restore) {
  if (busy || !adminKey) return;
  lock(true);
  try {
    const response=await request(`/${id}${restore?'/restore':''}`, {
      method:restore?'POST':'DELETE', headers:{ Authorization:`Bearer ${adminKey}` },
    });
    if(response.ok!==true)throw new TypeError();
    last=restore?null:id;
    msg.textContent=restore?'되돌렸습니다.':'후기를 지웠습니다.';
    if (!restore) {
      list=list.filter(row=>row.id!==id);
      draw();
      msg.append(action('되돌리기','undo'));
    }
  } catch (error) {
    msg.textContent=error instanceof ReviewFailure ? error.message : '변경 여부를 확인하지 못했습니다. 목록을 다시 확인해 주세요.';
    if (last) msg.append(action('되돌리기','undo'));
  } finally {
    lock(false);
    void refresh();
  }
}

function enableManagement() {
  const login = document.createElement('form');
  login.className='vlogin';
  login.innerHTML='<input type="password" aria-label="관리자 접속 키" placeholder="관리자 접속 키" autocomplete="off" required><button>관리자 로그인</button>';
  const input = login.querySelector('input');
  const button = login.querySelector('button');
  login.addEventListener('submit',async event=>{
    event.preventDefault();
    if (busy) return;
    if (adminKey) {
      adminKey='';
      last=null;
      input.hidden=input.disabled=false;
      input.required=true;
      button.textContent='관리자 로그인';
      msg.textContent='';
      draw();
      return;
    }
    const key=input.value.trim();
    input.value='';
    lock(true);
    try {
      const result=await request('/admin',{method:'POST',headers:{Authorization:`Bearer ${key}`}});
      if(result.ok!==true)throw new TypeError();
      adminKey=key;
      input.hidden=true;
      input.required=false;
      button.textContent='로그아웃';
      msg.textContent='관리자 화면입니다.';
      draw();
    } catch (error) {
      msg.textContent=error instanceof ReviewFailure ? error.message : '로그인하지 못했습니다. 다시 시도해 주세요.';
    } finally {
      lock(false);
      void refresh();
    }
  });
  $('.vband').before(login);
}
const ownerPage = published || location.origin==='https://5e-reviews.5e-desktop.workers.dev' || location.hostname==='127.0.0.1';
if (ownerPage && new URLSearchParams(location.search).get('manage')==='reviews') enableManagement();
void refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
window.addEventListener('pageshow',e=>{if(e.persisted)void refresh();});
window.addEventListener('online',()=>void refresh());
still.addEventListener('change',draw);
let width=innerWidth;addEventListener('resize',()=>{if(innerWidth!==width){width=innerWidth;draw();}});
})();
