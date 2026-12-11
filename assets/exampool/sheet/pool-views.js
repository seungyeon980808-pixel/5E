// ExamPool 화면: 왼쪽 메뉴(문항 보관함·시험지), 문항 보관함, 시험지 목록, 시험지 안(문항 순서·쪽 배치·보내기).
import {examStats,examChecks,ANSWER_MARK} from './exam-review.js';
import {WORKFLOWS} from './model.js';
import {EXAM_STATUS,libraryQuestions,examById,POOLS,poolQuestions} from './exams.js';
import {examPlan} from './exam-layout.js';
import {questionTitle,questionSubtitle,workflowOf,previewHtml} from './views.js';
import {loadStandards} from './standards-data.js';
import {store,ICON as CARD_ICON} from './card-shared.js';
import {stepsMarkup,renderStep1,frameOf,goalOf} from './exam-flow.js';
import {qIcon,examIcon,questionState,progressOf} from './status-icons.js';
// 클립보드 여는 키는 설정(⌥V·⌃V·⌥⌘V·끔)을 따른다 — 위 문서와 같은 모듈 주소로 가져온다(12-10 E-04: ⇧⌘V로 잘못 적혀 있었다).
import {clipOpenKey} from '../../../js/clipboard-view.js?v=1.7.0-four-session-integration';
import {renderStep3} from './exam-place.js';

const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICON={
  more:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/></svg>',
  plus:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  star:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
  box:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M4 9h16M10 13h4"/></svg>',
  doc:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M9.5 11h5M9.5 14.5h5"/></svg>',
  done:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  grip:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="17" r="1"/><circle cx="15" cy="17" r="1"/></svg>',
  up:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
  down:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  out:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h12M13 7l5 5-5 5"/></svg>',
  table:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 10h16M4 15h16M10 4v16"/></svg>',
  pencil:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
  checked:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="m9 12 2 2 4-4"/></svg>',
  inexam:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4M10 12h5M10 15.5h5"/></svg>',
  card:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
};
// 상태 아이콘(11-04): 문항은 원이 완성도만큼 채워짐 · 시험지에 넣으면 파랑 + 체크. 시험지는 2단 칸이 목표 문항 수만큼 채워짐.
// 11-12: 단계만큼 ¼씩(출제 중 ½ · 출제 완료 ¾ · 시험지에 담김 가득+체크). 완성도는 카드 번호 고리에서 본다.
const STAGE_P={work:.5,done:.75,used:1};
const dot=(q,data)=>{const st=questionState(q,data);return qIcon(st,STAGE_P[st]);};
const stage=(q,data)=>`${dot(q,data)}${WORKFLOWS[workflowOf(q)]}`;
const examProgress=e=>{const g=goalOf(e,[]),goal=(Number(g.nObj)||0)+(Number(g.nEssay)||0)||20;return e.items.length/goal;};
const examMark=e=>e.status==='ended'?examIcon('ended'):e.status==='done'?examIcon('done'):examIcon('work',.5);
const when=iso=>{const d=new Date(iso);return Number.isFinite(d.getTime())?`${d.getMonth()+1}월 ${d.getDate()}일`:'';};

// 왼쪽 메뉴(10-28 출제 지적 1, 시안 exam-weekend-1031/library-start 2판): 문항(출제 중 · 출제 완료 · 시험지에 담김) · 시험지(출제 중 · 출제 완료).
// 별표는 칸이 아니라 목록 위 「모두 / 별표 / 메모」 거르기로만 쓴다.
const TRASH_ICO='<svg class="st-ico st-trash" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2a1.3 1.3 0 0 0 1.3 1.2h6.6a1.3 1.3 0 0 0 1.3-1.2L17.5 7"/><path d="M10.2 10.8v6M13.8 10.8v6"/></svg>';
const LIB_ICO='<svg class="st-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h3v15H5zM10 4.5h3v15h-3z"/><path d="m15.2 5.4 2.9-.8 3.6 14.4-2.9.8z"/></svg>';
// 클립보드(11-14, 옛 서랍) 아이콘: 집게 달린 판 위에 겹친 카드(시안 clipboard-hub-1114).
const DRAWER_ICO='<svg class="st-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.6 4.6H6.6a2.1 2.1 0 0 0-2.1 2.1v12.2a2.1 2.1 0 0 0 2.1 2.1h10.8a2.1 2.1 0 0 0 2.1-2.1V6.7a2.1 2.1 0 0 0-2.1-2.1h-2"/><rect x="8.6" y="2.8" width="6.8" height="3.6" rx="1.2"/><path d="M10.4 10.4v-.3c0-.5.4-.9.9-.9h4.4c.5 0 .9.4.9.9v3.6c0 .5-.4.9-.9.9h-.4"/><rect x="7.8" y="11.4" width="6.8" height="5.6" rx=".9"/><circle cx="9.9" cy="13.4" r=".75" fill="currentColor" stroke="none"/></svg>';
const NAVTOG_ICO='<svg class="st-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M9 4.5v15"/></svg>';
// 왼쪽 메뉴(11-12 시안 exam-panes-1112): 맨 위 메뉴 접기 · 라이브러리(켜고 끄기, 켜지면 바탕+점) · 문항(아이디어 · 출제 중 · 출제 완료 · 시험지에 담김 · 휴지통) · 시험지(출제 중 · 출제 완료 · 시험 종료 · 휴지통).
// 문항 카드·아이디어 판이 열려 있는데 목록을 보고 있으면 맨 아래 「지금 작업으로」.
export function renderNav(root,data,view){
  const by=k=>data.exams.filter(e=>e.status===k);
  const openExam=view.examId&&['exam','card','desk'].includes(view.name)?data.exams.find(e=>e.id===view.examId):null;
  const examsOn=k=>view.name==='exams'?(view.status||'drafting')===k:view.name==='exam'&&openExam?openExam.status===k:false;
  const pool=view.name==='library'?view.lib?.pool||'drafting':'';
  const poolItem=(k,icon)=>`<button type="button" class="nav" data-nav="library" data-pool="${k}" aria-current="${pool===k?'true':'false'}" title="${POOLS[k]}">${icon}<span>${POOLS[k]}</span><b>${poolQuestions(data,k).length}</b></button>`;
  const trash=data.trash||{questions:[],exams:[]};
  // 만든 글이 지난번과 같으면 다시 넣지 않는다(12-01 점검 9) — 카드 입력마다 불리지만 옆 메뉴는 개수·고른 자리가 바뀔 때만 달라진다.
  const html=`<div class="side-top" aria-hidden="true"></div>
    <button type="button" class="nav nav-lib" data-nav="lib" aria-pressed="${!!view.libOn}"${view.name==='card'?'':' disabled aria-disabled="true"'} title="${view.name!=='card'?'문항 카드나 아이디어 판을 열면 기출을 옆에 둘 수 있습니다':view.libOn?'기출 옆 칸 닫기':'카드 옆에 기출 칸 열기'}">${LIB_ICO}<span>기출 옆에 두기</span>${view.libOn?'<i class="nav-led" aria-hidden="true"></i>':''}</button>
    <div class="side-div"></div>
    <p class="side-label">문항</p>
    <button type="button" class="nav nav-idea" data-nav="ideas" aria-current="${view.name==='ideas'}" title="아이디어">${qIcon('idea',.25,{title:false})}<span>아이디어</span><b>${(data.ideas||[]).length}</b></button>
    ${poolItem('drafting',qIcon('work',.5,{title:false}))}${poolItem('done',qIcon('done',.75,{title:false}))}<!-- 11-15(시안 문항목록-시험지 1): 「시험지에 담김」 칸 없앰 — 문항 목록의 「모든 문항」 범위로 -->
    <button type="button" class="nav nav-trash" data-nav="trash" data-trash="q" aria-current="${view.name==='trash'&&view.kind==='q'}" title="휴지통 — 14일 뒤 자동으로 비워집니다">${TRASH_ICO}<span>휴지통</span><b>${trash.questions.length}</b></button>
    <p class="side-label">시험지<button type="button" class="side-add" data-nav="new-exam" title="새 시험지" aria-label="새 시험지">${examIcon('new',0,{title:false})}</button></p>
    <button type="button" class="nav" data-nav="exams" data-status="drafting" aria-current="${examsOn('drafting')}" title="출제 중">${examIcon('work',.5,{title:false})}<span>출제 중</span><b>${by('drafting').length}</b></button>
    <button type="button" class="nav" data-nav="exams" data-status="done" aria-current="${examsOn('done')}" title="출제 완료">${examIcon('done',1,{title:false})}<span>출제 완료</span><b>${by('done').length}</b></button>
    <button type="button" class="nav" data-nav="exams" data-status="ended" aria-current="${examsOn('ended')}" title="시험 종료">${examIcon('ended',1,{title:false})}<span>시험 종료</span><b>${by('ended').length}</b></button>
    <button type="button" class="nav nav-trash" data-nav="trash" data-trash="e" aria-current="${view.name==='trash'&&view.kind==='e'}" title="휴지통 — 14일 뒤 자동으로 비워집니다">${TRASH_ICO}<span>휴지통</span><b>${trash.exams.length}</b></button>
    <span class="side-sp"></span>
    ${view.benchBusy&&view.name!=='card'?`<button type="button" class="nav nav-bench" data-nav="bench" title="열어 둔 문항 카드·아이디어 판으로">${CARD_ICON.card}<span>지금 작업으로</span></button>`:''}
    <button type="button" class="nav nav-drawer" data-nav="drawer" aria-pressed="${!!view.drawerOn}" title="클립보드 — 넣어 둔 그림·객체를 꺼내 쓰기${clipOpenKey()?` (${clipOpenKey()})`:''}">${DRAWER_ICO}<span>클립보드</span>${view.clipCount?`<b>${view.clipCount}</b>`:''}</button>`;
  if(root._navHtml===html&&root.firstElementChild)return;
  root.innerHTML=html;root._navHtml=html;
}

// 빈 문항(발문·지문·자료·보기·선지에 글도 그림도 없음)은 큰 흰 미리보기 대신 낮은 점선 자리로 보인다.
const filled=v=>typeof v==='string'?!!v.trim():!!v;
const tableFilled=t=>!!t&&/"(?:text|value)":"\s*[^"\s]/.test(JSON.stringify(t));
export function isBlank(q){
  if(filled(q.ask)||filled(q.passage))return false;
  for(const b of q.blocks||[])if(filled(b.text)||b.figure||(b.lines||[]).some(l=>filled(l.text))||(b.kind==='table'&&tableFilled(b.table)))return false;
  return !(q.choices||[]).some(c=>filled(c.text)||c.figure);
}
// 성취기준 글(카드에 한 줄로): 교육과정 자료를 한 번만 읽어 둔다. 다 읽으면 보관함 카드의 그 줄만 다시 채운다.
let stdText=null;const stdWait=loadStandards().then(d=>{stdText=new Map((d?.standards||[]).map(s=>[s.code,s.text]));}).catch(()=>{stdText=new Map();});
const stdLine=q=>q.standardCode?`<code>${E(q.standardCode)}</code>${E(stdText?.get(q.standardCode)||'')}`:'<i>성취기준 없음</i>';
// 학교 양식 틀 이름(10-29 시안 ②): 학교 양식으로 조판하는 문항 카드에만 작은 이름표(이름 첫 낱말). app이 이름 찾기를 넘긴다.
let frameNameOf=()=>'';export const setFrameNames=fn=>{frameNameOf=fn;};
const frameTag=q=>{const n=q.standardId&&frameNameOf(q.standardId);return n?`<span class="pv-frame" title="틀 · ${E(n)}">${E(String(n).split(/\s+/)[0])}</span>`:'';};
// 문항 보관함: 시험지에 넣지 않은 문항 카드.
export function renderLibrary(root,data,view){
  const filter=view.stage||'all',query=String(view.query||'').toLowerCase();
  // 별표·메모(10-23 지적 1·2): 기출과 같은 저장소(이 기기에만), 키 'q:<id>'.
  const stars=store.get('stars',{}),memos=store.get('memos',{}),mark=view.mark||'';
  const all=libraryQuestions(data),list=all.filter(q=>(!mark||(mark==='star'?stars['q:'+q.id]:memos['q:'+q.id]))&&(filter==='all'||workflowOf(q)===filter)&&(!query||[q.number,q.ask,q.unitLarge,q.unitMiddle,q.managementId,...(q.concepts||[])].join(' ').toLowerCase().includes(query)));
  const seg=[['all','전체'],...Object.entries(WORKFLOWS)].map(([k,v])=>`<button type="button" data-lib-stage="${k}" aria-pressed="${filter===k}">${v}</button>`).join('');
  const exams=data.exams.filter(e=>e.status==='drafting');
  root.innerHTML=`<div class="pv-head"><div><h1>문항 보관함</h1><p>시험지에 넣지 않은 문항 ${all.length}개 · 카드를 열어 쓰거나 시험지로 보냅니다</p></div><div class="pv-tools"><div class="seg">${seg}</div><div class="seg" role="group" aria-label="모아 보기">${[['','모두'],['star','★ 별표만'],['memo','메모 있음']].map(([k,v])=>`<button type="button" data-lib-mark="${k}" aria-pressed="${mark===k}">${v}</button>`).join('')}</div><input id="lib-query" value="${E(view.query||'')}" placeholder="내용·단원 찾기" aria-label="보관함 검색"></div></div>
    <div class="pv-grid">${list.length?list.map(q=>`<article class="pv-card" data-card="${q.id}"><button type="button" class="lp-star pv-star" data-pool-star="q:${q.id}" aria-pressed="${!!stars['q:'+q.id]}" aria-label="${stars['q:'+q.id]?'별표 빼기':'별표'}" title="별표 — 「★ 별표만」으로 모아 보기">${CARD_ICON.star}</button>
      ${isBlank(q)?`<button type="button" class="pv-thumb is-blank" data-open-card="${q.id}" aria-label="${E(questionTitle(q))} 열기"><span><b>빈 문항</b>눌러서 쓰기</span></button>`:`<button type="button" class="pv-thumb" data-open-card="${q.id}" aria-label="${E(questionTitle(q))} 열기"><div class="pv-doc" data-preview="${q.id}"></div></button>`}
      <div class="pv-meta" title="${E(questionSubtitle(q))}"><p class="pv-plan"><span class="pv-k">기준</span><span class="pv-v">${stdLine(q)}</span></p><p class="pv-plan"><span class="pv-k">의도</span><span class="pv-v">${q.intent?E(q.intent):'<i>출제의도 없음</i>'}</span></p>
        <div class="pv-row pv-actions"><span class="pv-st">${stage(q,data)}<span>· ${E(q.type)}</span>${frameTag(q)}</span>${exams.length?`<select data-to-exam="${q.id}" aria-label="시험지에 넣기"><option value="">시험지에 넣기…</option>${exams.map(e=>`<option value="${e.id}">${E(e.title)}</option>`).join('')}<option value="__new">+ 새 시험지</option></select>`:`<button type="button" class="mini" data-to-exam-new="${q.id}">새 시험지에 넣기</button>`}<button type="button" class="mini danger" data-delete="${q.id}" title="문항 삭제">삭제</button></div></div>
    </article>`).join(''):`<p class="pv-empty">${view.loadError?E(view.loadError):all.length?'조건에 맞는 문항이 없습니다.':'보관함이 비어 있습니다. 「새 문항」으로 시험지에 넣지 않은 문항을 만들어 둘 수 있습니다.'}</p>`}</div>`;
  fillPreviews(root,data);
  if(!stdText)stdWait.then(()=>{if(!root.isConnected)return;root.querySelectorAll('.pv-card').forEach(c=>{const q=data.questions.find(x=>x.id===c.dataset.card),v=c.querySelector('.pv-plan .pv-v');if(q?.standardCode&&v)v.innerHTML=stdLine(q);});});
}

// 시험지 목록(11-05 시안 layout-1105.html ②): 왼쪽에서 고른 단계(출제 중 / 출제 완료)의 시험지를 첫 쪽 미리보기 카드로.
// 첫 쪽은 담긴 앞 문항들의 미리보기를 2단 종이 모양에 작게 앉힌 것이다(누르면 그 시험지로 들어간다). 최근 고친 순.
export function renderExams(root,data,view){
  const st=['done','ended'].includes(view.status)?view.status:'drafting',doneView=st!=='drafting',list=data.exams.filter(e=>e.status===st).sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  const card=e=>{const qs=e.items.map(id=>data.questions.find(q=>q.id===id)).filter(Boolean),half=Math.ceil(Math.min(qs.length,4)/2);
    const col=items=>items.map(q=>isBlank(q)?'<i class="pv-pq is-blank"></i>':`<div class="pv-pq"><div class="pv-doc" data-preview="${q.id}"></div></div>`).join('');
    return `<article class="pv-ecard" data-exam-row="${e.id}">
      <button type="button" class="pv-epage" data-nav="exam" data-exam="${e.id}" aria-label="${E(e.title)} 열기" title="${E(e.title)} 열기"><span class="pv-paper"><span class="pv-paper-hd"></span>${qs.length?`<span class="pv-paper-cols"><span class="pv-paper-col">${col(qs.slice(0,half))}</span><span class="pv-paper-col">${col(qs.slice(half,4))}</span></span>`:'<span class="pv-paper-empty">빈 시험지</span>'}</span></button>
      <div class="pv-emeta">${examMark(e)}<div><b>${E(e.title)}</b>${e.formId?`<em class="pv-eform" title="이 시험지는 이 학교 양식으로 묶습니다">${E(view.formNames?.[e.formId]||'학교 양식(이 기기에 없음)')}</em>`:''}<span>${qs.length}문항 · ${qs.reduce((a,q)=>a+(Number(q.points)||0),0)}점 · ${e.status==='done'&&e.sentAt?`보낸 날 ${when(e.sentAt)}`:when(e.updatedAt)}</span></div>
      <div class="pv-more"><button type="button" class="btn pv-more-btn" data-exam-rowmore="${e.id}" aria-haspopup="menu" aria-expanded="false" aria-label="시험지 메뉴" title="시험지 메뉴">${ICON.more}</button>
        <div class="top-menu" role="menu" hidden><button type="button" role="menuitem" data-exam-row-act="rename">이름 바꾸기</button><button type="button" role="menuitem" data-exam-row-act="duplicate" title="담긴 문항도 함께 복제합니다">복제</button><button type="button" role="menuitem" data-exam-row-act="save-file" title="문항·순서·그림·학교 양식을 한 파일로">시험지 파일로 저장</button><button type="button" role="menuitem" class="danger" data-exam-row-act="delete" title="담긴 문항은 지우지 않고 보관함으로 돌려보냅니다">시험지 삭제…</button></div></div></div></article>`;};
  // 11-15(사용자 승인 1): 시험지 파일(.exampool)을 여는 입구를 시험지 목록에 — 양식·그림째 「시험지로 등록」.
  const openFile=`<button type="button" class="btn pv-openfile" data-nav="open-exam-file" title="시험지 파일(.5e, 옛 .exampool)을 열어 시험지로 등록합니다 — 문항·순서·그림·학교 양식째">시험지 파일 열기</button>`;
  root.innerHTML=`<div class="pv-head"><div><h1>${st==='ended'?'시험 종료한 시험지':doneView?'출제 완료한 시험지':'출제 중인 시험지'}</h1><p>누르면 그 시험지로 들어갑니다 · 최근 고친 순${st==='ended'?' · 문항은 읽기 전용입니다':doneView?' · 출제 완료한 시험지도 열어서 고칠 수 있습니다':''}</p></div>${openFile}</div>
    <div class="pv-egrid">${list.map(card).join('')}${doneView?'':`<button type="button" class="pv-ecard pv-enew" data-nav="new-exam">${ICON.plus}<span>새 시험지</span></button>`}</div>
    ${list.length||!doneView?'':'<p class="pv-empty">아직 출제 완료한 시험지가 없습니다.</p>'}`;
  fillPreviews(root,data);
}

// 머리 한 줄 제목 칸 폭: 글자 수에 맞춰(한글 1em · 그 밖 0.6em) — 「출제 중」 표가 제목 바로 뒤에 붙게. 4~22em.
const titleEm=t=>Math.round(Math.min(22,Math.max(4,[...String(t||'')].reduce((w,c)=>w+(/[\u3131-\uD79D]/.test(c)?1:.6),0)+1.2))*10)/10;
// 시험지 안: 문항 순서(= 시험지 구성), 한눈에 보기, 쪽 배치, 5E_hwp로 보내기.
export function renderExam(root,data,examId,{forms=[],step=3,step2=null,place=null}={}){
  const exam=examById(data,examId);if(!exam){root.innerHTML='<p class="pv-empty">시험지를 찾지 못했습니다.</p>';return;}
  const {items,pages,missing}=examPlan(data,exam),qs=items.map(x=>x.q),count=k=>qs.filter(q=>workflowOf(q)===k).length;
  const lib=libraryQuestions(data);
  // 머리 한 줄(10-24 시안 14): [이름 · 출제 중] | [문항 고르기 · 배치·점검 탭] …… [틀 · 이름] [⋯] [5E_hwp로 보내기].
  root.innerHTML=`<div class="pv-head ef-head1"><div class="pv-title"><input id="exam-title" style="width:${titleEm(exam.title)}em" value="${E(exam.title)}" maxlength="200" aria-label="시험지 이름">${exam.status==='done'?'<span class="badge done">출제 완료</span>':'<span class="badge">출제 중</span>'}</div>
      <span class="ef-hsep"></span><div class="ef-stepbar">${stepsMarkup(step,{n:items.length,pages:pages.length})}</div>
      <div class="pv-tools"><button type="button" class="ef-pill" data-ef-framepick title="틀 바꾸기">틀 · ${E(frameOf(exam,forms).name)}</button><div class="pv-more"><button type="button" class="btn pv-more-btn" data-exam-more aria-haspopup="menu" aria-expanded="false" aria-label="시험지 메뉴" title="시험지 메뉴">${ICON.more}</button>
        <div class="top-menu" role="menu" hidden><button type="button" role="menuitem" data-exam-act="cards">문항 카드로 보기</button><button type="button" role="menuitem" data-exam-act="sheet" title="여러 문항을 표 한 장에서 한꺼번에 고칩니다">표로 한꺼번에 고치기</button><button type="button" role="menuitem" data-exam-act="download">HWPX로 내려받기</button><button type="button" role="menuitem" data-exam-act="save-file" title="문항·순서·그림·학교 양식을 한 파일로 — 다른 기기에서 「시험지로 등록」으로 통째로 불러옵니다">시험지 파일로 저장(.5e)</button><button type="button" role="menuitem" data-exam-act="variant" title="문항 순서를 섞은 나형 시험지(HWPX, 번호 다시 매김)와 가·나형 정답 대응표">나형(순서 섞기) 내려받기</button><button type="button" role="menuitem" data-exam-act="print" title="한글 엔진이 그린 쪽 그대로 인쇄 창을 엽니다. PDF는 인쇄 창의 「PDF로 저장」">인쇄·PDF</button><button type="button" role="menuitem" data-exam-act="print-a4" title="B4 시험지를 통째로 A4에 줄여 찍습니다(줄바꿈·그림 위치 그대로, 크기 약 82%). PDF는 인쇄 창의 「PDF로 저장」">A4로 줄여 인쇄·PDF</button><button type="button" role="menuitem" data-exam-act="blueprint" title="이원목적분류표와 정답표를 엑셀 한 파일(두 시트)로">이원목적분류표·정답표(엑셀)</button><button type="button" role="menuitem" data-exam-act="duplicate" title="담긴 문항도 함께 복제합니다">시험지 복제</button><button type="button" role="menuitem" class="danger" data-exam-act="delete-exam" title="담긴 문항은 지우지 않고 보관함으로 돌려보냅니다">시험지 삭제…</button><button type="button" role="menuitem" data-exam-act="status:${exam.status==='drafting'?'done':exam.status==='done'?'ended':'done'}">${exam.status==='drafting'?'출제 완료로 옮기기':exam.status==='done'?'시험 종료로 옮기기':'출제 완료로 되돌리기'}</button>${exam.status==='done'?'<button type="button" role="menuitem" data-exam-act="status:drafting">출제 중으로 되돌리기</button>':''}</div></div>
      <button type="button" class="btn go" data-exam-act="send">${ICON.out}5E_hwp로 보내기</button></div></div>
    ${step===1?renderStep1(exam,data,forms):step===2&&step2?step2(exam):''}
    ${step===3?renderStep3(exam,data,forms,items,place||{lv:'list',zoom:'page',noGoal:false}):''}`;
  if(step===3)fillPreviews(root,data);
}

async function fillPreviews(root,data){
  // 시험지 화면 카드(.ep-doc)는 한글 엔진 그림으로 앱이 채운다(10-24 지적 10).
  for(const n of root.querySelectorAll('[data-preview]:not(.ep-doc)')){const q=data.questions.find(x=>x.id===n.dataset.preview);if(!q)continue;n.innerHTML=await previewHtml(q);}
}
