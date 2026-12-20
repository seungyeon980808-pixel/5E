// 문항 카드: 문항 하나를 인쇄 순서대로 쓰는 입력 화면(밝은 종이 위 상자). 왼쪽은 시험지·보관함 문항 목록,
// 오른쪽은 라이브러리(기출·교과서·기준·자료·지면·AI). 엑셀형 표는 시험지의 '전체 표'로만 남긴다.
import {WORKFLOWS,KINDS,formOf,formLosses,applyForm,mergeCells,tableCovered} from './model.js';
import {FORMS,STRUCTS,materialLayout,setMaterialLayout} from './templates.js';
import {fieldValue,writeField} from './vertical.js';
import {loadStandards} from './standards-data.js';
import {normalizeCombo} from './choice-text.js';
import {workflowOf,previewHtml,questionSubtitle,questionTitle} from './views.js';
import {AXES,AXIS_LABEL,JUDGEMENT_LABEL} from '../authoring/schema.js';
import {labelOf} from '../authoring/session.js';
import {croppedPastImage} from './past-crop.js';
import {examCardUrl,examFigureUrl,pagePreviewUrl} from '../../../js/library/image-hosts.js?v=1.7.0-four-session-integration';
import {explanationParts,explanationText,bogiKeys,OX_WORD} from './explanation.js';
// 실패 이유: 한글 엔진은 오류를 글 한 줄로 던지기도 해 e.message가 빌 수 있다 — 어떤 오류든 이유를 보인다(1.7.1 B12, app.js와 같은 규칙).
export function failReason(e){const m=e?.message||(typeof e==='string'?e:'')||e?.name||String(e??'');return m&&m!=='[object Object]'?m:'알 수 없는 오류';}
import {applyTableCommand} from './table-ops.js';
import {markedQuestion,croppedQuestion,renderPage as renderPdfPage,pdfHref} from './past-pdf.js';

import {MONTH,norm,splitWords,pastScore} from './past-search.js';
import {EXAM_SOURCES,loadPastQuestions} from './past-data.js';
import {loadAnswerBook,acceptedAnswers,answersShown,setAnswersShown,onAnswersShown} from '../answers/answers.js?v=1107';
import {busyHtml,pastBusyHtml,E,NUM,COMMON,COMBO_STATS,ICON,TABS,slotsOf,STRUCT_SHORT,shapeIco,CHEV,CHECK,bogiOf,isCombo,CHANNEL,store} from './card-shared.js';
import {ask,askChoice} from './ask-dialog.js';
import {isDrawerDrag,drawerFromDrop,clipConsume} from '../../../js/drawer.js?v=1.7.0-four-session-integration';
import {copyToClipboard} from '../../../js/clip-copy.js?v=1.7.0-four-session-integration';
import {attachMathFields} from '../../../js/eq/eq-fields.js?v=1.7.0-four-session-integration';
import {mathToHtml} from '../../../js/eq/eq-input.js?v=1.7.0-four-session-integration';

import {IS_MAC} from '../../../js/platform.js?v=1.7.0-four-session-integration';
// 완성 조건: 발문·자료(그림/표가 모두 찬 자리)·보기(합답형)·선지·정답. 모두 차면 AI 검토를 요청할 수 있다.
// 「변형」 진행 표시 지우기: 고리·단계 글, 흐림, 단추 바쁨 표시.
export function clearPastBusy(root){
  root.querySelectorAll?.('.past-busy').forEach(o=>o.remove());
  root.querySelectorAll?.('figure.past[data-busy]').forEach(f=>f.removeAttribute('data-busy'));
  root.querySelectorAll?.('[data-cvconvert][aria-busy]').forEach(b=>{b.removeAttribute('aria-busy');b.style.minWidth='';b.textContent='변형';});
}
export function completeness(q){
  const slots=slotsOf(q),filled=slots.filter(b=>b.kind==='table'?b.table.cells.flat().some(c=>c.value||c.figure):!!b.figure).length;
  const bogi=bogiOf(q),lines=bogi?bogi.lines.filter(l=>l.text.trim()).length:0;
  const choices=q.style==='대응표'?5:q.choices.filter(c=>c.text.trim()||c.figure).length;
  const items=[['발문',!!q.ask.trim(),''],['자료',filled===slots.length,slots.length?`${filled}/${slots.length}`:''],...(isCombo(q)?[['보기',!!bogi&&lines===bogi.lines.length&&lines>0,bogi?`${lines}/${bogi.lines.length}`:'']]:[]),['선지',choices===5,`${choices}/5`],['정답',q.type==='서술형'?!!q.modelAnswer.trim():q.answer!==null,'']];
  return {items,done:items.every(x=>x[1])};
}

export function createCardEditor(root,api){
  const panels={nav:store.get('nav',true),lib:store.get('lib',false)/* 11-12: 라이브러리는 왼쪽 메뉴에서 켜고 끈다(기억함) */,tab:TABS.some(([k])=>k===store.get('tab','past'))?store.get('tab','past'):'past',right:store.get('right','paper'),rightOpen:true/* 11-14: 문항 카드를 열면 조판 미리보기도 같이 열림(카드 2 : 조판 1). 접으면 다음 카드를 열 때까지 접혀 있음 */,view:store.get('view','card')==='page'?'page':'card'};
  let pastIndex=null,pastItems=null,pastItemsKey='',pastFilter=store.get('past',{subject:'',part:'',year:'',query:'',tokens:[],bookq:''}),pastSyn=null,pastRefocus=false,pastAdvOpen=false,pastZoom=-1,pastZoomKey='',books=null,srcQuery=store.get('srcq',{standards:'',references:''}),pastComposing=false,pastEnterPending=false,renderedFor=null,tileSel=null;
  if(!Array.isArray(pastFilter.tokens))pastFilter.tokens=[];
  // 기출 여러 개 고르기(11-03): 그림 왼쪽 위 동그라미. 하나라도 고르면 그림을 누르기만 해도 골라지고, Shift 범위·⌘A 모두·Esc 취소. 아래 띠의 「N개 변형」으로 줄에 넣는다.
  const pastPick=new Set();let pastAnchor=-1;
  const q=()=>api.question();
  // 아이디어 판(11-12): 열려 있으면 {id, mode:'ic'(아이디어 2 : 카드 1)|'i'(아이디어만), origin:'card'|'ideas'(판 모음에서 옴)}.
  // 열려 있는 동안 참고 자료·미리보기 칸은 접어 두고(설정은 그대로), 닫으면 원래 칸이 돌아온다.

  // 위쪽 번호 탭: 문항마다 완성도 고리·단계 색·검토 의견 표시. 접힌 목록 대신 번호가 늘 보인다.
  function tabsHtml(){
    const ctx=api.context(),list=ctx.questions;
    return `<nav class="cv-qtabs" aria-label="${E(ctx.label)} 문항">${list.map((x,i)=>tabHtml(ctx,x,i)).join('')}<button type="button" class="cv-qtab add" data-cv="new" title="새 문항">${ICON.plus}</button></nav>`;
  }
  function tabHtml(ctx,x,i){const {items}=completeness(x),warn=api.layoutWarn?.(x.id)||'',pct=Math.round(items.filter(v=>v[1]).length/items.length*100),open=x.authoring?.issues?.filter(v=>v.status==='open').length||0,stale=x.authoring?.stale?.length||0;
      return `<button type="button" class="cv-qtab st-${workflowOf(x)}" data-cv-open="${x.id}" aria-current="${x.id===q()?.id}" title="${E((ctx.numbered?`${i+1}번 · `:'')+questionSubtitle(x))} · ${WORKFLOWS[workflowOf(x)]} · 완성도 ${pct}%${stale?' · 다시 확인 '+stale:''}${warn?' · 조판 확인: '+E(warn):''}"><span class="ring" style="--p:${pct}"><span class="num">${ctx.numbered?i+1:E(x.number||i+1)}</span></span>${stale||open||warn?'<i class="flag">!</i>':''}</button>`;
  }
  const GRAPH_ICO='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 4v16h16"/><path d="M6 16c3-8 6-8 12-10"/></svg>',BOX_ICO='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="5" width="18" height="14"/><path d="M7 10h10M7 14h7"/></svg>';
  const MAT_ICO={below:'<svg viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M3 3h14M3 6h14"/><rect x="5" y="8.5" width="10" height="5.5" rx="1"/></svg>',side:'<svg viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M3 3h7M3 6h7M3 9h7M3 12h7"/><rect x="12" y="3" width="6" height="9" rx="1"/></svg>',row:'<svg viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="2" y="4" width="7" height="8" rx="1"/><rect x="11" y="4" width="7" height="8" rx="1"/></svg>',col:'<svg viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="5" y="1.5" width="10" height="5.5" rx="1"/><rect x="5" y="9" width="10" height="5.5" rx="1"/></svg>'};
  // 자료 배치(10-27): 「자/료」 이름표 칸 아래에 위치·개수·배열. 섞인 모양(상자·묶음 속 묶음)이면 단추를 두지 않는다.
  function matSet(x){let L=materialLayout(x);if(L&&slotsOf(x).length!==L.count)L=null;// 상자 안 자료가 섞여 있으면 위치·배열 단추 없이 ＋만
    if(!L)return `<div class="cv-matset"><button type="button" class="cv-plus cv-matadd" data-cvslot-act="add-figure" title="자료 칸 추가" aria-label="자료 칸 추가">${ICON.plus}</button></div>`;
    const seg=(k,name,opts,cur,off)=>`<span class="cv-matseg" role="group" aria-label="${name}">${opts.map(([v,t,tip])=>`<button type="button" data-cvmat="${k}:${v}" aria-pressed="${String(cur)===String(v)}" title="${tip}"${off?' disabled':''}>${t}</button>`).join('')}</span>`;
    // 11-13(시안 decide-1113 8번): 글자 대신 모양 아이콘, 그때 쓸 수 있는 것만 — 자료 1개면 글 아래/글 옆, 2개 이상이면 나란히/위아래.
    return `<div class="cv-matset">${L.count<=1?seg('place','자료 위치',[['below',MAT_ICO.below,'글 아래(단 폭)'],['side',MAT_ICO.side,'글 옆(어울림)']],L.place,false):seg('dir','자료 배열',[['row',MAT_ICO.row,'나란히'],['col',MAT_ICO.col,'위아래']],L.dir,false)}${addBtn(L.count>=3?'':`count:${L.count+1}`)}</div>`;}
  // 11-13: 자료 칸 더하기는 이름표 아래 ＋ 하나(숫자 1·2·3과 아래 「자료 칸 추가」 줄을 합침). 3개면 흐리게, 줄이기는 칸 위 「지우기」.
  function addBtn(mat){return `<button type="button" class="cv-plus cv-matadd"${mat?` data-cvmat="${mat}"`:' disabled'} title="${mat?'자료 칸 추가 — 빈 칸이 생기고, 칸에서 그림을 가져오거나 표를 만듭니다':'자료 칸은 3개까지입니다'}" aria-label="자료 칸 추가">${ICON.plus}</button>`;}
  function slotsHtml(x){
    // 10-22 「나」안: 칸은 같은 폭·같은 높이로 나란히(넷부터 다음 줄), 이름표 (가)(나)는 칸 아래 가운데,
    // 바꾸기·지우기는 칸에 마우스를 올리면 오른쪽 위. 빈 칸의 두 동작은 같은 옅은 테(한쪽만 단추처럼 보이지 않게).
    const list=slotsOf(x);
    // 11-14(시안 review-1114 1-3): 칸 도구는 아이콘만(이름은 풍선) — 연필(편집)·바꾸기·지우기.
    const tool=(act,id,ico,tip)=>`<button type="button" class="mini cv-ti" data-cvslot-act="${act}" data-cvslot="${id}" title="${tip}" aria-label="${tip}">${ico}</button>`;
    const tools=(b,acts)=>`<span class="cv-tile-tools">${acts}${tool('remove',b.id,ICON.trash,'이 자리 지우기')}</span>`;
    const tiles=list.map(b=>{
      const name=E(b.label||KINDS[b.kind]);
      if(b.kind==='figure'&&b.figure)return `<div class="cv-tile${tileSel===b.id?' is-target':''}" data-cvtile="${b.id}" title="${name} · 그림 · 두 번 누르기·⌘Enter로 편집"><div class="pic"><img src="${E(b.figure.data)}" alt="${name}">${tools(b,tool('edit',b.id,ICON.pencil,'편집 (두 번 누르기 · ⌘Enter)')+tool('swap',b.id,ICON.swap,'바꾸기 — 클립보드·파일'))}${tileSel===b.id?'<span class="cv-target-tag">바꿀 칸</span>':''}</div><div class="cap"><b>${name}</b></div></div>`;
      // 11-15(시안 material-1115): 자료 상자 — 테두리 글 상자, 칸 안에서 바로 고친다($로 수식).
      if(b.kind==='text')return `<div class="cv-tile cv-boxtile" data-cvtile="${b.id}" title="${name} · 자료 상자"><div class="pic box-pic"><textarea data-cvblock="${b.id}" rows="3" placeholder="자료 상자 글 — 조건·설명을 씁니다($로 수식)" aria-label="${name} 자료 상자">${E(b.text||'')}</textarea>${tools(b,'')}</div><div class="cap"><b>${name}</b></div></div>`;
      if(b.kind==='table'&&tableEdit===b.id)return tableEditHtml(b,name);
      if(b.kind==='table'){const t=b.table;return `<div class="cv-tile" data-cvtile="${b.id}" title="${name} · 표 ${t.rows}×${t.cols} · 눌러서 고치기"><div class="pic table-pic"><table>${tableViewRows(t)}</table>${tools(b,tool('table',b.id,ICON.pencil,'표 편집'))}</div><div class="cap"><b>${name}</b></div></div>`;}
      // 11-14(시안 1-1·2-4): 빈 칸은 아이콘 둘만(이름은 풍선). 그림 넣기를 누르면 클립보드·파일 중 고른다. 칸 빈 곳을 누르면 넣을 칸으로 골라진다.
      return `<div class="cv-tile empty${tileSel===b.id?' is-target':''}" data-cvtile="${b.id}" title="눌러서 넣을 칸으로 고르기"><div class="pic"><span class="cv-picks four"><button type="button" class="cv-pick" data-cvslot-act="add-pic" data-cvslot="${b.id}" title="그림 넣기 — 클립보드·파일" aria-label="그림 넣기">${ICON.pic}<small>그림</small></button><button type="button" class="cv-pick" data-cvslot-act="new-graph" data-cvslot="${b.id}" title="그래프 만들기 — 빈 좌표 평면" aria-label="그래프 만들기">${GRAPH_ICO}<small>그래프</small></button><button type="button" class="cv-pick" data-cvslot-act="to-table" data-cvslot="${b.id}" title="표 만들기" aria-label="표 만들기">${ICON.table}<small>표</small></button><button type="button" class="cv-pick" data-cvslot-act="to-box" data-cvslot="${b.id}" title="자료 상자 — 테두리 글 상자(조건·설명)" aria-label="자료 상자 만들기">${BOX_ICO}<small>자료 상자</small></button></span>${tileSel===b.id?'<span class="cv-target-tag">여기에 넣기</span>':''}${tools(b,'')}</div><div class="cap"><b>${name}</b></div></div>`;
    }).join('');
    // 칸 더하기는 하나: 빈 칸이 생기고, 그림을 가져올지 표를 만들지는 그 칸 안에서 고른다.
    // 11-15(시안 material-1115 Q1): 자료가 둘 이상(자료 묶음)이면 머리에 (가)(나) 이름표 스위치 하나 — 끄면 칸 아래 이름표가 흐려지고 조판에도 안 찍힌다.
    const g=list.length>1&&list[0].parent&&list.every(v=>v.parent===list[0].parent)?x.blocks.find(v=>v.id===list[0].parent):null,capsOn=g?.captions!==false;
    const head=g?`<div class="cv-mathead"><button type="button" class="cv-capsw${capsOn?' on':''}" data-cvcaps="${g.id}" role="switch" aria-checked="${capsOn}" title="자료 아래 (가)·(나) 이름표 — 조판에도 그대로"><i aria-hidden="true"></i>(가)(나) 이름표</button></div>`:'';
    return tiles?`${head}<div class="cv-tiles${g&&!capsOn?' caps-off':''}" style="--cv-tiles:${Math.min(list.length,3)}">${tiles}</div>`:'<div class="cv-empty-hint">자료 없음 — 왼쪽 ＋로 칸을 만듭니다</div>';
  }
  function linesHtml(b,key,ph){
    const ox=()=>'';// 11-13: 판정은 ㄱ·ㄴ·ㄷ 글자 단추(cv-tk)로 — 오른쪽 ○× 칸 없앰
    // 10-27 카드 정리(W7 안 B-2): 줄 끝 지우기 ×를 없애고 줄 맨 왼쪽 ⋮ 메뉴(위로·아래로·지우기). 근거 표시는 아래 「문항 정보」의 근거로만.
    return `<div class="rows">${b.lines.map((l,i)=>`<div class="ig${key==='bogi'&&l.truth!==undefined?(l.truth?' t-o':' t-x'):''}"><span>${key==='bogi'?`<button type="button" class="cv-tk${l.truth===true?' o':l.truth===false?' x':''}" data-cvtruth-cycle="${i}" title="눌러서 옳음 → 틀림 → 정하지 않음" aria-label="${E(l.label)} ${l.truth===true?'옳음':l.truth===false?'틀림':'정하지 않음'}">${E(l.label)}</button>`:E(l.label)}</span><textarea data-cvline="${key}" data-i="${i}" rows="1" aria-label="${E(l.label)}">${E(l.text)}</textarea>${ox(l,i)}<button type="button" class="ig-h" data-cvline-menu="${key}" data-i="${i}" aria-haspopup="menu" aria-expanded="false" title="이 줄: 위로 · 아래로 · 지우기" aria-label="${E(l.label)} 줄 메뉴">⋮</button></div>`).join('')}</div>`;
  }
  // 11-13: 줄 더하기는 맨 아래 「+ 보기 추가」 줄 대신 왼쪽 이름표 아래 ＋(자료 칸과 같은 자리).
  function lineRow(row,name,b,key,ph,tip){const full=key==='bogi'&&b.lines.length>=5,what=key==='bogi'?'보기':key==='steps'?'과정':'대화';
    const plus=`<button type="button" class="cv-plus cv-lineadd" data-cvline-add="${key}"${full?' disabled':''} title="${full?'보기는 ㅁ까지입니다':what+' 줄 추가'}" aria-label="${what} 줄 추가">${ICON.plus}</button>`;
    return row(name,linesHtml(b,key,ph),tip,'cv-linerow').replace('<div class="cv-v">',`<div class="cv-lineset">${plus}</div><div class="cv-v">`);}
  // 11-14 시안 review-1114b 3번(① A·② A): 선지 아래 흐린 점선 뒤 「해설」 칸. 머리에 정답(선지에서 자동), 한 줄 요약은 쓰면 조판에 들어간다.
  // 비어 있으면 「＋ 해설 쓰기」 한 줄만. 해설 글은 다른 칸처럼 $로 수식, 「보기 ○×·근거로 뼈대」로 줄을 만든다.
  let expOpen=!!store.get('cvExpOpen',false);
  function explanationHtml(x){const ex=explanationParts(x),has=ex.parts.some(p=>p.text.trim()||p.subs.some(v=>v.trim())),sum=String(x.explanationSummary||'').trim(),ans=Number.isInteger(x.answer)&&x.answer>=0?NUM[x.answer]:'';
    if(!has&&!sum&&!expOpen)return `<section class="cv-exp is-empty" aria-label="해설"><button type="button" class="cv-exp-add" data-cv="exp-open">＋ 해설 쓰기</button></section>`;
    // 11-14 3차 38: 해설은 늘 펼쳐 둘 필요가 없다 — 머리의 ▾로 접고 펴고, 접으면 한 줄만(상태는 기억).
    if(!expOpen){const filled=ex.parts.filter(p=>p.text.trim()||p.subs.some(v=>v.trim())).map(p=>p.key);
      return `<section class="cv-exp is-folded" aria-label="해설"><button type="button" class="cv-exp-fold" data-cv="exp-toggle" aria-expanded="false"><i aria-hidden="true">▸</i><b>해설</b>${ans?`<span class="cv-exp-ans">정답 ${ans}</span>`:''}<span class="cv-exp-peek">${sum?E(sum.slice(0,40))+' · ':''}${filled.length?`${ex.mode==='bogi'?filled.join(' '):filled.length+'문단'} 씀`:'비어 있음'}</span></button></section>`;}
    const ta=(k,v,ph)=>`<textarea rows="1" data-cvexp="${k}" placeholder="${ph}" aria-label="해설 ${k}">${E(v)}</textarea>`;
    const rows=ex.parts.map((p,i)=>`<div class="cv-exp-row"><span class="k">${E(p.key)}${ex.mode==='num'?'.':''}</span><div class="cv-exp-body">${ta(i,p.text,ex.mode==='bogi'?`보기 ${p.key} 해설`:'풀이 한 단계')}
      ${p.subs.map((v,j)=>`<div class="cv-exp-sub"><span class="k">${j+1})</span>${ta(`${i}:${j}`,v,'하위 설명')}<button type="button" class="x" data-cvexp-del="${i}:${j}" aria-label="하위 번호 지우기" title="지우기">×</button></div>`).join('')}
      <button type="button" class="cv-exp-addsub" data-cvexp-sub="${i}">＋ 하위 번호</button></div>${ex.mode==='bogi'?`<span class="ox ${p.ox||''}">${p.ox?'→ '+OX_WORD[p.ox]:''}</span>`:`<button type="button" class="x" data-cvexp-del="${i}" aria-label="문단 지우기" title="문단 지우기"${ex.parts.length<=1?' hidden':''}>×</button>`}</div>`).join('');
    return `<section class="cv-exp" aria-label="해설"><div class="cv-exp-h"><button type="button" class="cv-exp-fold" data-cv="exp-toggle" aria-expanded="true" title="해설 접기"><i aria-hidden="true">▾</i><b>해설</b></button>${ans?`<span class="cv-exp-ans">정답 ${ans}</span><span class="cv-auto">선지에서 자동</span>`:'<span class="cv-exp-ans none">정답을 고르면 여기 나옵니다</span>'}<button type="button" class="mini" data-cv="exp-skeleton" title="정답과 보기 ○×, 연결한 근거 인용문으로 해설 줄을 만듭니다">${ICON.star}보기 ○×·근거로 뼈대</button></div>
      <input class="cv-exp-sum" data-cvf="explanationSummary" value="${E(x.explanationSummary||'')}" maxlength="200" placeholder="한 줄 요약(쓰면 조판에 「핵심 —」으로 들어갑니다)" aria-label="해설 한 줄 요약">
      <div class="cv-exp-rows" data-mode="${ex.mode}">${rows}</div>${ex.mode==='num'?'<button type="button" class="cv-exp-addsub" data-cvexp-add>＋ 문단</button>':''}</section>`;}
  // 해설 칸 고치기: 칸 구조는 explanationParts가 정하고, 저장할 때 글 하나(explanation)도 같이 맞춘다.
  function expEdit(fn,{light=false,key}={}){const x=q();if(!x)return false;return api.edit(()=>{const ex=explanationParts(x);fn(ex.parts,ex);x.explanationParts=ex.parts.map(({key,text,subs})=>({key,text,subs}));x.explanation=explanationText(explanationParts(x));},light?{key,light:true}:{});}
  root.addEventListener('input',e=>{const t=e.target.closest?.('textarea[data-cvexp]');if(!t)return;t.style.height='auto';t.style.height=t.scrollHeight+'px';const [i,j]=t.dataset.cvexp.split(':').map(Number);
    expEdit(parts=>{if(!parts[i])return;if(Number.isInteger(j))parts[i].subs[j]=t.value;else parts[i].text=t.value;},{light:true,key:'exp:'+t.dataset.cvexp});});
  root.addEventListener('click',e=>{const a=e.target.closest?.('[data-cvexp-sub],[data-cvexp-add],[data-cvexp-del]');if(!a)return;e.preventDefault();
    if(a.dataset.cvexpSub!==undefined){const i=+a.dataset.cvexpSub;let n=0;expEdit(parts=>{parts[i].subs.push('');n=parts[i].subs.length-1;});setTimeout(()=>root.querySelector(`textarea[data-cvexp="${i}:${n}"]`)?.focus(),30);return;}
    if(a.dataset.cvexpAdd!==undefined){let n=0;expEdit((parts,ex)=>{parts.push({key:String(parts.length+1),text:'',subs:[]});n=parts.length-1;});setTimeout(()=>root.querySelector(`textarea[data-cvexp="${n}"]`)?.focus(),30);return;}
    const [i,j]=a.dataset.cvexpDel.split(':').map(Number);expEdit(parts=>{if(Number.isInteger(j))parts[i].subs.splice(j,1);else if(parts.length>1)parts.splice(i,1);});},true);
  function choicesHtml(x){
    if(x.type==='서술형')return `<div class="f-field"><label for="cv-model">모범 답안</label><textarea id="cv-model" data-cvf="answer" rows="3">${E(x.modelAnswer)}</textarea></div>`;
    if(x.style==='대응표'){
      // 대응표 선지: 카드에서 바로 채운다(맨 윗줄은 열 제목, 아래 다섯 줄이 ①~⑤). 열은 1~6개.
      const t=x.choiceTable;
      return `<div class="f-field"><label title="대응표 · 맨 윗줄은 열 제목, 동그라미로 정답">선지<span class="lay"><button type="button" class="link" data-cvct-col="-1" ${t.cols<=1?'disabled':''}>− 열</button><button type="button" class="link" data-cvct-col="1" ${t.cols>=6?'disabled':''}>+ 열</button></span></label>
        <table class="cv-ctable"><thead><tr><th></th>${t.cells[0].map((c,j)=>`<th><input data-cvct="0:${j}" value="${E(c.value)}" placeholder="열 ${j+1}" aria-label="열 제목 ${j+1}"></th>`).join('')}</tr></thead>
        <tbody>${t.cells.slice(1).map((row,i)=>`<tr class="${x.answer===i?'on':''}"><th><label><input type="radio" name="cv-ans" data-cvans="${i}" ${x.answer===i?'checked':''} aria-label="${NUM[i]} 정답">${NUM[i]}</label></th>${row.map((c,j)=>`<td><input data-cvct="${i+1}:${j}" value="${E(c.value)}" aria-label="${NUM[i]} ${j+1}열"></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    if(isCombo(x)){
      // 선지(시안 32): ㄱㄴㄷ 단추 줄 대신 한 줄 5칸에 바로 쓰고, 기출 통계 상위 조합을 눌러 채운다. 보기 ○×가 다 정해지면 옳은 것만 모은 조합이 정답으로 표시된다.
      const right=comboRight(x),ri=right?x.choices.findIndex(c=>normalizeCombo(c.text)===right):-1;
      const sugg=COMBO_STATS.top.map(([set,pct],k)=>`<button type="button" class="cv-sugg" data-cvcombofill="${k}" title="평가원 과학탐구 기출 〈보기〉 문항 ${COMBO_STATS.n.toLocaleString()}개 중 ${pct}%가 이 조합"><b>${set.map(v=>E(v.replace(/,\s*/g,''))).join('<i></i>')}</b><em>${Math.round(pct)}%</em></button>`).join('');
      // 맞으면 조용히(안 보임), 정답 동그라미가 어긋나거나 조합이 없을 때만 한 줄로 알린다.
      const note=right===null?'':ri>=0?`<p class="cv-autoans ${x.answer===ri?'ok':'bad'}">옳은 보기 ${E(right)} → 정답 ${NUM[ri]}${x.answer===ri?'':' (동그라미를 맞춰 주세요)'}</p>`:`<p class="cv-autoans bad">${right?`옳은 보기 조합 「${E(right)}」이 선지에 없습니다 <button type="button" class="link" data-cvcombofit>이 조합이 든 추천 조합으로 채우기</button>`:'옳은 보기가 하나도 없습니다'}</p>`;
      // 선지(10-27 D10·5-A): 번호 ①~⑤가 곧 정답 단추(라디오는 숨김), 추천 조합은 「추천 조합 보기 ▾」 안에.
      return `<div class="f-field cv-row"><label data-tip="자주 쓰는 조합은 평가원 과학탐구 기출 〈보기〉 문항 ${COMBO_STATS.n.toLocaleString()}개에서 센 비율입니다. 보기의 ○·×를 다 정하면 정답 선지가 자동으로 표시됩니다. 번호를 누르면 그 선지가 정답입니다." tabindex="0" aria-label="선지"><span class="vt">선지</span></label><div class="cv-v">
        <button type="button" class="cv-sugg-toggle" data-cv="sugg" aria-expanded="${suggOpen}">추천 조합 ${suggOpen?'접기':'보기'}<i aria-hidden="true">${suggOpen?'▴':'▾'}</i></button>
        <div class="cv-suggs"${suggOpen?'':' hidden'}><span>추천</span>${sugg}</div>
        <div class="cv-combos${x.choices.some(c=>String(c.text||'').length>=7)?' tight':''}">${x.choices.map((c,i)=>`<label class="combo-row${x.answer===i?' on':''}${ri===i?' right':''}" title="번호를 누르면 정답"><input type="radio" name="cv-ans" data-cvans="${i}" ${x.answer===i?'checked':''} aria-label="${NUM[i]} 정답"><span class="no">${NUM[i]}</span><input data-cvchoice="${i}" value="${E(c.text)}" aria-label="${NUM[i]} 조합"></label>`).join('')}</div>${note}</div></div>`;
    }
    const lay=x.choiceLayout||'';
    // 11-15: 다른 칸(지문·발문·보기)처럼 왼쪽 세로 이름 칸 + 오른쪽 내용. 배치(자동·한 줄·2열·세로)는 내용 위 오른쪽 작은 줄.
    return `<div class="f-field cv-row cv-choice"><label data-tip="값·식·낱말·문장을 한 줄씩 씁니다. 왼쪽 동그라미가 정답입니다." tabindex="0" aria-label="선지"><span class="vt">선지</span></label><div class="cv-v"><div class="cv-lay"><span class="lay">${[['','자동'],['한 줄','한 줄'],['2열','2열'],['세로','세로']].map(([v,t])=>`<button type="button" class="link" data-cvlayout="${v}" aria-pressed="${lay===v}">${t}</button>`).join('')}</span></div>
      <div class="rows">${x.choices.map((c,i)=>`<label class="ig choice-row${x.answer===i?' on':''}"><input type="radio" name="cv-ans" data-cvans="${i}" ${x.answer===i?'checked':''}><span>${NUM[i]}</span><input data-cvchoice="${i}" value="${E(c.text)}" aria-label="${NUM[i]} 선지"></label>`).join('')}</div></div></div>`;
  }
  // 단원 자동(시안 35): 성취기준 코드 → 교육과정 자료의 대단원(「과목 › 대단원」). 자료에 중단원은 없어 중단원은 선택 입력.
  let stdData=null;loadStandards().then(d=>{stdData=d;if(q()?.standardCode&&!q()?.unitLarge)render();}).catch(()=>{});
  function unitOf(code){const s=stdData?.standards?.find(v=>v.code===code),u=s&&stdData.units?.find(v=>v.unit_no===s.unit_no);return u?`${s.subject} › ${u.name}`:'';}
  const SOURCES=['자체 제작','교과서','기출 변형','기타'];
  function sourceKind(x){const s=String(x.source||'');const k=SOURCES.find(v=>s.startsWith(v));if(k)return k;const orig=(x.references||[]).find(r=>/^원본 기출 · /.test(r.label));if(orig&&(!s||orig.label.endsWith(s)))return '기출 변형';return s?'기타':'';}
  // 문항관리번호(비어 있으면 「연도-과목-번호」로 제안): 과목은 단원 앞 글자, 없으면 「과학」.
  const autoManage=x=>`${new Date().getFullYear()}-${(x.unitLarge||unitOf(x.standardCode)||'과학').split(' › ')[0].replace(/\s+/g,'').slice(0,4)}-${String(x.number||'').padStart(2,'0')}`;
  // 해설 뼈대: 정답 + 보기마다 옳음·틀림과 연결한 근거 인용문. 이미 쓴 해설이 있으면 그 아래에 붙인다.
  function explanationSkeleton(x){const lines=[];if(Number.isInteger(x.answer)&&x.choices?.[x.answer])lines.push(`정답 ${NUM[x.answer]} ${x.choices[x.answer].text||''}`.trim());
    for(const l of bogiOf(x)?.lines||[]){const r=refsOf(x,l.id)[0]?.[0];lines.push(`${l.label}. ${l.truth===true?'(옳음) ':l.truth===false?'(틀림) ':''}${r?.quote?r.quote+' — '+r.label:''}`.trimEnd());}
    return lines.join('\n');}
  // 근거 표시(시안 34): 근거가 걸린 칸 옆 🔗N(올리면 출처·인용문, 누르면 그 쪽), 옳은 보기·정답 선지에 근거가 없으면 「근거 없음」.
  const refsOf=(x,t)=>(x.references||[]).map((r,i)=>[r,i]).filter(([r])=>r.target===t);
  function evChip(x,t){const rs=refsOf(x,t);if(!rs.length)return '';
    return `<button type="button" class="ev-chip" data-cvref="${rs[0][1]}" aria-label="근거 ${rs.length}개 · 눌러서 그 쪽 열기">${ICON.link}${rs.length}<span class="ev-tip" aria-hidden="true">${rs.map(([r])=>`<b>${E(r.label)}</b>${r.quote?`<q>${E(r.quote.slice(0,160))}${r.quote.length>160?'…':''}</q>`:''}${r.note?`<small>메모: ${E(r.note)}</small>`:''}`).join('')}<em>${rs[0][0].source?.path?'눌러서 그 쪽 열기 ›':''}</em></span></button>`;}
  function evMissing(x){const out=[];(bogiOf(x)?.lines||[]).forEach(l=>{if(l.truth===true&&!refsOf(x,l.id).length)out.push('보기 '+l.label+'(옳음)');});
    if(Number.isInteger(x.answer)&&x.choices?.[x.answer]&&!refsOf(x,x.choices[x.answer].id).length)out.push('정답 '+NUM[x.answer]);return out;}
  // 보기 ○×가 모두 정해졌으면 옳은 것만 모은 조합(「ㄱ, ㄷ」), 하나라도 비었으면 null.
  // 옳은 조합이 든 추천 조합으로 선지 ①~⑤를 채우고 정답을 고른다(10-28: 새 문항은 선지가 비어 ○×를 정해도 정답이 안 떴다).
  // 추천 조합 가운데 그 조합이 든 것을 먼저 쓰고, 없으면 1순위에서 같은 글자 수 칸을 그 조합으로 바꾼다.
  function fillCombosFor(x,right){
    const keyOf=v=>[v.split(',').length,v];let set=COMBO_STATS.top.map(([v])=>v).find(v=>v.some(c=>normalizeCombo(c)===right));
    if(!set){set=[...COMBO_STATS.top[0][0]];const n=right.split(',').length,k=set.findIndex(c=>c.split(',').length===n);set[k>=0?k:set.length-1]=right;
      set.sort((a,b)=>{const [la,sa]=keyOf(normalizeCombo(a)),[lb,sb]=keyOf(normalizeCombo(b));return la-lb||sa.localeCompare(sb);});}
    x.choices.forEach((c,i)=>c.text=set[i]??'');const i=x.choices.findIndex(c=>normalizeCombo(c.text)===right);if(i>=0)x.answer=i;
  }
  function comboRight(x){const ls=bogiOf(x)?.lines||[];if(!ls.length||ls.some(l=>l.truth!==true&&l.truth!==false))return null;return normalizeCombo(ls.filter(l=>l.truth).map(l=>l.label).join(', '));}
  let shapeOpen=false;
  // 문항 정보(시험지에 안 찍히는 것): 항목별 단추를 눌러 연 것만 보인다. 연 상태는 이 기기에 남는다. 추천 조합도 접어 둔다.
  const moreOpen=new Set(store.get('cvMore',[])||[]);let suggOpen=!!store.get('cvSugg',false);
  function moreChipsHtml(x){const refs=x.references||[],cut=(s,n=10)=>{s=String(s||'').trim().replace(/\s+/g,' ');return s.length>n?s.slice(0,n)+'…':s;};
    const items=[['std','성취기준·단원',x.standardCode||cut(x.unitLarge)],['intent','출제의도',cut(x.intent)],['ev','근거',refs.length?String(refs.length):''],['src','출처',sourceKind(x)]];
    return items.map(([k,n,v])=>`<button type="button" class="cv-more-chip${v?' has':''}" data-cvmore="${k}" aria-expanded="${moreOpen.has(k)}">${n}<small>${E(v||'비어 있음')}</small></button>`).join('');}
  function relabel(blk,key){const L=['ㄱ','ㄴ','ㄷ','ㄹ','ㅁ','ㅂ','ㅅ','ㅇ'],C=['(가)','(나)','(다)','(라)','(마)','(바)','(사)','(아)'];
    if(key==='bogi')blk.lines.forEach((l,j)=>l.label=L[j]||String(j+1));else if(key==='steps')blk.lines.forEach((l,j)=>l.label=C[j]||`(${j+1})`);}
  function closeLineMenu(){root.querySelector('.ig-menu')?.remove();root.querySelectorAll('.ig-h[aria-expanded="true"]').forEach(h=>h.setAttribute('aria-expanded','false'));}
  function openLineMenu(h){const was=h.getAttribute('aria-expanded')==='true';closeLineMenu();if(was)return;
    const key=h.dataset.cvlineMenu,i=Number(h.dataset.i),n=h.closest('.rows').querySelectorAll(':scope>.ig').length;h.setAttribute('aria-expanded','true');
    h.insertAdjacentHTML('afterend',`<div class="ig-menu" role="menu"><button type="button" role="menuitem" data-cvline-move="${key}" data-i="${i}" data-dir="-1"${i===0?' disabled':''}>↑ 위로</button><button type="button" role="menuitem" data-cvline-move="${key}" data-i="${i}" data-dir="1"${i>=n-1?' disabled':''}>↓ 아래로</button><hr><button type="button" role="menuitem" class="del" data-cvline-remove="${key}" data-i="${i}">이 줄 지우기</button></div>`);
    h.nextElementSibling.querySelector('button:not(:disabled)')?.focus({preventScroll:true});}
  function shapeHtml(x){
    const f=formOf(x),st=STRUCTS[x.structure]?x.structure:null;
    const menu=shapeOpen?`<div class="cv-shape-menu" role="menu" aria-label="유형 바꾸기"><div class="m-head">유형 <span>보기·선지 칸만 바뀌고 쓴 글은 남습니다</span></div>${Object.entries(FORMS).map(([k,v])=>`<button type="button" role="menuitemradio" aria-checked="${k===f}" data-cvform="${k}">${shapeIco(k)}<span class="n">${E(v.name)}</span><span class="d">${E(v.desc)}</span>${k===f?CHECK:''}</button>`).join('')}<div class="m-sep" role="separator"></div><button type="button" role="menuitem" class="m-reshape" data-cvreshape><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 10v10"/></svg><span class="n">자료 구조·학교 틀 바꾸기…</span><span class="d">같은 모양 기출 통계를 보며 고르기 · 쓴 글·자료는 새 칸으로 옮김</span></button></div>`:'';
    return `<div class="cv-shape-wrap"><button type="button" class="cv-shape" data-cv="shape" aria-haspopup="menu" aria-expanded="${shapeOpen}" title="문항 틀 · 눌러서 유형·자료 구조·학교 틀 바꾸기">${shapeIco(f)}<b>${E(FORMS[f].name)}</b>${st?`<span class="st">${E(STRUCT_SHORT[st])}</span>`:''}${CHEV}</button>${menu}</div>`;
  }
  function setShape(open){if(shapeOpen===open)return;shapeOpen=open;const w=root.querySelector('.cv-shape-wrap'),x=q();if(w&&x)w.outerHTML=shapeHtml(x);if(open)fitShapeMenu();}
  // 좁은 카드 칸에서 메뉴가 칸 밖으로 나가 잘리지 않게: 칸 폭에 맞추고, 넘치면 왼쪽으로 당긴다.
  function fitShapeMenu(){const m=root.querySelector('.cv-shape-menu'),col=root.querySelector('.cv-writer')?.getBoundingClientRect();if(!m||!col)return;
    const room=col.width-16;if(m.offsetWidth>room)m.style.width=room+'px';
    const r=m.getBoundingClientRect(),over=r.right-(col.right-8);if(over>0)m.style.left=-Math.min(over,r.left-(col.left+8))+'px';}
  // 문항 카드(시안 32): 엑셀처럼 왼쪽 이름표 칸 + 오른쪽 내용, 안내 글은 ? 도움말 안, 입력칸은 내용 높이만큼, 배점은 맨 위(설계할 때 정함).
  const help=(t,l='도움말')=>`<button type="button" class="help" aria-label="${E(l)}" data-tip="${E(t)}">?</button>`;
  // 11-15: 둘째 이후 글(상자 안 「조건」 글 등)도 카드에 줄로 보인다 — 전에는 첫 지문만 그려, 조판에는 있는데 카드에는 없는 자료처럼 보였다.
  function extraTextRows(x,row){const texts=x.blocks.filter(b=>b.kind==='text'&&!b.box).slice(1);if(!texts.length)return '';
    return texts.map(b=>{const g=b.parent&&x.blocks.find(v=>v.id===b.parent),boxed=!!g&&(g.boxed===true||g.boxed===undefined&&g.label==='실험');
      // 11-15 사용자: 문항에 「조건」 같은 칸은 없다 — 상자 안 글도 지문이다. 칸 이름은 늘 「지문」, 상자면 테두리와 「상자」 표시(상자 제목이 있으면 함께).
      // (b.label 「조건」은 틀(설명·조건 상자)이 붙인 안쪽 이름이라 시험지에 찍히지 않는다.)
      const name='지문',tag=boxed?(String(g.label||'').trim()?`상자 · ${E(g.label)}`:'상자'):'';
      return row(name,`<div class="cv-xtext${boxed?' boxed':''}">${tag?`<span class="cv-xtag">${tag}</span>`:''}<textarea data-cvblock="${b.id}" rows="1" aria-label="${E(name)}">${E(b.text||'')}</textarea></div>`,boxed?'상자 안에 찍히는 글입니다. 여기서 바로 고칩니다.':'첫 지문 다음에 오는 글입니다. 여기서 바로 고칩니다.');}).join('');}
  function formHtml(x){
    const bogi=bogiOf(x),steps=x.blocks.find(b=>b.kind==='steps'),talk=x.blocks.find(b=>b.kind==='dialogue');
    const passages=x.blocks.filter(b=>b.kind==='text'&&!b.box);
    const {items,done}=completeness(x);
    // 이름표(시안 33): 두 글자는 세로로(지/문), 네 글자는 두 글자씩 두 줄(성취/기준). 안내는 이름표에 마우스를 올리면.
    const tag=n=>{const t=n.replace(/\s+/g,'');return t.length<=2?`<span class="vt">${E(t)}</span>`:`<span class="hz">${E(t.slice(0,2))}<br>${E(t.slice(2))}</span>`;};
    const row=(name,body,tip='',cls='',target='')=>`<div class="f-field cv-row${cls?' '+cls:''}"><label${tip?` data-tip="${E(tip)}" tabindex="0"`:''} aria-label="${E(name)}">${tag(name)}${target?evChip(x,target):''}</label><div class="cv-v">${body}</div></div>`;
    const missing=evMissing(x),refs=x.references||[];
    const evTable=refs.length||missing.length?`<table class="cv-evtab">${refs.map((r,i)=>`<tr data-cvrefrow="${i}"><td class="who"><span>${E(evTargetName(x,r.target))}</span></td><td class="src">${r.source?.path?`<button type="button" class="link" data-cvref="${i}" title="그 쪽 열기">${E(r.label)}</button>`:E(r.label)}</td><td class="q">${r.quote?`<q>${E(r.quote.slice(0,200))}${r.quote.length>200?'…':''}</q>`:'<span class="ph">쪽 전체</span>'}${r.note?`<small>${E(r.note)}</small>`:''}</td><td class="x"><button type="button" class="lp-ref-x" data-cvrefdel="${i}" title="이 근거 지우기" aria-label="이 근거 지우기">×</button></td></tr>`).join('')}${missing.length?`<tr class="miss"><td class="who">빠진 곳</td><td colspan="3">${E(missing.join(' · '))} — 교과서·기출 쪽에서 글을 끌어 고르면 채워집니다</td></tr>`:''}</table>`:'<span class="ph">아직 없음 · 교과서·기출 쪽에서 글을 끌어 고르거나, 크게 보기에서 「근거로 연결」</span>';
    // 10-27 카드 정리(W8): 위는 시험지에 찍히는 것만(번호·유형·배점·단계 한 줄 / 지문~선지), 찍히지 않는 것은 아래 「문항 정보」에서 눌러 연다.
    const free=x.points!=null&&x.points!==''&&![2,3].includes(Number(x.points));
    const more=(k,body)=>`<div class="cv-more-g" data-more="${k}"${moreOpen.has(k)?'':' hidden'}>${body}</div>`;
    return `<div class="cv-writer"><div class="w-head"><span class="qno">${x.number?E(x.number)+'번':'번호 없음'} 문항</span><input class="cv-qname" data-cvf="name" value="${E(x.name||'')}" maxlength="240" placeholder="문항 이름 (예: 자기장 세기 비교)" aria-label="문항 이름" title="목록·경로에 이 이름이 먼저 보입니다(시험지에는 찍히지 않음)">
        ${shapeHtml(x)}
        <span class="cv-pts" role="group" aria-label="배점">${[2,3].map(n=>`<button type="button" data-cvpoints="${n}" aria-pressed="${Number(x.points)===n}">${n}점</button>`).join('')}<label class="cv-ptsfree${free?' on':''}" title="2점·3점이 아니면 직접 적기 (예: 4, 2.5)"><input data-cvf="points" inputmode="decimal" value="${free?E(x.points):''}" placeholder="자유" aria-label="배점 직접 입력"${free?` style="width:${String(x.points).length+.6}ch"`:''}><span>점</span></label></span>
        <span class="sp"></span>
        <div class="stage" role="group" aria-label="문항 단계">${Object.entries(WORKFLOWS).map(([k,v])=>`<button type="button" data-cvstage="${k}" aria-pressed="${workflowOf(x)===k}" title="${v}"><i class="dot st-${k}"></i>${v}</button>`).join('')}</div></div>
      <form class="sheet-form cv-grid" onsubmit="return false">
        <section class="f-sec" aria-label="문항 내용">
          ${row('지문',`<textarea id="cv-passage" data-cvf="passage" rows="1" aria-label="지문">${E(passages[0]?.text||'')}</textarea>`,'자료 앞에 오는 설명 글입니다. 없으면 비워 둡니다.')}
          ${row('자료',slotsHtml(x),'그림은 5E에서 잘라 가져오고, 표는 칸 수를 정해 만듭니다. 칸에 마우스를 올리면 바꾸기·지우기 단추가 보입니다. 이름표 아래 단추로 위치(글 아래·글 옆)·배열(가로·세로)을 바꾸고, ＋로 칸을 더합니다(3개까지).','cv-matrow').replace('<div class="cv-v">',matSet(x)+'<div class="cv-v">')}
          ${extraTextRows(x,row)}
          ${steps?lineRow(row,'실험과정',steps,'steps','과정을 입력하세요','(가)·(나)는 자동으로 붙습니다.'):''}
          ${talk?lineRow(row,'대화',talk,'dialogue','말을 입력하세요','이름 칸에 학생 이름, 오른쪽에 말'):''}
          ${row('발문',`<textarea id="cv-ask" data-cvf="ask" rows="1" aria-label="발문">${E(x.ask)}</textarea>`,'학생에게 묻는 문장')}
          ${isCombo(x)||bogi?(bogi?lineRow(row,'보기',bogi,'bogi','보기 내용',isCombo(x)?'ㄱ·ㄴ·ㄷ은 자동으로 붙습니다. 오른쪽 ○(옳음)·×(틀림)를 정하면 정답 선지가 자동으로 표시됩니다. 줄 왼쪽 ⋮로 위로·아래로·지우기.':'합답형이 아니지만 한글에 찍히는 보기입니다(엑셀에서 유형만 바꾼 경우). 필요 없으면 줄 왼쪽 ⋮에서 지우세요.'):row('보기','<button type="button" class="btn" data-cvline-add="bogi">+ 보기 만들기</button>',isCombo(x)?'ㄱ·ㄴ·ㄷ은 자동으로 붙습니다. 오른쪽 ○(옳음)·×(틀림)를 정하면 정답 선지가 자동으로 표시됩니다. 줄 왼쪽 ⋮로 위로·아래로·지우기.':'합답형이 아니지만 한글에 찍히는 보기입니다(엑셀에서 유형만 바꾼 경우). 필요 없으면 줄 왼쪽 ⋮에서 지우세요.')):''}
          ${choicesHtml(x)}
        </section>
        ${explanationHtml(x)}
        <div class="cv-more"><div class="cv-more-h">문항 정보 <span>시험지에는 찍히지 않습니다</span></div><div class="cv-more-chips">${moreChipsHtml(x)}</div>
        <section class="f-sec plan cv-more-rows" aria-label="문항 정보">
          ${more('std',row('성취기준',`<div class="pick">${x.standardCode?`<b>${E(x.standardCode)}</b>`:'<span class="ph">고르지 않음</span>'}<button type="button" class="link" data-cv="open-standards">${x.standardCode?'바꾸기':'찾기'}</button></div>`,'왼쪽 참고 자료 칸을 「성취기준·교육과정」으로 바꿔 골라 연결합니다. 「찾기」를 눌러도 열립니다.')+row('단원',(()=>{const auto=unitOf(x.standardCode);return `<div class="cv-unit">${!x.unitLarge&&auto?`<span class="cv-auto">성취기준에서 자동</span><b>${E(auto)}</b><button type="button" class="link" data-cvunit="${E(auto)}">넣기</button>`:`<input data-cvf="unitLarge" value="${E(x.unitLarge||'')}" placeholder="${auto?E(auto):'대단원 (성취기준을 고르면 자동)'}" aria-label="대단원">`}<input class="cv-mid" data-cvf="unitMiddle" value="${E(x.unitMiddle||'')}" placeholder="중단원(선택)" aria-label="중단원"></div>`;})(),'성취기준을 고르면 교육과정 자료의 「과목 › 대단원」이 채워집니다. 중단원은 필요하면 적습니다.'))}
          ${more('intent',row('출제의도',`<textarea id="cv-intent" data-cvf="intent" rows="1" aria-label="출제의도">${E(x.intent)}</textarea>`,'평가할 개념과 학생이 할 일을 한 줄로 적습니다. 예: 물질대사와 에너지 전환을 연결해 판단'))}
          ${more('ev',row('근거',evTable,'이 문항의 근거: 교과서·기출 쪽에서 글을 끌어 고르거나 「이 쪽을 근거로」, 기출 크게 보기의 「근거로 연결」. 줄을 누르면 그 쪽이 열립니다. 한글 조판에는 찍히지 않습니다.','cv-evrow'))}
          ${more('src',row('출처',(()=>{const k=sourceKind(x),orig=(x.references||[]).find(r=>/^원본 기출 · /.test(r.label)),books=[...new Set((x.references||[]).filter(r=>r.source?.kind==='textbook').map(r=>r.label))];
            const note=k==='기출 변형'?(String(x.source).replace(/^기출 변형\s*·?\s*/,'')||orig?.label.replace(/^원본 기출 · /,'')||''):k==='교과서'?(String(x.source).replace(/^교과서\s*·?\s*/,'')||books.join(' · ')):'';
            return `<div class="cv-src"><span class="cv-pts cv-srcseg" role="group" aria-label="출처">${SOURCES.map(v=>`<button type="button" data-cvsource="${v}" aria-pressed="${k===v}">${v}</button>`).join('')}</span>${k==='기타'?`<input data-cvf="source" value="${E(x.source)}" placeholder="출처 직접 입력" aria-label="출처">`:note?`<span class="cv-srcnote">${!String(x.source).includes(note)?'<span class="cv-auto">자동</span>':''}${E(note)}</span>`:''}</div>`;})(),'자체 제작·교과서·기출 변형·기타. 「변형」으로 가져온 문항은 원본 기출이, 교과서는 연결한 근거 쪽이 자동으로 적힙니다.')+`<div class="cv-meta">관리번호 <input data-cvf="managementId" value="${E(x.managementId||'')}" placeholder="${E(autoManage(x))}" aria-label="문항관리번호"></div>`)}
        </section></div>
        <footer class="f-foot"><div class="checks" id="cv-checks">${checksHtml(items)}</div><span class="sp"></span><button type="button" class="btn go" data-cv="review" ${done?'':'title="발문·자료·보기·선지·정답을 채우면 검토가 정확해집니다"'}>${ICON.star}AI 검토 요청</button></footer>
      </form></div>`;
  }
  const checksHtml=items=>items.map(([k,ok,n])=>`<span class="${ok?'ok':''}">${ok?'✓ ':''}${k}${n&&!ok?` ${n}`:''}</span>`).join('');
  // 라이브러리 칸(시안 library-one-row.html): 머리 한 줄 = [검색 범위 ▾][검색창][상세검색][5E 라이브러리][근거 N], 높이 44로 가운데·오른쪽 머리 줄과 일직선.
  // 검색창·상세검색 안 내용은 범위마다 다르다(기출: 색인 조각·과목/단원/연도, 교과서: 쪽 번호·책, 기준·자료: 아래 자료 열람의 검색으로 보냄).
  function libHtml(){
    const x=q(),refs=x?.references||[],docked=['standards','references'].includes(panels.tab);
    // 범위 목록 맨 아래 「5E 라이브러리에서 가져오기…」: 어디서 찾을지 고르는 자리와 한곳에(머리 줄의 같은 모양 아이콘 두 개를 없앰).
    // 고르기 칸은 고른 이름 폭만큼만(10-27: 「기출문제」 뒤 빈 자리 없애기). 글자 하나 ≈ 1em.
    const scopeName=(TABS.find(([k])=>k===panels.tab)||TABS[0])[1];
    const scope=`<select class="lp-scope" data-cvscope aria-label="검색 범위" style="width:calc(${[...scopeName].length}em + 26px)">${TABS.map(([k,t])=>`<option value="${k}"${panels.tab===k?' selected':''}>${t}</option>`).join('')}<option disabled>──────────</option><option value="__lib">5E 라이브러리에서 가져오기…</option></select>`;
    const unit=panels.tab==='past'?['pastview',pastFilter.view==='page','문항별로 보기','시험지 쪽으로 보기']:panels.tab==='textbooks'?['bookview',pastFilter.bookview==='page','쪽 목록','한 쪽 크게 보기']:null;
    const seg=panels.tab==='past'?`<span class="lp-seg lp-headseg" role="group" aria-label="보기 단위">${[['q',ICON.grid,'문항별로 보기'],['one',ICON.card,'한 문항씩 크게 보기'],['page',ICON.page,'시험지 쪽으로 보기']].map(([v,ic,t])=>`<button type="button" data-cvpastview="${v}" aria-pressed="${(pastFilter.view||'q')===v}" title="${t}" aria-label="${t}">${ic}</button>`).join('')}</span>`:unit?`<span class="lp-seg lp-headseg" role="group" aria-label="보기 단위"><button type="button" data-cv${unit[0]}="q" aria-pressed="${!unit[1]}" title="${unit[2]}" aria-label="${unit[2]}">${ICON.grid}</button><button type="button" data-cv${unit[0]}="page" aria-pressed="${unit[1]}" title="${unit[3]}" aria-label="${unit[3]}">${ICON.page}</button></span>`:'';
    const linked='';// 근거는 문항 카드 맨 아래 「근거」 표로 옮겼다(시안 34).
    const search=docked?`<label class="lp-search">${ICON.search}<input data-cvsrc value="${E(root.querySelector('#source-search')?.value||document.querySelector('#source-search')?.value||'')}" placeholder="${panels.tab==='standards'?'코드·핵심어':'자료 이름·본문'}" aria-label="검색"></label>`:'';
    return `<aside class="cv-lib cv-left"${panels.lib?'':' hidden'} aria-label="참고 자료"><div class="lp-one">${scope}<div class="lp-slot" data-cvslot="search">${search}</div>
      ${docked||panels.tab==='textbooks'?'':`<button type="button" class="lp-adv" data-cvadv aria-expanded="${pastAdvOpen}" title="조건으로 거르기 — 과목·단원·연도" aria-label="조건으로 거르기">${ICON.sliders}<i data-cvslot="advn" hidden></i></button>`}${seg}</div>
      <div class="lp-adv-pop" data-cvslot="adv"${pastAdvOpen&&!docked?'':' hidden'}></div>
      <div class="lp-body" data-cvbody="past" ${['past','textbooks'].includes(panels.tab)?'':'hidden'}></div>
      <div class="lp-body lp-docked" data-cvbody="docked" ${docked?'':'hidden'}></div>
      ${linked}</aside>`;
  }
  const unseenAi=x=>{const seen=store.get('aiSeen:'+x.id,0);return (x.reviews||[]).slice(seen).filter(m=>m.role==='ai').length;};
  function rightHtml(){
    const x=q(),badge=x&&panels.right!=='ai'?unseenAi(x):0;
    return `<aside class="cv-right"${panels.rightOpen?'':' hidden'} aria-label="AI · 조판"><div class="cv-ph">${paneRole('ai','AI · 조판')}<div class="seg cv-rseg" role="group" aria-label="오른쪽 칸"><button type="button" data-cvright="paper" aria-pressed="${panels.right==='paper'}">${ICON.page}미리보기</button><button type="button" data-cvright="ai" aria-pressed="${panels.right==='ai'}">${ICON.star}AI${badge?`<i class="badge">${badge}</i>`:''}</button></div><span class="sp"></span>${panels.right==='paper'&&x?`<span class="pane-acts"><button type="button" class="pane-act" data-cv="hwp-download" title="편집 가능한 HWPX 내려받기">HWPX</button><button type="button" class="pane-act go" data-cv="hwp-save" title="이 문항의 조판 저장">조판 저장</button></span>`:''}</div>
      <div class="cv-rbody" data-cvbody="paper" ${panels.right==='paper'?'':'hidden'}>${sheetView()?`<div class="typeset-view-controls cv-pgbar">${scopeHtml()}</div><div class="cv-page" id="cv-page"><p class="pv-empty">쪽을 그리는 중…</p></div>`:`<div class="cv-hwp" id="cv-hwp">${x?'':'<p class="pv-empty">문항을 고르면 한글 조판이 보입니다.</p>'}</div>`}</div>
      <div class="cv-rbody ai-body" data-cvbody="ai" ${panels.right==='ai'?'':'hidden'}></div></aside>`;
  }
  // 세 칸의 머리 줄은 맨 앞에 칸 이름(참고 자료 · 문항 카드 · AI · 조판)을 같은 모양으로 둔다. 좌우 칸을 닫는 단추는 그 칸 머리 줄의
  // 바깥쪽 끝에 있고, 닫힌 칸은 화면 가장자리 세로 띠(railHtml)로 남아 누르면 다시 열린다.
  // 오른쪽 칸 이름 아이콘은 AI 탭(☆)과 겹치지 않게 「문서 + 반짝」 모양을 따로 쓴다.
  const PANE_ICON={lib:ICON.lib,card:ICON.card,ai:'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/><path d="M10 11.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/></svg>'};
  const paneRole=(k,name)=>`<span class="pane-role" title="${name}">${PANE_ICON[k]}<span>${name}</span></span>`;
  const railHtml=(side,name)=>`<button type="button" class="pane-rail ${side}" data-cv="${side==='left'?'toggle-lib':'toggle-right'}" aria-pressed="false" title="${name} 열기" aria-label="${name} 열기">${side==='left'?ICON.panelL:ICON.panelR}<span>${name}</span></button>`;
  // 가운데 머리줄: 칸 이름, 번호 탭. 「이 문항 | 시험지 전체」 전환은 오른쪽 조판 칸에서 한다(10-22 안 B).
  // 11-12 칸 구조(시안 exam-panes-1112): 문항 카드 머리 = 이름 · 조판 켜고 끄기(아이콘) · (판이 열려 있으면) 카드 접기 · 닫기. 번호 줄은 두지 않는다(다른 문항은 「출제 중」 목록에서).
  // 11-13 밤(시안 exam-fixes-1113 B ①): 조판 단추는 칸 그림 대신 쪽 그림 + 「조판」 글자. 켜지면 눌린 회색.
  const TS_ICO=()=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>`;
  const FOLD_ICO='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M15 4.5v15M10 9.5l2.5 2.5L10 14.5"/></svg>';
  function barHtml(){const dis=!!(bench.board&&!bench.bfold),on=tsOn(),x=bench.card?q():null;
    // 11-15(시안 regap-1115 B): 「✓ 저장하고 시험지로」(시험지에서 연 카드) · 「✓ 저장하고 닫기」(그 밖) — 지금 내용을 저장으로 확정하고 돌아간다(⌘Enter).
    const back=x?api.saveBackLabel?.(x):'',mk=IS_MAC?'⌘':'Ctrl';
    return `<div class="cv-bar">${paneRole('card','문항 카드')}<span class="sp"></span>${back?`<button type="button" class="cv-savebtn" data-cv="save-back" title="고친 내용을 저장하고 ${back==='저장하고 시험지로'?'시험지의 이 문항 자리로 돌아갑니다':'카드를 닫습니다'} (${mk}Enter)"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>${back}</span></button>`:''}<button type="button" class="cv-headbtn cv-tsbtn${on?' on':''}" data-cv="toggle-right" aria-pressed="${on}"${dis?' disabled':''} title="${dis?'아이디어 판과 나란히 쓸 때는 조판 미리보기가 카드 뒤에 접혀 있습니다':on?'조판 미리보기 접기':'조판 미리보기 열기 — 시험지에 찍힐 모양·자간·문단 간격'}" aria-label="조판 미리보기 켜고 끄기">${TS_ICO()}<span>조판</span></button>${dis?`<button type="button" class="cv-headbtn" data-cv="card-fold" title="문항 카드 접기 (판을 넓게)" aria-label="문항 카드 접기">${FOLD_ICO}</button>`:''}<button type="button" class="cv-headbtn" data-cv="card-close" title="문항 카드 닫기" aria-label="문항 카드 닫기">${ICON.close}</button></div>`;
  }
  // 시험지 전체 보기: 조판 칸(미리보기)이 열려 있을 때만. 그때 가운데 문항 카드는 세로 띠로 접히고 조판 칸이 그 자리까지 넓어진다.
  // 11-13 밤: 조판 미리보기는 문항 카드에 딸린 서랍 — 라이브러리·판이 열려 있으면 카드 뒤에 접혀 있다(열어 둔 것은 기억).
  // 11-14: 라이브러리·문항 카드·조판은 함께 볼 수 있다(예전: 조판을 열면 라이브러리를 접음).
  const tsOn=()=>panels.rightOpen&&!(bench.board&&!bench.bfold);
  function openTs(){panels.rightOpen=true;store.set('rightOpen',true);}
  const sheetView=()=>panels.view==='page'&&panels.rightOpen&&panels.right==='paper'&&!!q();
  const scopeHtml=()=>`<span class="ts-scope" role="group" aria-label="조판 보기"><button type="button" data-cvview="card" aria-pressed="${!sheetView()}">이 문항</button><button type="button" data-cvview="page" aria-pressed="${sheetView()}">시험지 전체</button></span>`;
  const splitHtml=k=>`<div class="cv-split" data-cvsplit="${k}" role="separator" aria-orientation="vertical" title="끌어서 폭 바꾸기 · 두 번 누르면 기본 폭"></div>`;
  // 기본 폭(11-05 사용자 확정): 참고 자료 34% · 문항 카드 35% · 미리보기 31%(칸 사이 틈을 뺀 너비 기준). 끈 폭은 기억한다.
  function widths(){const cs=getComputedStyle(root),gut=parseFloat(cs.getPropertyValue('--cv-gutter'))||8,w=(root.clientWidth||1440)-parseFloat(cs.paddingLeft||0)-parseFloat(cs.paddingRight||0)-2*gut;
    return {lw:store.get('lw',Math.round(Math.min(1100,Math.max(300,w*0.34)))),rw:store.get('rw',Math.round(Math.min(1000,Math.max(340,w*0.31))))};}
  // 창이 좁아지면 가운데 칸 최소 폭(300)을 남기도록 양쪽 칸을 비율대로 줄인다(저장한 폭은 그대로, 창이 넓어지면 되돌아감).
  // 칸 폭을 열 때 한 번만 정해, 넓은 창에서 연 뒤 창을 줄이면 오른쪽 칸이 창 밖으로 밀려 잘렸다.
  function applyWidths(){let {lw,rw}=widths();const rOpen=tsOn();const cs=getComputedStyle(root),gut=parseFloat(cs.getPropertyValue('--cv-gutter'))||8;
    const room=root.clientWidth-parseFloat(cs.paddingLeft||0)-parseFloat(cs.paddingRight||0)-gut*((panels.lib?1:0)+(rOpen?1:0))-300,l=panels.lib?lw:0,r=rOpen?rw:0;
    if(room>0&&l+r>room){const k=room/(l+r);if(panels.lib)lw=Math.max(240,Math.round(lw*k));if(rOpen)rw=Math.max(300,Math.round(rw*k));}
    // 한쪽 칸을 접으면 남은 두 칸이 비워진 자리를 지금 비율 그대로 나눠 갖는다(저장한 폭은 세 칸이 다 열렸을 때의 기준값).
    scaleL=scaleR=1;
    if(panels.lib!==rOpen){const inner=root.clientWidth-parseFloat(cs.paddingLeft||0)-parseFloat(cs.paddingRight||0),rail=30+gut,c0=Math.max(300,inner-2*gut-lw-rw),avail=inner-gut-rail;
      if(rOpen){const n=Math.max(300,Math.round(avail*rw/(c0+rw)));scaleR=rw/n;rw=n;}else{const n=Math.max(240,Math.round(avail*lw/(c0+lw)));scaleL=lw/n;lw=n;}}
    root.style.setProperty('--cv-lw',lw+'px');root.style.setProperty('--cv-rw',rw+'px');}
  let scaleL=1,scaleR=1;
  // 카드 전체 다시 그리기(탭 전환·AI 그림 도착·진행 메시지)가 입력 중인 칸의 초점과 커서를 날렸다(M18). 같은 문항이면 되돌린다.
  const FOCUS_KEYS=['cvf','cvline','i','cvchoice','cvct'];
  // AI 입력창 초안은 문항마다 따로 둔다. 예전에는 카드를 다시 그릴 때마다 새 입력창이 비어 초안이 지워졌다(M18).
  const aiDrafts=new Map();
  function focusKey(n){n=mathFields?.fieldOf(n)||n;if(!n||!root.contains(n)||!n.matches?.('input,textarea'))return null;if(n.id)return {sel:'#'+CSS.escape(n.id)};
    const attrs=FOCUS_KEYS.filter(k=>n.dataset[k]!==undefined).map(k=>`[data-${k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())}="${CSS.escape(n.dataset[k])}"]`);return attrs.length?{sel:n.tagName.toLowerCase()+attrs.join('')}:null;}
  // 11-13 밤(시안 exam-panes-motion-1113): 칸 움직임. 칸 안은 마지막 모습으로 한 번 그려 두고 위치(transform)·가림(clip)만 한 곡선으로 움직인다
  // — 움직이는 동안 다시 배치(줄바꿈)가 없어 버벅이지 않는다. 남는 칸은 지금 자리에서 새 자리로 미끄러지고, 새 칸은 바깥(왼쪽 칸은 왼쪽, 오른쪽 칸은 오른쪽)에서,
  // 조판 미리보기는 카드 뒤에서 나온다. 사라지는 칸은 그 자리에 남겨(잔상) 같은 길로 나간다. 문항 카드 ↔ 접힌 띠는 한 칸이 줄고 펴지는 것으로 본다.
  // 조판 미리보기 층(한글 엔진, 칸 밖에 떠 있음)도 같은 곡선으로 따라가고 카드 뒤에 있는 만큼 가린다.
  const PANE_EASE='cubic-bezier(.32,.72,0,1)',PANE_MS=340;
  const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paneRun=null,hwpFrozen=false;
  // 떼어 낸 창(pane-detach)으로 옮긴 칸은 세지 않는다 — 다른 창 좌표가 섞여 붙일 때 카드가 엉뚱한 자리에서 미끄러져 들어왔다(11-14).
  function paneWidths(){const m={};root.querySelectorAll(':scope>[data-pane]').forEach(n=>{if(n.ownerDocument!==document||n.parentElement!==root)return;const r=n.getBoundingClientRect();m[n.dataset.pane]={x:r.left,w:r.width,y:r.top,h:r.height,node:n,kids:[...n.children].map(c=>{const q=c.getBoundingClientRect();return {w:q.width,h:q.height};}),bg:paneFill(n)};});return m;}
  // 칸 바탕을 안 칸들(머리 줄·흰 면)의 색 띠로 칠해 둔다 — 움직이는 동안 안 내용은 마지막 폭이라, 가림 안쪽에 남는 자리가 검게 비어 보였다(11-14 ②).
  function paneFill(n){const R=n.getBoundingClientRect(),own=getComputedStyle(n).backgroundColor,clear=c=>!c||c==='transparent'||/rgba\([^)]*,\s*0\)$/.test(c),stops=[];
    for(const c of n.children){const q=c.getBoundingClientRect(),bg=getComputedStyle(c).backgroundColor;if(q.height<1||clear(bg))continue;stops.push(`transparent ${q.top-R.top}px`,`${bg} ${q.top-R.top}px`,`${bg} ${q.bottom-R.top}px`,`transparent ${q.bottom-R.top}px`);}
    return stops.length?`linear-gradient(to bottom,${stops.join(',')}),${clear(own)?'transparent':own}`:'';}
  function finishPanes(){const r=paneRun;if(!r)return;paneRun=null;clearTimeout(r.timer);r.done();}
  window.__fiveEPaneAnim={widths:()=>paneWidths(),animate:before=>animateFrom(before)};
  function animateFrom(before,opt={}){
    if(!Object.keys(before).length||root.hidden||root.closest('[hidden]')||reduceMotion())return false;

    const now=paneWidths(),names=Object.keys(now),leaving=Object.keys(before).filter(k=>!now[k]);
    if(!leaving.length&&names.every(k=>before[k]&&Math.abs(before[k].x-now[k].x)<1&&Math.abs(before[k].w-now[k].w)<1))return false;
    const R=root.getBoundingClientRect(),gut=parseFloat(getComputedStyle(root).getPropertyValue('--cv-gutter'))||8;
    const c0=before.card||null,c1=now.card||null,Z={lib:1,board:1,ts:2,card:3,rail:3,brail:3},PAIR={card:'rail',rail:'card',board:'brail',brail:'board'},RAIL={rail:1,brail:1};
    // 떼어 둔 칸을 다시 붙일 때(pane-detach): 양옆 칸이 벌어지고 그 사이로 카드가 들어온다 — 평소보다 길고 끝이 느린 곡선.
    const merging=performance.now()-(window.__fiveEPaneMerge||0)<800;if(merging)window.__fiveEPaneMerge=0;
    const o={duration:merging?480:PANE_MS,easing:merging?'cubic-bezier(.22,.75,.2,1)':PANE_EASE,fill:'both'},anims=[],undo=[];let tsF=null,tsT=null,tsPush=null;
    // 판 화면 칸 규칙(idea-board.css)이 flex·width를 !important로 정해 두어, 그냥 넣은 폭이 무시되고 새로 들어오는 라이브러리 칸이 폭 0으로 안 보였다(11-14) — 모두 important로 넣는다.
    const place=(n,box,z)=>{const prev=n.getAttribute('style');for(const [k,v] of Object.entries({position:'absolute',left:(box.x-R.left)+'px',top:(box.y-R.top)+'px',width:box.w+'px',height:box.h+'px',margin:'0',flex:'none','z-index':String(z),'max-width':'none','min-width':'0'}))n.style.setProperty(k,v,'important');
      undo.push(()=>{if(prev==null)n.removeAttribute('style');else n.setAttribute('style',prev);});};
    // 안 칸은 폭과 높이를 모두 잰 값으로 묶는다 — 폭만 묶고 flex를 끄면 흰 면이 내용 높이로 줄었다가 끝에 툭 늘어났다(11-14 ①).
    const lockKids=(n,ws)=>[...n.children].forEach((c,i)=>{const w=ws?.[i]?.w,h=ws?.[i]?.h;if(!(w>0))return;const prev=c.getAttribute('style');c.style.setProperty('width',w+'px','important');if(h>0)c.style.setProperty('height',h+'px','important');c.style.setProperty('flex','none','important');c.style.setProperty('max-width','none','important');c.style.setProperty('min-width','0','important');
      undo.push(()=>{if(prev==null)c.removeAttribute('style');else c.setAttribute('style',prev);});});
    // f(시작 상자)→t(마지막 상자): 상자는 둘을 다 덮게 두고 보이는 폭은 가림으로, 안 내용(폭 cw)은 덜 움직이는 쪽 가장자리에 붙여 위치로 옮긴다.
    function slide(n,f,t,z,{cw=t.w,fade,push}={}){const L=Math.min(f.x,t.x),Rr=Math.max(f.x+f.w,t.x+t.w),anchorL=push?push==='left':Math.abs(t.x-f.x)<=Math.abs(t.x+t.w-f.x-f.w),rad=getComputedStyle(n).borderTopLeftRadius||'0px';
      place(n,{x:L,y:t.y,w:Rr-L,h:t.h},z);const fill=t.bg||f.bg;if(fill)n.style.background=fill;
      anims.push(n.animate([{clipPath:`inset(0 ${Rr-f.x-f.w}px 0 ${f.x-L}px round ${rad})`},{clipPath:`inset(0 ${Rr-t.x-t.w}px 0 ${t.x-L}px round ${rad})`}],o));
      const k0=(anchorL?f.x:f.x+f.w-cw)-L,k1=(anchorL?t.x:t.x+t.w-cw)-L;
      for(const c of n.children)anims.push(c.animate([{transform:`translateX(${k0}px)`},{transform:`translateX(${k1}px)`}],o));
      if(fade)anims.push(n.animate(fade,o));}
    // 1) 모든 칸의 마지막 자리·안 폭을 잰 값으로 고정(하나를 띄우면 다른 칸 흐름이 바뀌므로 먼저 다 잰 값을 쓴다)
    for(const k of names){const t=now[k],n=t.node,f=before[k],z=Z[k]||1;
      // 11-14 사용자(설치판 녹화): 카드 글이 누르는 순간 마지막 폭으로 바뀌고 한쪽에 붙어, 반대쪽에 빈 흰 여백이 생겼다 사라졌다.
      // 문항 카드는 칸 폭 자체를 같은 곡선으로 줄이고 늘려 글이 함께 자연스럽게 다시 배치되게 한다(카드 배치는 가벼워 프레임마다 해도 된다).
      if(k==='card'&&f&&Math.abs(f.w-t.w)>=1){const prev=n.getAttribute('style');for(const [kk,v] of Object.entries({position:'absolute',top:(t.y-R.top)+'px',height:t.h+'px',margin:'0',flex:'none','z-index':String(z),'max-width':'none','min-width':'0'}))n.style.setProperty(kk,v,'important');
        n.style.left=(t.x-R.left)+'px';n.style.width=t.w+'px';undo.push(()=>{if(prev==null)n.removeAttribute('style');else n.setAttribute('style',prev);});
        anims.push(n.animate([{left:(f.x-R.left)+'px',width:f.w+'px'},{left:(t.x-R.left)+'px',width:t.w+'px'}],o));continue;}
      lockKids(n,t.kids);
      // 붙일 때는 옆 칸 내용이 비켜나는 쪽으로 함께 밀려 간다(가림만 줄면 내용이 제자리에 있고 가장자리만 깎여 「밀려나는」 느낌이 없었다).
      if(f){const push=merging&&f.w>t.w+1?(t.x>f.x+1?'left':(t.x+t.w<f.x+f.w-1?'right':null)):null;slide(n,f,t,z,{push});if(k==='ts'){tsF=f;tsT=t;tsPush=push;}continue;}
      // 11-14 사용자: 「한 칸씩 쭉 밀리는 느낌」 — 조판은 카드 뒤에서 나오지 않고 화면 오른쪽 끝에서 들어오며 카드를 민다(나머지 새 칸과 같은 길).
      if(k==='ts'){const dx=R.right-t.x+gut;place(n,t,z);anims.push(n.animate([{transform:`translateX(${dx}px)`},{transform:'none'}],o));tsF={x:t.x+dx,w:t.w};tsT=t;continue;}
      const pr=before[PAIR[k]];
      if(pr&&!RAIL[k]){slide(n,{x:pr.x,w:pr.w},t,z);continue;}// 띠에서 칸이 펴짐
      if(pr&&RAIL[k]){place(n,t,4);anims.push(n.animate([{opacity:0},{opacity:0,offset:.5},{opacity:1}],o));continue;}
      // 붙이는 카드: 화면 끝에서 날아오지 않고 벌어지는 자리 가운데에서 양쪽으로 펴지며 들어온다.
      if(merging&&k==='card'){place(n,t,z);const rad=getComputedStyle(n).borderTopLeftRadius||'0px';anims.push(n.animate([{clipPath:`inset(0 50% 0 50% round ${rad})`,opacity:.25,transform:'scale(.98)'},{clipPath:`inset(0 0 0 0 round ${rad})`,opacity:1,transform:'none'}],o));continue;}
      const fromLeft=t.x+t.w/2<R.left+R.width/2,dx=fromLeft?R.left-(t.x+t.w)-gut:R.right-t.x+gut;
      place(n,t,z);anims.push(n.animate([{transform:`translateX(${dx}px)`},{transform:'none'}],o));}
    // 2) 사라지는 칸: 잔상을 같은 곳(#card-view 안)에 남겨 바깥으로 — 화면 틀 밖으로 옮기면 모양 규칙이 빠져 1px로 쪼그라들었다
    for(const k of leaving){const f=before[k],g=f.node;if(!g||f.w<2)continue;
      g.querySelectorAll('[id]').forEach(e=>e.removeAttribute('id'));g.removeAttribute('data-pane');g.setAttribute('inert','');g.setAttribute('aria-hidden','true');g.style.pointerEvents='none';root.appendChild(g);undo.push(()=>g.remove());lockKids(g,f.kids);
      if(k==='ts'){const dx=R.right-f.x+gut;place(g,f,Z.ts);anims.push(g.animate([{transform:'none'},{transform:`translateX(${dx}px)`}],o));tsF=f;tsT={x:f.x+dx,w:f.w,y:f.y,h:f.h};continue;}// 오른쪽 밖으로 밀려 나감
      const pn=now[PAIR[k]];
      if(pn&&!RAIL[k]){slide(g,f,{x:pn.x,w:pn.w,y:f.y,h:f.h},Z[k]||1,{cw:f.w,fade:[{opacity:1},{opacity:1,offset:.45},{opacity:0}]});continue;}// 칸이 띠로 줄어듦
      if(pn&&RAIL[k]){place(g,f,4);anims.push(g.animate([{opacity:1},{opacity:0,offset:.35},{opacity:0}],o));continue;}
      const toLeft=f.x+f.w/2<R.left+R.width/2,dx=toLeft?R.left-(f.x+f.w)-gut:R.right-f.x+gut;
      place(g,f,0);anims.push(g.animate([{transform:'none'},{transform:`translateX(${dx}px)`}],o));}
    // 3) 조판 미리보기 층: 칸과 같은 길로, 카드 뒤에 있는 만큼 가림
    if(tsF&&tsT&&!hwpLayer.hidden){const lr=hwpLayer.getBoundingClientRect(),leave=!now.ts,set=leave?tsF:tsT,anchorL=tsPush?tsPush==='left':Math.abs(tsT.x-tsF.x)<=Math.abs(tsT.x+tsT.w-tsF.x-tsF.w),
        off=box=>anchorL?box.x-set.x:box.x+box.w-set.x-set.w,d0=off(tsF),d1=off(tsT),// 칸 안 내용과 같은 쪽 가장자리에 붙여 옮긴다(폭이 바뀔 때 오른쪽에 검은 띠가 생겼다)
        cr0=c0?c0.x+c0.w:null,cr1=c1?c1.x+c1.w:null,ks=[];
      for(let i=0;i<=20;i++){const p=i/20,d=d0+(d1-d0)*p,left=lr.left+d,hide=cr0==null||cr1==null?0:Math.max(0,Math.min(lr.width,cr0+(cr1-cr0)*p-left));ks.push({offset:p,transform:`translateX(${d}px)`,clipPath:`inset(0 0 0 ${hide}px)`});}
      anims.push(hwpLayer.animate(ks,o));}
    hwpFrozen=true;
    const done=()=>{anims.forEach(a=>a.cancel());undo.reverse().forEach(f=>f());hwpFrozen=false;if(opt.hwpLeaving)placeHwp(false);else alignHwp();opt.after?.();};
    paneRun={done,timer:setTimeout(()=>{if(paneRun?.done===done){paneRun=null;done();}},o.duration+30)};
    return true;}
  function render(){shapeOpen=false;
    const x=q();
    const keep=root.querySelector('.cv-writer')?.scrollTop||0,same=renderedFor===x?.id;
    const active=document.activeElement,focused=same?focusKey(active):null,caret=focused&&active.matches?.('input,textarea')?[active.selectionStart,active.selectionEnd]:[null,null];
    api.dock?.(null);// 다시 그리기 전에 붙여 둔 자료 열람을 원래 자리로 돌려놓는다(같이 지워지지 않게).
    if(['standards','references'].includes(panels.tab)){const src=document.querySelector('#source-search');if(src)src.value=srcQuery[panels.tab]||'';}
    if(bench.board&&!(api.data().ideas||[]).some(b=>b.id===bench.board))bench.board=null;
    const cardOn=bench.card&&!!x,board=bench.board;
    if(cardOn&&cardSnap?.id!==x.id)cardSnap={id:x.id,json:snapJson(x),full:JSON.stringify(x)};
    if(board&&bench.bfold&&!cardOn)bench.bfold=false;// 카드가 없으면 판은 접어 둘 까닭이 없다
    store.set('bench',{board,card:bench.card,fold:bench.fold,bfold:bench.bfold});
    root.classList.add('bench');
    if(!cardOn&&!board){api.ideaBoard.el.remove();root.innerHTML='';placeHwp(false);api.ideaChanged?.(null);const lc=lastClose;lastClose='';setTimeout(()=>api.benchEmpty?.(lc),0);return;}
    // 11-13 밤: 판과 카드는 짝지을 때(접힌 띠를 눌러 펼 때)만 나란히. 판을 열면 카드는 오른쪽 띠로, 문항을 열면 판은 왼쪽 띠로 접힌다.
    const boardOn=!!(board&&!bench.bfold),brail=!!(board&&bench.bfold&&cardOn);
    const lib=panels.lib,fold=!!(boardOn&&cardOn&&(lib||bench.fold)),ts=!!(cardOn&&!boardOn&&panels.rightOpen),wide=ts&&sheetView();
    root.classList.toggle('is-sheet-view',wide);
    finishPanes();const before=paneWidths();
    api.ideaBoard.el.remove();// 다시 그릴 때 판 화면이 같이 지워지지 않게 떼어 둔다
    let h='';
    if(lib)h+=libHtml().replace('<aside class="cv-lib cv-left"','<aside data-pane="lib" class="cv-lib cv-left"');
    if(boardOn)h+='<section class="cv-idea" data-pane="board" data-ideaslot></section>';
    if(brail){const bb=(api.data().ideas||[]).find(v=>v.id===board);h+=`<button type="button" class="pane-rail left cv-foldrail" data-pane="brail" data-cv="board-unfold" title="눌러서 아이디어 판을 카드 옆에 펴기" aria-label="아이디어 판 펴기"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M7 8.5h4v3H7zM13 8.5h4M13 11.5h3M7 14.5h10"/></svg><span>${E(bb?.title||'아이디어 판')}</span><small>눌러서 펴기</small></button>`;}
    if(cardOn&&!fold)h+=wide?`<button type="button" class="pane-rail mid" data-pane="card" data-cvview="card" aria-pressed="false" title="문항 카드로 돌아가기" aria-label="문항 카드 열기">${ICON.card}<span>문항 카드</span></button>`
      :`<section class="cv-center" data-pane="card" style="--g:${boardOn||lib&&ts?1:2}">${barHtml()}${formHtml(x)}</section>`;
    if(ts)h+=rightHtml().replace('<aside class="cv-right"','<aside data-pane="ts" class="cv-right"');
    if(fold)h+=`<button type="button" class="pane-rail right cv-foldrail" data-pane="rail" data-cv="card-unfold" title="${lib&&!bench.fold?'눌러서 문항 카드 펴기 — 판은 2칸이 필요해 라이브러리가 접힙니다':'눌러서 문항 카드 펴기'}" aria-label="문항 카드 펴기">${ICON.card}<span>${E(questionTitle(x))}</span><small>${lib&&!bench.fold?'눌러서 펴기 · 라이브러리는 접힘':'눌러서 펴기'}</small></button>`;
    root.innerHTML=h;
    if(boardOn)mountIdea();
    if(cardOn&&!fold&&same&&!wide){const w=root.querySelector('.cv-writer');if(w)w.scrollTop=keep;}
    renderedFor=x?.id;
    if(lib)api.dock?.(['standards','references'].includes(panels.tab)?panels.tab:null,root.querySelector('[data-cvbody="docked"]'));
    if(lib&&['past','textbooks'].includes(panels.tab))renderPast();
    // 조판 미리보기가 닫힐 때는 층을 움직임이 끝날 때까지 두었다가 닫는다(내용이 먼저 사라지고 빈 틀만 나가던 것). 열 때 무거운 조판은 움직임 뒤에.
    const hwpShow=ts&&panels.right==='paper'&&!wide,hwpLeaving=!hwpShow&&!!before.ts&&!hwpLayer.hidden,willMove=Object.keys(before).length>0&&!reduceMotion();
    if(!hwpLeaving)placeHwp(hwpShow,{defer:willMove});syncHwpActs();
    if(!animateFrom(before,{hwpLeaving})&&hwpLeaving)placeHwp(false);
    if(ts&&panels.right==='ai'){renderAi();markAiSeen();}
    if(wide)void renderPage();
    fitAll();taWatch();
    root.querySelectorAll('.cv-writer textarea').forEach(fit);
    if(focused){const n=root.querySelector(focused.sel);if(n&&document.activeElement!==n){n.focus({preventScroll:true});try{if(caret[0]!=null)n.setSelectionRange(caret[0],caret[1]);}catch{}}}
    api.ideaChanged?.(board?{id:board}:null);
  }
  // ── 작업 칸: 문항 카드 · 아이디어 판 · 라이브러리 · 조판(카드에 딸림) ──
  const benchSaved=store.get('bench',{board:null,card:false,fold:false});
  const bench={board:benchSaved?.board||null,card:!!benchSaved?.card,fold:!!benchSaved?.fold,bfold:!!benchSaved?.bfold};
  let cardSnap=null,boardSnap=null,lastClose='';
  const boardJson=b=>JSON.stringify({title:b.title,items:b.items,links:b.links});
  function mountIdea(){const slot=root.querySelector('[data-ideaslot]');if(!slot||!bench.board)return;
    const b=(api.data().ideas||[]).find(v=>v.id===bench.board);if(b&&boardSnap?.id!==b.id)boardSnap={id:b.id,json:boardJson(b)};
    api.ideaBoard.mount(slot,bench.board,{where:'card',
      canSend:()=>bench.card&&!!q()&&!(panels.lib||bench.fold),
      send:(field,payload,board)=>{const ok=api.ideaSend(field,payload,board);if(ok)flashField(field);},
      onCard:()=>{},onClose:()=>void closeBoard(),onRename:()=>{}});}
  // 닫을 때: 연 뒤 고친 것이 있으면 묻는다(저장하고 닫기 · 저장 안 함 = 연 때로 되돌림 · 취소).
  // 11-15: 「고친 내용」 비교에서 조판 저장(typeset)·고친 시각·출처 기록은 뺀다 — 카드를 열면 미리보기가 조판을 자동 저장해, 시험지 순서대로 넘길 때마다 저장 창이 떴다.
  const snapJson=x=>JSON.stringify({...x,typeset:undefined,updatedAt:undefined});
  // 1.7.3: 공용 확인 창 — 취소 Esc · 저장 안 함(흐린 빨간 글자) · 저장하고 닫기 ↩(가선택, 안전한 쪽).
  function askSave(name){const card=!/^아이디어/.test(name);
    return askChoice(`${name}에 고친 내용이 있습니다. 저장하지 않으면 이번에 고친 내용이 사라집니다.`,{title:card?'고친 카드를 저장할까요?':'고친 판을 저장할까요?',icon:'pen',className:'cv-save-ask',
      buttons:[{label:'취소',value:'cancel',role:'cancel'},{label:'저장 안 함',value:'discard',role:'discard'},{label:'저장하고 닫기',value:'save',role:'confirm'}]});}
  async function closeCard(){const x=q();
    if(x&&cardSnap?.id===x.id&&snapJson(x)!==cardSnap.json){const a=await askSave(`「${questionTitle(x)}」`);if(a==='cancel')return;if(a==='discard')api.restoreQuestion?.(JSON.parse(cardSnap.full||cardSnap.json));}
    bench.card=false;bench.fold=false;bench.bfold=false;cardSnap=null;lastClose='card';render();if(x)api.dropIfBlank?.(x.id);}
  // 저장하고 돌아가기: 지금 내용을 기준본으로 삼아(닫을 때 묻지 않음) 시험지로 돌아가거나 카드를 닫는다.
  function saveBack(){const x=q();if(!x)return;cardSnap={id:x.id,json:snapJson(x),full:JSON.stringify(x)};
    if(api.saveBackLabel?.(x)==='저장하고 시험지로'){api.saveBack?.(x.id);return;}void closeCard();api.status?.('저장했습니다.');}
  async function closeBoard(){api.ideaBoard.endEdit?.();const b=(api.data().ideas||[]).find(v=>v.id===bench.board);
    if(b&&boardSnap?.id===b.id&&boardJson(b)!==boardSnap.json){const a=await askSave(`아이디어 「${b.title}」`);if(a==='cancel')return;if(a==='discard')api.restoreBoard?.(b.id,JSON.parse(boardSnap.json));}
    bench.board=null;bench.fold=false;bench.bfold=false;boardSnap=null;lastClose='board';render();}
  // 다른 문항 카드로 바꿀 때도 고친 것이 있으면 묻는다. 돌려줌: 바꿔도 되면 true.
  async function confirmSwitch(nextId){const x=q();if(!bench.card||!x||x.id===nextId||cardSnap?.id!==x.id||snapJson(x)===cardSnap.json)return true;
    const a=await askSave(`「${questionTitle(x)}」`);if(a==='cancel')return false;if(a==='discard')api.restoreQuestion?.(JSON.parse(cardSnap.full||cardSnap.json));cardSnap=null;return true;}
  async function confirmBoardSwitch(nextId){const b=(api.data().ideas||[]).find(v=>v.id===bench.board);if(!b||b.id===nextId||boardSnap?.id!==b.id||boardJson(b)===boardSnap.json)return true;
    api.ideaBoard.endEdit?.();const a=await askSave(`아이디어 「${b.title}」`);if(a==='cancel')return false;if(a==='discard')api.restoreBoard?.(b.id,JSON.parse(boardSnap.json));boardSnap=null;return true;}
  function openBoard(id){if(bench.board!==id){bench.board=id;boardSnap=null;}bench.bfold=false;bench.fold=!!(bench.card&&q());}// 판만 보이고, 열려 있던 카드는 오른쪽 띠로
  const AIM={passage:'[data-cvf="passage"]',ask:'[data-cvf="ask"]',bogi:'[data-cvline="bogi"],[data-cvline-add="bogi"]',figure:'.cv-tiles,.cv-matadd,.cv-empty-hint',table:'.cv-tiles,.cv-matadd,.cv-empty-hint',ref:'.cv-evtab,.cv-ev'};
  const cardShown=()=>!!root.querySelector('.cv-center .cv-writer');
  function fieldNode(f){const n=root.querySelector(`.cv-writer ${AIM[f]?.split(',').join(',.cv-writer ')}`);return n?.closest('.f-field')||n;}
  function aimField(f){root.querySelectorAll('.idea-aim').forEach(n=>n.classList.remove('idea-aim'));if(!f||!cardShown())return;const n=fieldNode(f);if(n){n.classList.add('idea-aim');n.scrollIntoView({block:'nearest',behavior:'smooth'});}}
  function flashField(f){aimField(null);setTimeout(()=>{if(!cardShown()){api.status('문항 카드에 넣었습니다 · 카드는 접혀 있어 오른쪽 띠를 누르면 보입니다.');return;}const n=fieldNode(f);if(!n)return;n.scrollIntoView({block:'nearest',behavior:'smooth'});n.classList.remove('idea-flash');void n.offsetWidth;n.classList.add('idea-flash');},60);}
  // 가운데 보기 전환: 한글 조판에서 나가면 한글 창을 닫는다(조판 저장은 창의 「조판 저장」으로).
  function setView(v){panels.view=v==='page'?'page':'card';store.set('view',panels.view);if(panels.view==='page'&&!tsOn())openTs();if(panels.view==='page'&&panels.right!=='paper'){panels.right='paper';store.set('right','paper');}
    render();anim(root.querySelector(sheetView()?'#cv-page':'.cv-center .cv-writer'),'ep-swap');}
  // 한글 조판 창(5E_hwp)은 안에 편집기 프레임이 있어 DOM에서 옮기면 처음부터 다시 읽는다(문항 전환 15초).
  // 그래서 카드를 다시 그려도 지워지지 않는 층 하나에 한 번만 붙이고, 그 층을 미리보기 칸(#cv-hwp) 위에 겹쳐 둔다.
  const hwpLayer=document.createElement('div');hwpLayer.className='cv-hwp-layer';hwpLayer.hidden=true;document.body.append(hwpLayer);api.hwpDock?.(hwpLayer);// 편집기 프레임이 생기기 전에 붙여 둔다.
  // 한글 창이 다시 그려지면 편집기가 스스로 초점을 가져가, 카드 칸에 이어 치던 글이 카드에 들어가지 않았다.
  // 마우스가 한글 창 위에 없는데 초점이 그 안으로 가면 사용자가 누른 것이 아니므로, 직전에 쓰던 칸으로 돌려준다.
  // 칸 머리 줄의 「HWPX · 조판 저장」은 숨긴 한글 창 머리 줄의 진짜 단추를 누른다. 쓸 수 있는지(disabled)도 따라간다.
  function syncHwpActs(){for(const [k,id] of [['hwp-download','#typeset-download'],['hwp-save','#typeset-save']]){const real=hwpLayer.querySelector(id),b=root.querySelector(`[data-cv="${k}"]`);if(b)b.disabled=!real||real.disabled;}}
  new MutationObserver(syncHwpActs).observe(hwpLayer,{subtree:true,attributes:true,attributeFilter:['disabled'],childList:true});
  let overHwp=false,lastFocus=null;hwpLayer.addEventListener('pointerenter',()=>{overHwp=true;});hwpLayer.addEventListener('pointerleave',()=>{overHwp=false;});
  // 편집기 안에서 스스로 잡는 초점은 이 문서에 focusin이 오지 않아, 창 blur·칸 focusout 뒤에 어디로 갔는지 본다.
  document.addEventListener('focusin',e=>{if(!hwpLayer.contains(e.target))lastFocus=e.target;},true);
  // 교과서 쪽 번호 칸은 누르면 통째로 골라, 새로 친 번호가 이전 번호에 이어 붙지 않게 한다(「283」 위에 283 → 「283283」, 10-28).
  root.addEventListener('focusin',e=>{const t=e.target;if(t.dataset?.cvpast==='query'&&panels.tab==='textbooks'&&t.value)setTimeout(()=>{if(document.activeElement===t)t.select();},0);});
  // 빈 곳을 누르면 쓰던 칸에서 나온 것이므로 돌려줄 칸을 잊는다.
  document.addEventListener('pointerdown',e=>{if(!hwpLayer.contains(e.target)&&!e.target.closest?.('input,textarea,select,button,[contenteditable],[tabindex]'))lastFocus=null;},true);
  // 번호 줄이 넘치면 마우스 휠(세로)로도 가로로 넘긴다(스크롤 막대는 숨겨져 있음).
  root.addEventListener('wheel',e=>{const t=e.target.closest?.('.cv-qtabs');if(!t||t.scrollWidth<=t.clientWidth||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;e.preventDefault();t.scrollLeft+=e.deltaY;},{passive:false});
  root.tabIndex=-1;// 돌려줄 칸이 없을 때 초점을 받을 곳(Safari는 iframe.blur()로 초점이 빠지지 않는다)
  const reclaim=()=>setTimeout(()=>{const a=document.activeElement;if(!a||!hwpLayer.contains(a)||overHwp||hwpLayer.hidden)return;
    const back=lastFocus?.isConnected&&!lastFocus.closest('[hidden]')&&lastFocus!==document.body?lastFocus:root;back.focus({preventScroll:true});},0);
  window.addEventListener('blur',reclaim);document.addEventListener('focusout',reclaim,true);
  let hwpSlotWatch=null,hwpWanted=false;
  function alignHwp(){if(hwpFrozen)return;const slot=root.querySelector('#cv-hwp');const show=hwpWanted&&slot&&!root.hidden&&!root.closest('[hidden]');hwpLayer.hidden=!show;if(!show)return;
    const r=slot.getBoundingClientRect();Object.assign(hwpLayer.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});}
  // 한글 창이 이미 이 문항을 그려 두었으면 바로 연다(가벼움: 맞춤만 다시) — 늦춰 열면 빈 종이가 미끄러져 들어온 뒤 한 번 더 깜빡였다(11-14 ③).
  // 다른 문항을 새로 그려야 할 때만 움직임이 끝난 뒤로 미룬다(무거운 조판이 움직임을 끊지 않게).
  function placeHwp(show,{defer=false}={}){hwpWanted=show;hwpSlotWatch?.disconnect();clearTimeout(placeHwp.t);
    const slot=root.querySelector('#cv-hwp');if(show&&slot){hwpSlotWatch=new ResizeObserver(()=>requestAnimationFrame(alignHwp));hwpSlotWatch.observe(slot);api.hwpDock?.(hwpLayer);if(defer&&!api.hwpCurrent?.())placeHwp.t=setTimeout(()=>{if(hwpWanted&&!root.hidden&&!root.closest('[hidden]'))api.hwpOpen?.();},PANE_MS+60);/* 12-11: 미룬 사이 다른 화면(보관함)으로 떠났으면 열지 않는다 — 카드 화면으로 도로 끌려오던 것 */else api.hwpOpen?.();}else api.hwpClose?.();
    alignHwp();}
  new MutationObserver(alignHwp).observe(root,{attributes:true,attributeFilter:['hidden']});window.addEventListener('resize',alignHwp);
  function markAiSeen(){const x=q();if(x)store.set('aiSeen:'+x.id,(x.reviews||[]).length);}
  function fit(t){t.style.height='auto';t.style.height=Math.max(t.scrollHeight+2,30)+'px';}
  // 글 칸 높이는 칠 때만 맞추면, 처음 그릴 때와 칸 폭이 줄어 줄이 늘 때 글이 아래로 잘렸다. 그때도 맞춘다(폭이 바뀔 때만, 한 프레임에 한 번).
  let mathFields=null;
  function fitAll(){for(const n of root.querySelectorAll('.cv-writer textarea'))fit(n);fitHead();mathFields?.decorate();fitCombos();}
  // 1.7.1 B21: 합답형 선지 칸(「ㄱ, ㄴ, ㄷ」)은 한 줄 칩 칸(eq-one, 줄바꿈 허용)이라 칸이 좁으면 「ㄷ」이 다음 줄로 떨어져 칸 위로 삐져나왔다.
  // 줄은 나누지 않고, 넘칠 때만 글자를 0.5px씩(최소 9.5px)·자간을 좁혀 칸 안에 넣는다. 들어가는 칸은 그대로(카드 화면만, 조판과 무관).
  function fitCombos(){for(const ce of root.querySelectorAll('.cv-combos .combo-row .eq-ce')){ce.style.flexWrap='nowrap';ce.style.whiteSpace='nowrap';
    if(ce.dataset.fitBase===undefined)ce.dataset.fitBase=ce.style.fontSize||'';ce.style.fontSize=ce.dataset.fitBase;ce.style.letterSpacing='';ce.classList.remove('cv-long');
    if(ce.scrollWidth<=ce.clientWidth+1)continue;ce.classList.add('cv-long');ce.style.letterSpacing='-.08em';let fs=parseFloat(getComputedStyle(ce).fontSize)||12;
    for(let i=0;i<8&&ce.scrollWidth>ce.clientWidth+1&&fs>9.5;i++){fs-=.5;ce.style.fontSize=fs+'px';}}}
  root.addEventListener('input',e=>{if(e.target.closest?.('.cv-combos .eq-ce'))fitCombos();});
  // 11-13: 카드 글 칸에 글 속 수식 띠($·⌘E), 안 고칠 때는 그려진 수식
  mathFields=attachMathFields(root,{selector:'.cv-writer textarea[data-cvf]:not(#cv-ai-input),.cv-writer textarea[data-cvline],.cv-writer input[data-cvchoice],.cv-writer textarea[data-tc],.cv-writer textarea[data-cvexp],.cv-writer textarea[data-cvblock]'});
  // 11-13: 머리 줄은 단추(유형·배점·단계)를 절대 줄이지 않는다. 한 줄에 다 안 들어가면 「문항 이름」 칸만 아랫줄로 내려 가로를 다 쓴다.
  function fitHead(){const h=root.querySelector('.cv-writer>.w-head');if(!h)return;h.classList.remove('cv-head-wrap');
    const kids=[...h.children].filter(c=>!c.classList.contains('sp')&&c.offsetHeight>0);if(!kids.length)return;const top=Math.min(...kids.map(c=>c.offsetTop));
    if(kids.some(c=>c.offsetTop>top+8))h.classList.add('cv-head-wrap');}
  // 글 칸 폭 감시: 가운데 칸이 좁아지면 줄이 늘어난 만큼 칸도 아래로 늘어난다(잘려 보이지 않게). 높이만 바뀐 것은 무시.
  const taRO=new ResizeObserver(es=>{for(const e of es){const w=Math.round(e.contentRect.width);if(e.target._w!==w){e.target._w=w;fit(e.target);}}});
  function taWatch(){taRO.disconnect();root.querySelectorAll('.cv-writer textarea').forEach(t=>{t._w=Math.round(t.clientWidth);taRO.observe(t);});}
  {let lastW=0,raf=0;new ResizeObserver(es=>{const w=Math.round(es[0].contentRect.width);if(w===lastW)return;lastW=w;cancelAnimationFrame(raf);raf=requestAnimationFrame(fitAll);}).observe(root);}
  // 작은 클릭(배점·보기 ○×·추천 조합·단원·출처·해설 뼈대·근거 지우기)은 문항 카드 내용만 다시 그린다 — 참고 자료 칸·한글 창·AI 칸은 그대로라 화면이 멈추지 않는다.
  function cardEdit(field,fn){const x=q();if(!x)return;api.edit(fn,{key:`card:${x.id}:${field}`,light:true});renderCard();}
  function renderCard(){const x=q(),w=root.querySelector('.cv-writer');if(!x||!w||sheetView()){render();return;}
    const keep=w.scrollTop,focus=document.activeElement?.closest?.('.cv-writer')?document.activeElement.dataset:null;w.outerHTML=formHtml(x);const n=root.querySelector('.cv-writer');n.scrollTop=keep;
    fitAll();taWatch();refreshLight();if(focus?.cvf)n.querySelector(`[data-cvf="${focus.cvf}"]`)?.focus({preventScroll:true});}
  function refreshLight(){const x=q();if(!x)return;
    // 완성한 문항의 내용을 고치면 검토 중으로 돌아간다(app.js demoteEdited). 다시 그리지 않는 입력에서도 단계 단추를 맞춘다.
    for(const b of root.querySelectorAll('[data-cvstage]'))b.setAttribute('aria-pressed',String(b.dataset.cvstage===workflowOf(x)));
    for(const b of root.querySelectorAll('[data-cvpoints]'))b.setAttribute('aria-pressed',String(Number(x.points)===Number(b.dataset.cvpoints)));
    {const f=root.querySelector('.cv-ptsfree');if(f)f.classList.toggle('on',x.points!=null&&x.points!==''&&![2,3].includes(Number(x.points)));}
    {const m=root.querySelector('.cv-more-chips');if(m)m.innerHTML=moreChipsHtml(x);}
    const c=root.querySelector('#cv-checks');if(c)c.innerHTML=checksHtml(completeness(x).items);if(panels.rightOpen&&panels.right==='paper')schedulePaper();
    // 탭 줄: 글을 고치면 바뀌는 것은 지금 문항의 탭(완성도 고리·단계·「!」)뿐이다 — 그 탭만 갈아 끼운다(12-01 점검 9).
    // 예전에는 글자마다 모든 문항의 완성도를 다시 세어 탭 줄을 통째로 새로 만들었다. 문항 목록(개수·순서)이 달라졌으면 예전처럼 통째로.
    const tabs=root.querySelector('.cv-qtabs');if(tabs){
      const ctx=api.context(),list=ctx.questions,now=[...tabs.querySelectorAll('[data-cv-open]')],at=list.indexOf(x);
      if(at>=0&&now.length===list.length&&now.every((b,i)=>b.dataset.cvOpen===list[i].id)&&tabs.getAttribute('aria-label')===`${ctx.label} 문항`){
        const html=tabHtml(ctx,x,at);if(now[at]._html!==html){now[at].outerHTML=html;tabs.querySelectorAll('[data-cv-open]')[at]._html=html;}}
      else{const sc=tabs.scrollLeft;tabs.outerHTML=tabsHtml();root.querySelector('.cv-qtabs').scrollLeft=sc;}}}
  let paperTimer=0;const schedulePaper=()=>{clearTimeout(paperTimer);paperTimer=setTimeout(renderPaper,250);};
  // 미리보기: 실제 단 폭(86mm)으로 한 번 조판한 모양을 칸에 맞춰 확대·축소만 한다(폭이 바뀌어도 줄바꿈 그대로). 문항 하나를 스크롤 없이.
  async function renderPaper(){const x=q(),n=root.querySelector('#cv-paper');if(!x||!n)return;
    const {html,width}=await api.columnPreview(x);if(q()!==x||!n.isConnected)return;
    n.innerHTML=`<div class="cv-fitbox"><article class="cv-col" style="width:${width}px">${html}</article></div>`;fitPaper();}
  function fitPaper(){const n=root.querySelector('#cv-paper'),box=n?.querySelector('.cv-fitbox'),col=box?.firstElementChild;if(!col)return;
    col.style.transform='none';const W=col.offsetWidth,H=col.offsetHeight,aw=n.clientWidth-24,ah=n.clientHeight-24;if(!W||!H||aw<=0)return;
    const s=Math.max(.2,Math.min(aw/W,ah>40?ah/H:aw/W));col.style.transform=`scale(${s})`;box.style.width=W*s+'px';box.style.height=H*s+'px';}
  // 크기를 바꾸는 일은 다음 그림 때 한 번에(관찰 콜백 안에서 크기를 바꾸면 Safari가 'ResizeObserver loop' 오류를 낸다).
  let fitFrame=0;new ResizeObserver(()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(()=>{if(!document.body.classList.contains('cv-dragging'))applyWidths();fitPaper();fitPage();fitCombos();alignHwp?.();});}).observe(root);
  // 쪽 전체: 시험지에 든 문항이면 그 시험지의 쪽 배치(2단)로, 보관함 문항이면 이 문항만 놓은 쪽으로 가운데에 크게 보여 준다.
  // 한글 엔진이 실제 시험지처럼 합친 문서를 쪽마다 SVG로 그린다(미리보기 칸·내려받는 HWPX와 같은 모양).
  let pageSeq=0;
  async function renderPage(){const x=q(),n=root.querySelector('#cv-page');if(!x||!n)return;const seq=++pageSeq;
    let view;try{view=await api.pageSheets(x,{alive:()=>seq===pageSeq&&n.isConnected&&q()===x});}catch(e){if(e?.cancelled)return;console.error('[5E_exam] 카드 쪽 그리기 실패',x.id,e);if(seq===pageSeq&&n.isConnected)n.innerHTML=`<p class="pv-empty">쪽을 그리지 못했습니다: ${E(failReason(e))}</p>`;return;}
    if(seq!==pageSeq||q()!==x||!n.isConnected)return;
    const pct=v=>(v*100).toFixed(3)+'%',total=view.pages.length;
    n.innerHTML=`<div class="pg-head"><b>${E(view.title)}</b><span>${total}쪽 · 한글 조판 그대로(${E(view.paper)} ${view.columns}단)</span></div>`+(view.warning?`<p class="pg-warn" role="alert" style="align-self:stretch;margin:0;font-size:var(--ds-text-meta);color:var(--ds-danger)">${E(view.warning)}</p>`:'')+
      view.pages.map((p,i)=>`<figure class="pg-sheet" data-native-page style="padding:0;aspect-ratio:${p.width}/${p.height}">${p.svg.replace('<svg ','<svg style="display:block;width:100%;height:auto" ')}${p.focus?`<i class="pg-now" aria-hidden="true" style="position:absolute;pointer-events:none;outline:2px solid var(--go-line,#6ba4f8);outline-offset:3px;left:${pct(p.focus.x)};top:${pct(p.focus.y)};width:${pct(p.focus.w)};height:${pct(p.focus.h)}"></i>`:''}${(p.boxes||[]).filter(b=>b.id!==x.id).map(b=>`<i class="pg-q-hit" data-cvpg-q="${E(b.id)}" title="두 번 누르면 이 문항 카드로" style="left:${pct(b.x)};top:${pct(b.y)};width:${pct(b.w)};height:${pct(b.h)}"></i>`).join('')}<figcaption>${i+1} / ${total}</figcaption></figure>`).join('');
    n.querySelector('.pg-now')?.scrollIntoView({block:'center'});}
  function fitPage(){const n=root.querySelector('#cv-page');if(!n)return;for(const col of n.querySelectorAll('.pg-col')){const w=col.clientWidth;for(const q of col.querySelectorAll('.pg-q')){const inner=q.firstElementChild;inner.style.transform='none';const s=w/inner.offsetWidth;inner.style.transform=`scale(${s})`;q.style.height=inner.offsetHeight*s+'px';}}}

  // 5E 라이브러리 연결: 공유 폴더·자료팩·기출 PDF에서 쪽이나 영역을 골라 가져온다(5E 라이브러리 선택기). 단추는 도구 줄 끝 아이콘 하나,
  // 가져온 자료(5E 라이브러리 창 「보내기 → ExamPool」로 온 것 포함)는 목록 맨 위에 같은 카드로 놓는다.
  const pickBtn=kind=>`<button type="button" class="lp-pick" data-cvlib="${kind}" aria-label="5E 라이브러리에서 고르기" title="5E 라이브러리에서 고르기 — 공유 폴더·자료팩·PDF에서 쪽이나 영역을 골라 가져옵니다">${ICON.lib}</button>`;
  const picksHtml=()=>(api.libraryPicks?.()||[]).map((p,i)=>`<figure class="past pick"><img src="${E(p.data)}" alt="${E(p.name)}"><figcaption><b title="${E([p.source?.documentTitle||p.name,p.source?.pageNumber?p.source.pageNumber+'쪽':'',p.source?.title&&p.source.title!==p.source?.documentTitle?p.source.title:''].filter(Boolean).join(' · '))}">${E(p.source?.documentTitle||p.name)}${p.source?.pageNumber?' · '+p.source.pageNumber+'쪽':''}</b><span class="acts"><button type="button" class="mini" data-cvpick-link="${i}">근거로 연결</button><button type="button" class="mini" data-cvpick-slot="${i}">그림 칸에 넣기</button></span></figcaption></figure>`).join('');
  // 기출 목록: 과학탐구 전체 기출(조사 색인 assets/exampool/convert/data). 과목 파일은 고를 때 읽는다(과목을 안 고르면 전부).
  // 카드 모양·필터·핵심어는 예전 그대로이고, 핵심어는 문항 본문 글까지 찾는다. 「변형」은 이 기출을 편집 가능한 한글 문항(AI 없음)으로 바꿔 새 카드로 연다.
  // 카드에 보이는 짧은 제목은 5E 라이브러리 「문항」 탭과 같은 꼴: 「물리2 27년 6평 2번」(수능은 「27년 수능」). 근거 이름에는 긴 제목을 쓴다.
  async function loadPast(subjects,source='',renderId){
    pastSyn||=await fetch(new URL('../convert/data/synonyms.json',import.meta.url)).then(r=>r.ok?r.json():{}).then(d=>d.map||{}).catch(()=>({}));
    const key=source+':'+subjects.join(',');if(pastItems&&pastItemsKey===key)return pastItems;
    const result=await loadPastQuestions(subjects,source);if(renderId!==pastRender)return result.items;pastIndex=result.index;pastItems=result.items;
    pastItemsKey=key;warmHay(pastItems);return pastItems;
  }
  // 검색용 글(hay)을 쉬는 틈에 조금씩 미리 만든다 — 첫 글자를 칠 때 8천여 문항을 한꺼번에 만드느라 입력이 멈추지 않게.
  function warmHay(list){let i=0;const idle=window.requestIdleCallback||(f=>setTimeout(()=>f({timeRemaining:()=>8}),30));
    const step=d=>{if(pastItems!==list)return;while(i<list.length&&d.timeRemaining()>2){if(pastSyn)hay(list[i]);i++;}if(i<list.length)idle(step);};idle(step);}
  const pastItem=id=>pastItems?.find(v=>v.id===id);
  // 검색 색인(5e.ai.kr/examlibrary 기출 탐색기와 같은 규칙): 단어를 치고 Enter → 검색 칸 안의 단어 조각(최대 3개).
  // 조각을 모두 포함하는 문항만 남기고(띄어쓰기·대소문자 무시, 태그·단원의 비슷한 말 사전 포함), 제목·태그에 걸린 문항을 앞에 둔다.
  const hay=i=>{if(i._hay===undefined){const rel=[...i.tags,...i.parts].flatMap(n=>pastSyn?.[n]||[]);i._hay=norm([i.id,i.title,i.short,i.text,...i.tags,...i.parts,...rel].join(' '));i._hayNs=i._hay.replace(/\s+/gu,'');}return i;};
  function addPastWords(input){
    if(panels.tab==='textbooks'){pastFilter.bookq=input.value.trim();store.set('past',pastFilter);pastRefocus=true;renderPast();return;}
    const incoming=splitWords(input.value);if(!incoming.length)return;
    const joined=[...new Set([...pastFilter.tokens,...incoming])];
    if(joined.length>3){api.status?.('검색어는 최대 세 단어입니다. 단어를 줄여 주세요.',true);return false;}
    pastFilter.tokens=joined;pastFilter.query='';store.set('past',pastFilter);renderPast();
  }
  // 기출 카드 그림: 화면에 들어오는 것부터 문항 번호~선지 번호 줄로 잘라(past-crop.js) 넣는다. 그림 칸은 정사각 고정이라 읽혀도 칸이 움직이지 않는다(긴 문항은 아래만 잘림).
  let pastResetScroll=false;
  function loadThumbs(body){
    const list=body.querySelector('.past-list');if(!list)return;
    if(pastResetScroll){list.scrollTop=0;pastResetScroll=false;}
    const words=pastFilter.tokens.slice(),key=words.join('\u0001');
    // 형광펜은 검색어가 바뀔 때마다 다시 칠한다 — 결과 목록이 같아 카드를 그대로 다시 붙여도(pastCache) 예전 검색어 그림이 남지 않게.
    // 원래 카드 그림(data-base)으로 돌아간 뒤 새 검색어로 칠하고, 칠할 자리가 없으면 원래 그림 그대로.
    const mark=img=>{if(img.dataset.words===key)return;img.dataset.words=key;const pic=img.closest('.past-pic');pic?.removeAttribute('data-marked');
      if(img.dataset.base&&img.src!==img.dataset.base&&!img.dataset.fixed)img.src=img.dataset.base;else if(img.dataset.fixed)img.src=img.dataset.fixed;
      const i=words.length&&pastItem(img.dataset.pastThumb);if(!i?.publicPath||!Array.isArray(i.box))return;pic?.setAttribute('data-marking','');
      markedQuestion(i,words).then(r=>{if(r&&img.isConnected&&img.dataset.words===key){img.src=r.url;pic?.setAttribute('data-marked',r.count);}}).catch(()=>{}).finally(()=>{if(img.dataset.words===key)pic?.removeAttribute('data-marking');});};
    // 그림 픽셀로 자르기가 실패하면(쪽 번호·저작권까지 남은 원본) 원본 PDF 글자 위치로 문항만 다시 자른다(시안 28).
    const fix=img=>{const i=pastItem(img.dataset.pastThumb);if(!i?.publicPath||!Array.isArray(i.box))return;croppedQuestion(i).then(r=>{if(!r||!img.isConnected)return;img.dataset.fixed=r.url;if(!img.closest('[data-marked]'))img.src=r.url;}).catch(()=>{});};
    const show=img=>{if(img.dataset.loading)return;img.dataset.loading='1';croppedPastImage(img.dataset.card).then(src=>{if(img.isConnected){img.src=src;img.dataset.base=src;if(src===img.dataset.card)fix(img);mark(img);}else delete img.dataset.loading;});};
    // 이미 그림이 있는 카드(다시 붙인 목록)는 검색어만 다시 칠한다.
    list.querySelectorAll('img[data-card][data-base]').forEach(mark);
    if(!('IntersectionObserver' in window)){list.querySelectorAll('img[data-card]').forEach(show);return;}
    const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){io.unobserve(e.target);show(e.target);}}),{root:list,rootMargin:'400px 0px'});
    list.querySelectorAll('img[data-card]').forEach(img=>io.observe(img));
  }
  // 교과서: 5E 공유 자료(assets/pdf-library/catalog-bootstrap.json)의 「교과서」 PDF를 미리 만들어 둔 쪽 그림(previews/{sha}/{쪽}.webp)으로 본다.
  async function loadBooks(){
    books||=await fetch(new URL('../../pdf-library/catalog-bootstrap.json',import.meta.url)).then(r=>r.ok?r.json():null).then(d=>{const p=d?.payload;if(!p)return [];
      return p.catalog.documents.filter(x=>/\/교과서\//.test(x.source?.locator||'')).map(x=>{const path=x.source.locator.split('/').slice(1).join('/');return {id:x.id,title:x.title.replace(/\.pdf$/i,''),pages:x.pageCount,sha:p.checksums?.files?.[path]||'',path};}).filter(b=>b.sha);}).catch(()=>[]);
    return books;
  }
  const bookPage=(b,n,thumb)=>pagePreviewUrl(b.sha,`${n}${thumb?'-thumb':''}.webp`);
  // 별표·메모(10-23 지적 1·2): 이 기기에만 저장. 키는 기출 'past:<id>', 내 문항 'q:<id>'.
  const marks={stars:()=>store.get('stars',{}),memos:()=>store.get('memos',{}),
    star(key){const s=marks.stars();if(s[key])delete s[key];else s[key]=Date.now();store.set('stars',s);return !!s[key];},
    memo(key,v){const m=marks.memos();if(String(v).trim())m[key]=String(v);else delete m[key];store.set('memos',m);}};
  const starBtn=(key,cls='lp-star')=>{const on=!!marks.stars()[key];return `<button type="button" class="${cls}" data-cvstar="${E(key)}" aria-pressed="${on}" aria-label="${on?'별표 빼기':'별표'}" title="${on?'별표 빼기':'별표 — 「★ 별표만」으로 모아 보기'}">${ICON.star}</button>`;};
  // 「변형」 단계(지적 4): 앱의 처리 단계 글 → 세 단계(스캔 → 문항 카드 → 한글 조판).
  const STEPS=['문항 스캔','문항 카드 작성','한글 조판 작성'];
  const stepOf=stage=>/카드 여는|조판/.test(stage||'')?2:/한글 문항/.test(stage||'')?1:0;
  const stepsHtml=(id,stage)=>`<ol class="lp-steps" data-steps="${E(id)}">${STEPS.map((n,i)=>`<li data-at="${i<stepOf(stage)?'done':i===stepOf(stage)?'now':''}">${i+1}. ${n}</li>`).join('')}</ol>`;
  const searchHtml=(placeholder,n)=>`<label class="lp-search">${ICON.search}<span class="lp-tokens">${pastFilter.tokens.map(w=>`<button type="button" class="lp-token" data-cvtoken="${E(w)}" aria-label="${E(w)} 단어 삭제" title="${E(w)} 단어 삭제">${E(w)}<span aria-hidden="true">×</span></button>`).join('')}</span><input data-cvpast="query" value="${E(pastFilter.query)}" placeholder="${placeholder}" aria-label="검색할 단어 입력(Enter로 색인 추가, 최대 3개)">${n}</label>`;
  function fillHead(search,adv,count){
    requestAnimationFrame(()=>{const t=root.querySelector('[data-cvslot="search"] .lp-tokens');if(t)t.scrollLeft=t.scrollWidth;}); // 11-22: 좁은 칸에서도 마지막 조각과 입력칸이 보이게
    // 검색창은 조각·안내 글이 그대로면 바꾸지 않고 문항 수만 고친다 — 치는 중에 입력칸을 새로 만들지 않게(초점·글자 유지, 다시 그리기 줄임).
    const s=root.querySelector('[data-cvslot="search"]');
    if(s){const sig=search.replace(/ value="[^"]*"/,'').replace(/<span class="lp-n"[^>]*>[^<]*<\/span>/,'');const n=s.querySelector('.lp-n'),m=search.match(/<span class="lp-n"[^>]*>([^<]*)<\/span>/);
      const inp=s.querySelector('[data-cvpast="query"]');if(s.dataset.sig===sig&&inp){if(n&&m)n.textContent=m[1].replace(/&amp;/g,'&');const v=(search.match(/ value="([^"]*)"/)?.[1]||'').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');if(inp.value.trim()!==v)inp.value=v;}else{s.innerHTML=search;s.dataset.sig=sig;}}
    const pop=root.querySelector('[data-cvslot="adv"]'),was=pop?.contains(document.activeElement)?document.activeElement.dataset.cvpast:'';if(pop)pop.innerHTML=adv;
    if(was)pop.querySelector(`[data-cvpast="${was}"]`)?.focus({preventScroll:true});// 상세검색에서 고른 칸으로 커서를 돌려놓는다
    const n=root.querySelector('[data-cvslot="advn"]');if(n){n.textContent=count;n.hidden=!count;}
  }
  let pastCache={html:'',node:null},pastRender=0;
  async function renderPast(){
    const body=root.querySelector('[data-cvbody="past"]');if(!body)return;
    const renderId=++pastRender;
    const typing=pastRefocus||document.activeElement?.dataset?.cvpast==='query',f=pastFilter;pastRefocus=false;
    const refocus=()=>{if(typing){const n=root.querySelector('[data-cvpast="query"]');if(n){n.focus();n.setSelectionRange(n.value.length,n.value.length);}}};
    if(panels.tab==='textbooks'){
      const list=await loadBooks();if(!body.isConnected||panels.tab!=='textbooks')return;
      // 교과서 쪽 번호는 기출 검색어(query)와 따로 둔다(bookq) — 칸을 바꿔도 서로의 검색창에 남지 않게(10-28).
      const bq=f.bookq??'',b=list.find(v=>v.id===f.book)||list[0],p=picksHtml(),from=Math.max(1,Math.min(b?.pages||1,Number(bq)||1));
      fillHead(`<label class="lp-search">${ICON.search}<input data-cvpast="query" value="${E(bq)}" placeholder="쪽 번호" inputmode="numeric" aria-label="쪽 번호로 가기"><span class="lp-n">${b?b.pages+'쪽':''}</span></label>`,
        `<label>교과서<select data-cvpast="book" aria-label="교과서">${list.map(v=>`<option value="${E(v.id)}"${v===b?' selected':''}>${E(v.title)} · ${v.pages}쪽</option>`).join('')}</select></label><p class="lp-adv-note">5E 공유 자료의 교과서입니다. 쪽 번호를 치면 그 쪽부터 보입니다.</p>`,0);
      if(b&&f.bookview==='page'){const n=Math.max(1,Math.min(b.pages,/^\d+$/.test(bq)?Number(bq):Number(f.bookpage)||1));renderBookPage(body,list,b,n);refocus();return;}
      const pages=b?Array.from({length:Math.min(60,b.pages-from+1)},(_,k)=>from+k):[];
      body.innerHTML=`<div class="past-list">${p}${pages.map(n=>`<figure class="past book" data-book="${E(b.id)}" data-page="${n}"><div class="past-pic"><img loading="lazy" src="${E(bookPage(b,n,true))}" data-full="${E(bookPage(b,n))}" alt="${E(b.title)} ${n}쪽"></div><figcaption><b>${E(b.title)} ${n}쪽</b><span class="acts"><button type="button" class="mini" data-cvbooklink="${n}" title="이 쪽을 근거로 연결">${ICON.link}<span>근거</span></button></span></figcaption></figure>`).join('')}${!p&&!pages.length?'<p class="lp-count">교과서를 찾지 못했습니다. 「5E 라이브러리」에서 쪽이나 영역을 골라 가져올 수 있습니다.</p>':''}</div>`;
      refocus();reopenZoom();return;
    }
    let items;try{if(!pastItems)body.innerHTML='<p class="lp-count">기출 목록을 불러오는 중…</p>';
      const code={물리학Ⅰ:'p1',물리학Ⅱ:'p2',화학Ⅰ:'c1',화학Ⅱ:'c2',생명과학Ⅰ:'b1',생명과학Ⅱ:'b2',지구과학Ⅰ:'e1',지구과학Ⅱ:'e2'}[f.subject];items=await loadPast(code?[code]:[],f.source||'',renderId);}
    catch{if(renderId===pastRender)body.innerHTML='<p class="lp-count">기출 목록을 불러오지 못했습니다.</p>';return;}
    if(renderId!==pastRender||!body.isConnected||panels.tab!=='past')return;
    const subjects=pastIndex.subjects.map(v=>v[1]),parts=[...new Set(items.flatMap(i=>i.parts))].sort(),years=[...new Set(items.map(i=>i.year))].sort((a,b)=>b-a);
    const words=[...new Set([...f.tokens,...splitWords(f.query)])];
    // 단원 칸은 지금 과목의 단원만 보여 준다. 과목이 바뀌어 없는 단원이 남아 있으면 칸은 「전체」인데 0문항이 나왔다(M19).
    if(f.part&&!parts.includes(f.part)){f.part='';store.set('past',pastFilter);}
    let list=items.filter(i=>(!f.part||i.parts.includes(f.part))&&(!f.year||String(i.year)===String(f.year))&&(!words.length||(hay(i),words.every(w=>i._hay.includes(w)||i._hayNs.includes(w)))));
    if(words.length){const sc=new Map(list.map(i=>[i,pastScore(i,words)]));list.sort((a,b)=>sc.get(b)-sc.get(a));}
    {const S=marks.stars(),M=marks.memos();if(f.mark==='star')list=list.filter(i=>S['past:'+i.id]);else if(f.mark==='memo')list=list.filter(i=>M['past:'+i.id]);}
    const total=pastIndex.subjects.reduce((n,v)=>n+v[2],0);
    const sel=(k,vals,label)=>`<label>${label}<select data-cvpast="${k}" aria-label="${label}"><option value="">전체</option>${vals.map(v=>`<option${String(f[k])===String(v)?' selected':''}>${E(v)}</option>`).join('')}</select></label>`;
    const thumb=i=>{const card=i.card||examCardUrl(i.id,pastIndex.cards),local=i.hasFigure?examFigureUrl(i.id):'';
      return `<div class="past-pic"><img alt="${E(i.title)}" data-past-thumb="${E(i.id)}" data-card="${E(card)}" data-fallback="${E(local)}"></div>`;};
    fillHead(searchHtml(f.tokens.length?'단어 더하기':'단어+Enter',`<span class="lp-n" title="기출 ${total.toLocaleString()}문항 중">${list.length.toLocaleString()}문항</span>`),
      sel('subject',subjects,'과목')+sel('part',parts,'단원')+sel('year',years,'연도')+`<label>시험<select data-cvpast="source" aria-label="시험">${EXAM_SOURCES.map(([value,label])=>`<option value="${value}"${(f.source||'')===value?' selected':''}>${label}</option>`).join('')}</select></label>`+`<label>모아 보기<select data-cvpast="mark" aria-label="모아 보기"><option value="">모두</option><option value="star"${f.mark==='star'?' selected':''}>★ 별표만</option><option value="memo"${f.mark==='memo'?' selected':''}>메모 있음</option></select></label>`+`<div class="lp-adv-foot"><span>학평은 수능 대비 학년도 기준</span><button type="button" class="mini" data-cvadvclear>모두 지우기</button></div>`,
      ['subject','part','year','source','mark'].filter(k=>f[k]).length);
    if(f.view==='page'){renderPastPage(body,items,list,'');return;}
    const html=`<div class="past-list${pastPick.size?' lp-picking':''}">${picksHtml()}${list.slice(0,40).map(i=>`<figure class="past${pastPick.has(i.id)?' sel':''}"${api.pastBusy?.()?.id===i.id?' data-busy':''}>${thumb(i)}<button type="button" class="past-check" data-cvpick="${E(i.id)}" aria-pressed="${pastPick.has(i.id)}" aria-label="고르기" title="고르기 — 여러 개 골라 한 번에 변형">${CHECK}</button>${starBtn('past:'+i.id)}${api.pastBusy?.()?.id===i.id?pastBusyHtml(api.pastBusy().stage):''}<figcaption><b title="${E([i.title,...i.parts,...i.tags.slice(0,3)].join(' · '))}">${E(i.short)}</b>${marks.memos()['past:'+i.id]?'<i class="lp-memo-dot" title="메모 있음"></i>':''}<span class="acts"><button type="button" class="mini" data-cvlink="${E(i.id)}" title="이 문항의 근거로 연결">${ICON.link}<span>근거</span></button>${(busy=>`<button type="button" class="mini go-mini" data-cvconvert="${E(i.id)}" title="편집 가능한 한글 문항으로 바꿔 새 문항 카드로 엽니다(AI 없음)"${busy?' aria-busy="true"':''}>${busy?busyHtml(busy.stage):'변형'}</button>`)(api.pastBusy?.()?.id===i.id&&api.pastBusy())}</span></figcaption></figure>`).join('')}</div>`;
    // 카드를 다시 그려도 기출 목록 내용이 같으면 그 전 목록(이미 받은 그림 포함)을 그대로 다시 붙인다 — 매번 새로 만들면
    // 그림 40장을 다시 받고 레이아웃을 다시 계산해 「근거로 연결」 같은 작은 수정에도 화면이 60ms쯤 멈췄다.
    // 붙여 두었던 목록에 「변형」 진행 표시(「카드 여는 중」)가 남아 있을 수 있다 — 변형이 끝날 때 화면에 없던 복사본은 지워지지 않았다(10-27 지적).
    if(html===pastCache.html&&pastCache.node){if(!api.pastBusy?.())clearPastBusy(pastCache.node);body.replaceChildren(pastCache.node);api.markQueued?.(body);pickSync();loadThumbs(body);refocus();reopenZoom();oneMode();return;}
    body.innerHTML=html;pastCache={html,node:body.firstElementChild};api.markQueued?.(body);pickSync();
    loadThumbs(body);refocus();reopenZoom();oneMode();
  }
  // 고르기 표시 맞추기: 그림 테두리·동그라미, 아래 띠(「N개 고름 · 모두 고르기 · 고르기 취소 · N개 변형」). 목록을 새로 그리지 않고 고친다.
  function pickSync(){const list=root.querySelector('.cv-left .past-list');if(!list)return;
    for(const id of [...pastPick])if(!list.querySelector(`[data-cvpick="${CSS.escape(id)}"]`))pastPick.delete(id);
    list.classList.toggle('lp-picking',pastPick.size>0);
    for(const b of list.querySelectorAll('[data-cvpick]')){const on=pastPick.has(b.dataset.cvpick);b.setAttribute('aria-pressed',String(on));b.closest('figure.past')?.classList.toggle('sel',on);}
    let bar=list.parentElement.querySelector(':scope > .lp-selbar');
    if(!pastPick.size){bar?.remove();return;}
    if(!bar){bar=document.createElement('div');bar.className='lp-selbar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','고른 기출');list.after(bar);}
    bar.innerHTML=`<b>${pastPick.size}개 고름</b><span class="sp"></span><button type="button" class="mini" data-cvpickall>모두 고르기</button><button type="button" class="mini" data-cvpickclear>고르기 취소</button><button type="button" class="mini go-mini" data-cvpickgo>${pastPick.size}개 변형</button>`;}
  const pickIds=()=>[...root.querySelectorAll('.cv-left .past-list [data-cvpick]')].map(b=>b.dataset.cvpick);
  function togglePick(id,range){const ids=pickIds(),n=ids.indexOf(id);
    if(range&&pastAnchor>=0&&n>=0){const [a,b]=pastAnchor<n?[pastAnchor,n]:[n,pastAnchor];for(const k of ids.slice(a,b+1))pastPick.add(k);}
    else if(pastPick.has(id))pastPick.delete(id);else pastPick.add(id);
    pastAnchor=n;if(pastPick.has(id))api.prefetchPast?.(pastItem(id));pickSync();}
  function pickGo(){const ids=pickIds().filter(id=>pastPick.has(id)),items=ids.map(pastItem).filter(Boolean);pastPick.clear();pastAnchor=-1;pickSync();if(items.length)api.convertMany?.(items);}
  // 쪽 종이(시안 30·31): 원본 PDF 쪽 + 검색어 형광펜 + 이미 건 근거 자리(주황) + 끌어서 고를 수 있는 글자 층.
  function mountPaper(paper,o,alive=()=>true){
    const width=Math.max(240,paper.clientWidth||300),saved=(q()?.references||[]).filter(r=>r.source?.path===o.path&&r.source.page===o.page).flatMap(r=>r.source.rects||[]);
    return renderPdfPage(o.path,o.page,o.words||[],width,{sha:o.kind==='textbook'?o.sha:'',saved}).then(r=>{if(!alive()||!paper.isConnected)return null;
      const sheet=document.createElement('div');sheet.className='lp-sheet';sheet.append(r.canvas,r.layer);paper.replaceChildren(sheet);paper.dataset.marked=r.count;
      paper._src={...o,sha:o.sha||r.sha,fp:r.fp};paper.dataset.selectable=r.textItems?'1':'0';
      if(!r.textItems)paper.insertAdjacentHTML('beforeend','<span class="lp-paper-note">이 쪽은 PDF에 글자 정보가 없어 글을 끌어 고를 수 없습니다 · 「이 쪽을 근거로」는 쓸 수 있습니다</span>');
      return r;});
  }
  function renderBookPage(body,list,b,pageNo){
    pastCache={html:'',node:null};
    body.innerHTML=`<div class="past-list lp-pageview"><div class="lp-viewbar"><select data-cvpast="book" aria-label="교과서">${list.map(v=>`<option value="${E(v.id)}"${v===b?' selected':''}>${E(v.title)} · ${v.pages}쪽</option>`).join('')}</select>
      <span class="lp-pnav"><button type="button" data-cvbookstep="-1" aria-label="이전 쪽"${pageNo<=1?' disabled':''}>‹</button><span data-cvslot="pageno">${pageNo} / ${b.pages}쪽</span><button type="button" data-cvbookstep="1" aria-label="다음 쪽"${pageNo>=b.pages?' disabled':''}>›</button></span>
      <button type="button" class="lp-pageref" data-cvpageref title="이 쪽 전체를 근거로 연결">이 쪽을 근거로</button><a class="lp-pdf" href="${E(pdfHref(b.path,pageNo))}" target="_blank" rel="noopener" title="교과서 PDF 원본을 새 창에서 열기">PDF</a></div>
      <div class="lp-paper" data-cvpaper><img class="lp-fallback" src="${E(bookPage(b,pageNo))}" alt="${E(b.title)} ${pageNo}쪽"><span class="lp-paper-wait over"><i aria-hidden="true"></i>원본 PDF 여는 중 · 열리면 글을 끌어 근거로 고를 수 있습니다</span></div>
      <p class="lp-count">쪽 위의 글을 마우스로 끌어 고르면 「근거로 추가」 창이 뜹니다.</p></div>`;
    const paper=body.querySelector('[data-cvpaper]'),seq=++pastPageSeq,src={path:b.path,page:pageNo,title:b.title,kind:'textbook',sha:b.sha,bookId:b.id};
    mountPaper(paper,src,()=>seq===pastPageSeq).catch(()=>{if(seq!==pastPageSeq||!paper.isConnected)return;paper._src=src;
      paper.querySelector('.lp-paper-wait')?.replaceWith(Object.assign(document.createElement('span'),{className:'lp-paper-note',textContent:'원본 PDF를 열지 못해 미리보기 그림을 보입니다 · 「이 쪽을 근거로」는 쓸 수 있습니다'}));});
  }
  // 근거 고르기 창(시안 31): 쪽의 글을 끌어 고르거나 「이 쪽을 근거로」를 누르면 뜬다. 고른 글·무엇의 근거인지·메모를 받아
  // 파일·쪽·원본 지문·고른 글 위치와 함께 문항 근거로 저장한다(출제 오류 시비·자기 검토 대비).
  let evPending=null;
  const evTargets=x=>{const out=[['question','문항 전체'],['passage','지문'],['ask','발문']];bogiOf(x)?.lines?.forEach(l=>out.push([l.id,'보기 '+l.label]));if(!['서술형'].includes(x.type)&&x.style!=='대응표')x.choices?.forEach((c,i)=>out.push([c.id,'선지 '+NUM[i]]));return out;};
  const evTargetName=(x,t)=>evTargets(x).find(v=>v[0]===t)?.[1]||'문항';
  function evOpen(ev){
    const x=q(),lib=root.querySelector('.cv-left');if(!x||!lib)return;evPending=ev;lib.querySelector('.ev-pop')?.remove();
    const lr=lib.getBoundingClientRect(),top=ev.anchor?Math.max(52,Math.min(lr.height-250,ev.anchor.bottom-lr.top+8)):52;
    lib.insertAdjacentHTML('beforeend',`<div class="ev-pop" role="dialog" aria-label="근거로 추가" style="top:${Math.round(top)}px"><div class="ev-h"><b>${ev.text?'고른 글을 근거로':'이 쪽 전체를 근거로'}</b><span>${E(ev.src.title)} ${ev.src.page}쪽</span></div>${ev.text?`<q>${E(ev.text.slice(0,300))}${ev.text.length>300?'…':''}</q>`:''}
      <label>무엇의 근거<select data-evtarget>${evTargets(x).map(([v,t])=>`<option value="${E(v)}">${E(t)}</option>`).join('')}</select></label><input data-evnote placeholder="메모(선택) 예: ㄷ의 근거 — ATP 저장" aria-label="메모">
      <div class="acts"><button type="button" class="mini" data-evcancel>취소</button><button type="button" class="mini go-mini" data-evadd>근거로 추가</button></div></div>`);
    lib.querySelector('.ev-pop [data-evtarget]').focus({preventScroll:true});
  }
  document.addEventListener('mouseup',()=>setTimeout(()=>{const sel=getSelection();if(!sel||sel.isCollapsed||!sel.rangeCount)return;const text=sel.toString().replace(/\s+/g,' ').trim();if(!text)return;
    const rg=sel.getRangeAt(0),node=rg.commonAncestorContainer,layer=(node.nodeType===1?node:node.parentElement)?.closest?.('.textLayer')||(node.nodeType===1&&node.querySelector?.('.textLayer')&&null);
    const paper=(layer||rg.startContainer.parentElement?.closest('.textLayer'))?.closest('[data-cvpaper]');if(!paper?._src||!root.contains(paper))return;
    const pr=paper.querySelector('.lp-sheet').getBoundingClientRect(),rects=[...rg.getClientRects()].filter(r=>r.width>1&&r.height>1&&r.left>=pr.left-1&&r.right<=pr.right+1).map(r=>({x:+((r.left-pr.left)/pr.width).toFixed(4),y:+((r.top-pr.top)/pr.height).toFixed(4),w:+(r.width/pr.width).toFixed(4),h:+(r.height/pr.height).toFixed(4)})).slice(0,40);
    evOpen({src:paper._src,text,rects,anchor:rg.getBoundingClientRect()});},0));
  // 쪽 보기(시안 17): 검색 결과에 나온 시험지를 원본 쪽 그대로 보고 넘긴다(공개 게이트웨이, 로그인 없음). 검색어는 형광펜(18).
  // 아래에는 그 쪽에 있는 문항이 나와 「근거·변형」을 바로 쓴다. 「PDF」는 시험지 원본을 새 창에서 연다.
  let pastPageSeq=0;
  function renderPastPage(body,items,list,seg){
    const f=pastFilter,exams=[];for(const i of list){if(i.publicPath&&!exams.some(x=>x.pdfFile===i.pdfFile))exams.push(i);}
    // 시험지 고르기: 최신 연도부터, 같은 해는 수능 → 9월 → 6월, 과목 이름순. [연도 ▾][시험 ▾][과목 ▾] 세 칸으로 나눠 고른다(한 목록에 다 늘어놓으면 찾기 어려움).
    exams.sort((a,b)=>b.year-a.year||Number(b.month)-Number(a.month)||String(a.subjectLabel).localeCompare(String(b.subjectLabel),'ko'));
    pastCache={html:'',node:null};
    if(!exams.length){body.innerHTML=`<div class="past-list"><div class="lp-viewbar">${seg}</div><p class="lp-count">볼 시험지가 없습니다. 검색어나 상세검색을 바꿔 보세요.</p></div>`;return;}
    const ex=exams.find(x=>x.pdfFile===f.pagefile)||exams[0],first=list.find(i=>i.pdfFile===ex.pdfFile),pageNo=Math.max(1,(ex.pdfFile===f.pagefile&&Number(f.pageno))||first?.page||1);if(f.pagefile!==ex.pdfFile||f.pageno!==pageNo){f.pagefile=ex.pdfFile;f.pageno=pageNo;store.set('past',f);}
    const examName=i=>`${i.year}학년도 ${MONTH[i.month]||i.month+'월'} ${i.subjectLabel}`;
    const onPage=items.filter(i=>i.pdfFile===ex.pdfFile&&Number(i.page)===pageNo).sort((a,b)=>(+a.no)-(+b.no)),hits=new Set(list.map(i=>i.id));
    const busy=api.pastBusy?.();
    body.innerHTML=`<div class="past-list lp-pageview"><div class="lp-viewbar">${seg}${(()=>{const firstOf=fn=>exams.find(fn)?.pdfFile,years=[...new Set(exams.map(x=>x.year))],months=[...new Set(exams.filter(x=>x.year===ex.year).map(x=>String(x.month)))],subs=exams.filter(x=>x.year===ex.year&&String(x.month)===String(ex.month));
        return `<span class="lp-exam-pick"><select data-cvpast="pagefile" aria-label="연도">${years.map(y=>`<option value="${E(firstOf(x=>x.year===y))}"${y===ex.year?' selected':''}>${y}학년도</option>`).join('')}</select><select data-cvpast="pagefile" aria-label="시험">${months.map(m=>`<option value="${E(firstOf(x=>x.year===ex.year&&String(x.month)===m))}"${m===String(ex.month)?' selected':''}>${E(MONTH[m]||m+'월')}</option>`).join('')}</select><select data-cvpast="pagefile" aria-label="과목">${subs.map(x=>`<option value="${E(x.pdfFile)}"${x===ex?' selected':''}>${E(x.subjectLabel)}</option>`).join('')}</select></span>`;})()}
      <span class="lp-pnav"><button type="button" data-cvpagestep="-1" aria-label="이전 쪽"${pageNo<=1?' disabled':''}>‹</button><span data-cvslot="pageno">${pageNo}쪽</span><button type="button" data-cvpagestep="1" aria-label="다음 쪽" disabled title="원본 시험지를 받는 중">›</button></span>
      <button type="button" class="lp-pageref" data-cvpageref title="이 쪽 전체를 근거로 연결">이 쪽을 근거로</button><a class="lp-pdf" href="${E(pdfHref(ex.publicPath,pageNo))}" target="_blank" rel="noopener" title="시험지 PDF 원본을 새 창에서 열기">PDF</a></div>
      <div class="lp-paper" data-cvpaper><span class="lp-paper-wait"><i aria-hidden="true"></i>원본 시험지 받는 중…</span></div>
      <div class="lp-qchips">${onPage.length?`<span class="lp-qnote">이 쪽의 문항</span>${onPage.map(i=>`<span class="lp-q${hits.has(i.id)?' on':''}" title="${E(i.title)}"><b>${E(i.no)}번</b><button type="button" class="mini" data-cvlink="${E(i.id)}" title="이 문항의 근거로 연결">${ICON.link}<span>근거</span></button><button type="button" class="mini go-mini" data-cvconvert="${E(i.id)}" title="편집 가능한 한글 문항으로 바꿔 새 문항 카드로 엽니다(AI 없음)"${busy?.id===i.id?' aria-busy="true"':''}>${busy?.id===i.id?busyHtml(busy.stage):'변형'}</button></span>`).join('')}`:'<span class="lp-qnote">이 쪽에는 색인된 문항이 없습니다</span>'}</div></div>`;
    api.markQueued?.(body);
    const paper=body.querySelector('[data-cvpaper]'),seq=++pastPageSeq;
    mountPaper(paper,{path:ex.publicPath,page:pageNo,words:f.tokens.slice(),title:examName(ex),kind:'past'},()=>seq===pastPageSeq).then(r=>{if(!r||seq!==pastPageSeq)return;
      if(pageNo>r.pages){pastFilter.pageno=r.pages;store.set('past',pastFilter);renderPast();return;}
      const n=body.querySelector('[data-cvslot="pageno"]');if(n)n.textContent=`${pageNo} / ${r.pages}쪽`;const next=body.querySelector('[data-cvpagestep="1"]');if(next){next.disabled=pageNo>=r.pages;next.title='';}})
      // 쪽 수를 알기 전에는 › 를 끈다(코드 점검 10-21 하: 마지막 쪽 뒤로도 넘어갔다). 받지 못하면 다시 켜 쪽은 넘길 수 있게.
      .catch(()=>{const next=body.querySelector('[data-cvpagestep="1"]');if(next){next.disabled=false;next.title='';}if(seq===pastPageSeq&&paper.isConnected)paper.innerHTML='<span class="lp-paper-wait err">원본 시험지를 받지 못했습니다. 잠시 뒤 다시 누르거나 「PDF」로 열어 보세요.</span>';});
  }



  // AI: 이 문항과 대화하며 설계·수정·검토한다. 변경안은 「적용」을 눌러야 문항에 들어간다.
  const AXIS_STATE={none:'미검토',pass:'통과',issue:'문제 있음',unverified:'확인 필요',stale:'다시 검토'};
  const PATH_LABEL={ask:'발문',passage:'지문',explanation:'해설',modelAnswer:'모범 답안',intent:'출제 의도',standardCode:'성취기준',answer:'정답',choices:'선지 전체',bogi:'보기',choice:'선지',block:'구성',table:'표',type:'유형',points:'배점'};
  const changeLine=c=>{const where=c.path==='bogi'&&c.line!==undefined?`보기 ${typeof c.line==='number'?['ㄱ','ㄴ','ㄷ','ㄹ','ㅁ'][c.line]:c.line}`:c.path==='choice'?`선지 ${NUM[Number(c.index)]||''}`:c.path==='answer'?'정답':c.id?`${PATH_LABEL[c.path]} ${c.id}`:PATH_LABEL[c.path]||c.path;
    const value=c.path==='answer'?NUM[Number(c.value)-1]||c.value:c.path==='table'?`${c.cells?.length||0}행 표`:String(c.value??'');return `<li><b>${E(where)}</b> ${E(value.length>240?value.slice(0,240)+'…':value)}</li>`;};
  function authoringStrip(x){
    const a=x.authoring;if(!a)return '';
    const axes=AXES.map(k=>`<span class="ax ax-${a.review.axes[k].status}" title="${E(a.review.axes[k].note||'')}">${AXIS_LABEL[k]} · ${AXIS_STATE[a.review.axes[k].status]}</span>`).join('');
    const stale=a.stale.length?`<p class="au-stale">다시 확인: ${a.stale.map(s=>`<span title="${E(s.reason)}">${E(labelOf(x,s.target))}</span>`).join(' · ')}</p>`:'';
    const pending=a.requirements.pending.length?`<p class="au-pending">확인 필요: ${a.requirements.pending.map(E).join(' · ')}</p>`:'';
    const open=a.issues.filter(i=>i.status==='open');
    const history=a.history.length>1?`<details class="au-history"><summary>수정 이력 ${a.history.length}개</summary><ol>${[...a.history].reverse().map(h=>`<li><span>버전 ${h.revision} · ${({ai:'AI 변경안',teacher:'직접 수정',revert:'되돌리기',import:'시작'})[h.by]}</span> ${E(h.summary)}${h.revision!==a.revision?` <button type="button" class="mini" data-cvrevert="${h.revision}">이 버전으로</button>`:' <em>지금</em>'}</li>`).join('')}</ol></details>`:'';
    const issues=open.length?`<details class="au-issues"><summary>남은 쟁점 ${open.length}개</summary><ul>${open.map(i=>`<li>${E(i.text)}</li>`).join('')}</ul></details>`:'';
    const fp=api.figurePending?.(x),staleFig=new Set(a.stale.filter(t=>t.target.startsWith('figure:')).map(t=>t.target.slice(7)));
    const figs=a.figures.length||fp?`<div class="au-figlist">${a.figures.map(f=>{const b=x.blocks.find(v=>v.id===f.blockId);return `<div class="au-figrow${staleFig.has(f.blockId)?' stale':''}"><b>${E(b?.label||'그림')}</b> <span>${f.kind==='graph'?'그래프 · 편집 가능':'그림 · 비트맵'}${staleFig.has(f.blockId)?' · 조건이 바뀜, 다시 확인':''}</span> <button type="button" class="mini" data-cvremake="${E(f.blockId)}">다시 만들기</button>${f.kind==='graph'&&f.graph?` <button type="button" class="mini" data-cvgraphedit="${E(f.blockId)}">그래프 편집</button>`:''}</div>`;}).join('')}${fp?`<div class="au-figrow pending">${fp.kind==='graph'?'그래프를':'그림을'} 만드는 중… <span class="au-elapsed" data-since="${E(fp.at)}"></span></div>`:''}</div>`:'';
    return `<div class="au-strip"><div class="au-axes"><b>버전 ${a.revision}</b>${axes}</div>${stale}${pending}${figs}${issues}${history}</div>`;
  }
  function aiMessage(x,m,i){
    if(m.role==='me')return `<div class="msg me">${E(m.text)}</div>`;
    const p=m.proposalId?x.authoring?.proposals.find(p=>p.id===m.proposalId):null;
    const proposal=p?`<div class="suggest proposal${p.state!=='current'?' old':''}"><div class="sg-head">변경안${p.state!=='current'?' · 지난 버전 기준':''}</div><p>${E(p.summary)}</p><ul class="chg">${p.changes.slice(0,20).map(changeLine).join('')}</ul><div class="sg-act"><button type="button" class="mini go-mini" data-cvprop="${E(p.id)}" data-act="apply">적용</button><button type="button" class="mini" data-cvprop="${E(p.id)}" data-act="reject">거절</button></div></div>`:m.proposalId?'<p class="sg-done">변경안을 처리했습니다.</p>':'';
    const questions=m.questions?.length?`<ul class="ask-back">${m.questions.map(q=>`<li>${E(q)}</li>`).join('')}</ul>`:'';
    const items=m.items?.length?`<ol class="rv">${m.items.map(it=>`<li>${it.field?`<b>${E(it.field)}</b> `:''}${E(it.text)}</li>`).join('')}</ol>`:'';
    const notes=m.notes?.length?`<ul class="au-notes">${m.notes.map(n=>`<li>${E(n)}</li>`).join('')}</ul>`:'';
    const ev=m.evidence?.length?`<details class="au-ev"><summary>근거 ${m.evidence.length}개</summary><ul>${m.evidence.map(e=>`<li><b>${E(JUDGEMENT_LABEL[e.judgement]||e.judgement)}</b> ${E(e.target)} · ${E(e.claim)}${e.title?` <span>(${E(e.title)})</span>`:''}</li>`).join('')}</ul></details>`:'';
    const figs=m.figures?.length?`<div class="au-figs">${m.figures.map((f,j)=>`<div class="au-fig"><b>${f.kind==='graph'?'그래프':'그림'} · ${E(f.slot)}</b><p>${E(f.description)}</p><button type="button" class="mini go-mini" data-cvfig="${i}:${j}">${f.kind==='graph'?'그래프 만들기':'그림 만들기'}</button></div>`).join('')}</div>`:'';
    const meta=m.meta?.model?`<span class="au-meta">${E(m.meta.model)} · ${Math.round((m.meta.ms||0)/1000)}초${m.meta.live?'':' · 대역 응답'}</span>`:'';
    const legacy=m.suggestion?`<div class="suggest"><div class="sg-head">${E(m.suggestion.field)} · 제안</div><p>${E(m.suggestion.text)}</p><div class="sg-act"><button type="button" class="mini go-mini" data-ai-apply="${i}">적용</button></div></div>`:'';
    // 연결 안 됨 안내에는 5E의 연결 화면(설치 안내·GPT 로그인)을 여는 단추를 붙인다(카드 화면에는 로그인 단추가 따로 없음).
    // 11-22: 설치·로그인이 없어 멈춘 요청(need)은 이 단추로 연결 화면을 다시 열고, 연결되면 같은 요청을 이어서 보낸다.
    const login=m.error&&(m.need||/ChatGPT 로그인/.test(m.text||''))?`<div class="sg-act ai-login"><button type="button" class="mini go-mini" data-cv="ai-login">${m.need?'연결 화면 열기':'ChatGPT 로그인'}</button></div>`:'';
    return `<div class="msg ai${m.error?' err':''}${m.stale?' old':''}">${E(m.text)}${login}${questions}${items}${notes}${proposal}${legacy}${figs}${ev}${meta}</div>`;
  }
  function renderAi(){
    const body=root.querySelector('[data-cvbody="ai"]'),x=q();if(!body||!x)return;
    const log=x.reviews||[],typing=document.activeElement?.id==='cv-ai-input',draft=aiDrafts.get(x.id)??root.querySelector('#cv-ai-input')?.value??'',pending=api.aiPending?.(x);
    body.innerHTML=`<div class="ai-scope" title="${E(x.number||'')}번 문항과 함께 설계·수정·검토합니다 · 변경안은 「적용」을 눌러야 문항에 들어갑니다"><b>${E(x.number||'')}번 문항</b>과 함께 설계·수정·검토합니다 · 변경안은 「적용」을 눌러야 문항에 들어갑니다</div>
      ${authoringStrip(x)}
      <div class="chat">${log.length?log.map((m,i)=>aiMessage(x,m,i)).join(''):'<p class="ai-empty">만들 문항을 말하거나(예: 두 물체의 운동을 비교하는 수능형 문항, 속도–시간 그래프, 계산보다 조건 해석) 「검토해 줘」를 보내세요.</p>'}${pending?`<div class="msg ai pending">${E(pending.text||'AI가 답을 쓰는 중…')} <span class="au-elapsed" data-since="${E(pending.since||'')}"></span> <button type="button" class="mini" data-cv="ai-cancel">취소</button></div>`:''}</div>
      <div class="quick">${['새 문항 초안','검토해 줘','발문 다듬기','오답 선지 만들기'].map(t=>`<button type="button" class="mini" data-ai-quick="${t}"${pending?' disabled':''}>${t}</button>`).join('')}</div>
      <div class="composer"><textarea id="cv-ai-input" rows="2" placeholder="이 문항에 대해 AI에게 요청하세요 (예: ㄴ을 참으로 바꾸고 그래프 구간을 하나 줄여줘)">${E(draft)}</textarea><button type="button" class="btn go" data-cv="ai-send"${pending?' disabled':''}>보내기</button></div>`;
    const chat=body.querySelector('.chat');chat.scrollTop=chat.scrollHeight;
    // 기다린 시간 표시(1초마다). 답이 오면 다시 그리면서 사라진다.
    clearInterval(renderAi.timer);const els=[...body.querySelectorAll('.au-elapsed')];if(els.length){const tick=()=>els.forEach(el=>{const s=Math.round((Date.now()-Date.parse(el.dataset.since))/1000);el.textContent=Number.isFinite(s)?`${s}초`:'';});tick();renderAi.timer=setInterval(()=>{if(!els[0].isConnected){clearInterval(renderAi.timer);return;}tick();},1000);}
    if(typing){const n=body.querySelector('#cv-ai-input');n.focus();n.setSelectionRange(n.value.length,n.value.length);}
  }

  function setPanel(k,v){panels[k]=v;store.set(k,v);render();motion(k,v);}
  // 움직임(시안 exampool-motion.html): 칸을 열면 옆에서 0.22초 떠오르고, 닫으면 가운데가 부드럽게 다시 자리 잡는다. 보기를 바꾸면 새 내용만 0.2초 떠오른다.
  // 화면 구조는 바로 바뀌고(검사·키보드 그대로) 모양만 움직인다. 「동작 줄이기」 설정이면 CSS에서 모두 끈다.
  function anim(el,c){if(!el)return;el.classList.remove(c);void el.offsetWidth;el.classList.add(c);el.addEventListener('animationend',()=>el.classList.remove(c),{once:true});}
  function motion(k,v){
    if(k==='right')anim(panels.right==='paper'?hwpLayer:root.querySelector('.cv-rbody'),'ep-swap');
    if(k==='tab')anim(root.querySelector('.cv-left .lp-body:not([hidden])'),'ep-swap');
  }
  function edit(field,fn,light=true){api.edit(fn,{key:`card:${q()?.id}:${field}`,light});if(light)refreshLight();}

  root.addEventListener('input',e=>{
    const t=e.target,x=q();
    if(t.dataset.cvmemo!==undefined){clearTimeout(t._timer);t._timer=setTimeout(()=>{marks.memo(t.dataset.cvmemo,t.value);const n=t.closest('.lp-zoom')?.querySelector('.lp-memo-state');if(n)n.textContent=t.value.trim()?'저장됨 · 이 기기':'';},300);return;}
    if(!x)return;
    if(t.matches('textarea'))fit(t);
    if(t.id==='cv-ai-input'){aiDrafts.set(x.id,t.value);return;}
    if(t.dataset.cvf==='points')t.style.width=t.value.trim()?`${t.value.trim().length+.6}ch`:'';
    if(t.dataset.cvf){const f=t.dataset.cvf;edit(f,()=>{if(f==='passage'){const b=x.blocks.find(v=>v.kind==='text'&&!v.box);if(b)b.text=t.value;else writeField(x,'passage',t.value);}else if(f==='points'){if(t.value.trim()!==''&&Number.isFinite(Number(t.value)))x.points=Number(t.value);}else if(f==='name'){if(t.value.trim())x.name=t.value.slice(0,240);else delete x.name;}else if(f==='explanationSummary'){if(t.value.trim())x.explanationSummary=t.value.slice(0,200);else delete x.explanationSummary;}else writeField(x,f,t.value);});return;}
    if(t.dataset.cvline){const key=t.dataset.cvline,b=x.blocks.find(v=>v.kind===key),i=Number(t.dataset.i);edit(key,()=>{b.lines[i].text=t.value;});return;}
    if(t.dataset.cvct){const [r,c]=t.dataset.cvct.split(':').map(Number);edit('choiceTable',()=>{x.choiceTable.cells[r][c].value=t.value;delete x.choiceTable.cells[r][c].raw;});return;}
    if(t.dataset.cvchoice){const i=Number(t.dataset.cvchoice);{const g=t.closest('.cv-combos');if(g)g.classList.toggle('tight',[...g.querySelectorAll('[data-cvchoice]')].some(n=>n.value.length>=7));}edit('choices',()=>{x.choices[i].text=t.value;});return;}
    if(t.dataset.cvsrc!==undefined){srcQuery[panels.tab]=t.value;store.set('srcq',srcQuery);const src=document.querySelector('#source-search');if(src){src.value=t.value;src.dispatchEvent(new Event('input',{bubbles:true}));}return;}
    if(t.dataset.cvpast==='query'){pastFilter[panels.tab==='textbooks'?'bookq':'query']=t.value.trim();store.set('past',pastFilter);clearTimeout(t._timer);if(!pastComposing&&!e.isComposing)t._timer=setTimeout(renderPast,250);}
  });
  root.addEventListener('change',e=>{
    const t=e.target,x=q();
    if(t.dataset.cvscope!==undefined){if(t.value==='__lib'){t.value=panels.tab;api.pickLibrary?.(panels.tab==='textbooks'?'textbook':'past');return;}setPanel('tab',t.value);return;}
    if(t.dataset.cvpast==='pagefile')pastFilter.pageno=0;
    if(t.dataset.cvpast&&t.dataset.cvpast!=='query'){pastFilter[t.dataset.cvpast]=t.value;pastResetScroll=true;if(t.dataset.cvpast==='subject')pastFilter.part='';if(t.dataset.cvpast==='book')Object.assign(pastFilter,{query:'',bookpage:1});store.set('past',pastFilter);renderPast();return;}
    if(!x)return;
    if(t.dataset.cvans!==undefined){api.edit(()=>{x.answer=Number(t.dataset.cvans);});return;}
    if(t.matches('[data-points3]')){api.edit(()=>{x.points=t.checked?3:2;});return;}
  });
  root.addEventListener('error',e=>{const img=e.target;if(!img?.dataset?.pastThumb)return;const fb=img.dataset.fallback;
    if(fb&&!img.src.includes(fb)){img.src=fb;return;}const p=document.createElement('p');p.className='past-text';p.textContent=(pastItem(img.dataset.pastThumb)?.text||'').slice(0,160);img.replaceWith(p);},true);
  root.addEventListener('toggle',e=>{if(e.target.matches?.('details.f-more'))store.set('more',e.target.open);},true);
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;const x=q(),d=b.dataset;
    if(d.cvOpen){api.open(d.cvOpen);return;}
    if(d.cv==='card-close'){void closeCard();return;}
    if(d.cv==='save-back'){saveBack();return;}
    if(d.cv==='card-fold'){bench.fold=true;render();return;}
    if(d.cv==='board-unfold'){bench.bfold=false;bench.fold=false;if(panels.lib){panels.lib=false;store.set('lib',false);api.navChanged?.();}render();return;}
    if(d.cv==='card-unfold'){if(bench.fold)bench.fold=false;else{panels.lib=false;store.set('lib',false);api.navChanged?.();api.status('문항 카드를 폈습니다 · 라이브러리는 접었습니다(왼쪽 메뉴에서 다시 켜기).');}render();return;}
    if(d.cvtab){setPanel('tab',d.cvtab);return;}
    if(d.cvright){openTs();setPanel('right',d.cvright);return;}
    if(d.cvview){setView(d.cvview);return;}
    if(d.cvbookview){root.querySelector('.lp-zoom')?.remove();pastZoom=-1;pastZoomKey='';pastFilter.bookview=d.cvbookview;store.set('past',pastFilter);b.parentElement.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',n===b));renderPast().then(()=>anim(root.querySelector('[data-cvbody="past"]>.past-list'),'ep-swap'));return;}
    if(d.cvbookstep){const n=Number(root.querySelector('[data-cvslot="pageno"]')?.textContent.match(/\d+/)?.[0])||1;Object.assign(pastFilter,{bookpage:Math.max(1,n+Number(d.cvbookstep)),query:''});store.set('past',pastFilter);renderPast();return;}
    if(d.cvpageref!==undefined){const paper=root.querySelector('[data-cvpaper]');if(paper?._src)evOpen({src:paper._src,text:'',rects:[],anchor:null});return;}
    if(d.evcancel!==undefined){root.querySelector('.ev-pop')?.remove();evPending=null;getSelection()?.removeAllRanges();return;}
    if(d.evadd!==undefined){const ev=evPending,pop=root.querySelector('.ev-pop');if(ev&&x&&pop){const sel=pop.querySelector('[data-evtarget]'),target=sel.value,tname=sel.selectedOptions[0].textContent,note=pop.querySelector('[data-evnote]').value.trim(),s=ev.src;
        api.edit(()=>{x.references.push({target,label:`${s.title} ${s.page}쪽`,quote:(ev.text||'').slice(0,2000),page:s.page,note,source:{kind:s.kind,title:s.title,path:s.path,page:s.page,bookId:s.bookId||'',sha:s.sha||'',fp:s.fp||'',rects:ev.rects||[],at:new Date().toISOString()}});});
        api.status?.(`${s.title} ${s.page}쪽${ev.text?'의 고른 글':''}을 「${tname}」의 근거로 연결했습니다.`);}
      pop?.remove();evPending=null;getSelection()?.removeAllRanges();return;}
    if(d.cvref!==undefined){const r=x?.references[Number(d.cvref)],s=r?.source;if(!s?.path)return;
      if(s.kind==='textbook')Object.assign(pastFilter,{bookview:'page',bookpage:s.page,book:s.bookId||pastFilter.book,query:''});else Object.assign(pastFilter,{view:'page',pagefile:s.path.split('/').pop(),pageno:s.page});
      store.set('past',pastFilter);panels.lib=true;store.set('lib',true);panels.tab=s.kind==='textbook'?'textbooks':'past';store.set('tab',panels.tab);render();return;}
    if(d.cvrefdel!==undefined){const i=Number(d.cvrefdel);if(x?.references[i])cardEdit('references',()=>{x.references.splice(i,1);});return;}
    if(d.cvtopage){const i=pastItem(d.cvtopage);if(i){root.querySelector('.lp-zoom')?.remove();pastZoom=-1;pastZoomKey='';Object.assign(pastFilter,{view:'page',pagefile:i.pdfFile,pageno:Number(i.page)});store.set('past',pastFilter);render();}return;}
    if(d.cvpastview){root.querySelector('.lp-zoom')?.remove();pastZoom=-1;pastZoomKey='';pastFilter.view=d.cvpastview;store.set('past',pastFilter);b.parentElement.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',n===b));renderPast().then(()=>anim(root.querySelector('[data-cvbody="past"]>.past-list'),'ep-swap'));return;}
    if(d.cv==='to-page'){setView('page');return;}
    if(d.cv==='toggle-lib'){setPanel('lib',!panels.lib);return;}
    if(d.cv==='toggle-right'){if(tsOn()){setPanel('rightOpen',false);return;}openTs();render();return;}
    if(d.cv==='hwp-download'||d.cv==='hwp-save'){hwpLayer.querySelector(d.cv==='hwp-save'?'#typeset-save':'#typeset-download')?.click();return;}
    if(d.cv==='new'){api.newQuestion();return;}
    if(d.cvadv!==undefined){pastAdvOpen=!pastAdvOpen;b.setAttribute('aria-expanded',pastAdvOpen);const pop=root.querySelector('[data-cvslot="adv"]');if(pop)pop.hidden=!pastAdvOpen;return;}
    if(d.cvpagestep){const n=root.querySelector('[data-cvslot="pageno"]')?.textContent.match(/\d+/);pastFilter.pageno=Math.max(1,(Number(n?.[0])||1)+Number(d.cvpagestep));store.set('past',pastFilter);renderPast();return;}
    if(d.cvadvclear!==undefined){Object.assign(pastFilter,{subject:'',part:'',year:'',source:''});store.set('past',pastFilter);renderPast();return;}
    if(d.cvbooklink!==undefined){const bk=books?.find(v=>v.id===(pastFilter.book||books[0]?.id))||books?.[0];if(bk&&x){api.edit(()=>{x.references.push({target:'question',label:`${bk.title} ${d.cvbooklink}쪽`,quote:''});});api.status?.(`${bk.title} ${d.cvbooklink}쪽을 근거로 연결했습니다.`);}return;}
    if(d.cvstar!==undefined){const on=marks.star(d.cvstar);root.querySelectorAll(`[data-cvstar="${CSS.escape(d.cvstar)}"]`).forEach(n=>{n.setAttribute('aria-pressed',String(on));n.setAttribute('aria-label',on?'별표 빼기':'별표');});
      if(pastFilter.mark==='star'&&!on&&!root.querySelector('.lp-zoom'))renderPast();return;}
    if(d.cvzoomnav!==undefined){zoomTo(pastZoom+Number(d.cvzoomnav));return;}
    if(d.cvzoomclose!==undefined){zoomTo(-1);return;}
    if(d.cvtoken!==undefined){pastFilter.tokens=pastFilter.tokens.filter(w=>w!==d.cvtoken);store.set('past',pastFilter);pastRefocus=true;renderPast();return;}
    if(d.cvlinked!==undefined){const a=b.closest('.cv-lib');const on=!a.classList.contains('show-linked');a.classList.toggle('show-linked',on);b.setAttribute('aria-expanded',on);return;}
    if(d.cvlib){api.pickLibrary?.(d.cvlib);return;}
    if(d.cvpickLink!==undefined){api.libraryAction?.('link',Number(d.cvpickLink));return;}
    if(d.cvpickSlot!==undefined){api.libraryAction?.('slot',Number(d.cvpickSlot));return;}
    if(d.cvconvert){const i=pastItem(d.cvconvert);if(i)api.convertPast?.(i);return;}
    if(d.cvpick){togglePick(d.cvpick,e.shiftKey);return;}
    if(d.cvpickall!==undefined){for(const id of pickIds())pastPick.add(id);pickSync();return;}
    if(d.cvpickclear!==undefined){pastPick.clear();pastAnchor=-1;pickSync();return;}
    if(d.cvpickgo!==undefined){pickGo();return;}
    if(d.cvlink){const i=pastItem(d.cvlink);if(i&&x)api.edit(()=>{x.references.push({target:'question',label:i.title,quote:[...i.parts,...i.tags].join(', ')});});api.status?.(`${i?.title} 을(를) 근거로 연결했습니다.`);return;}
    if(!x)return;
    if(d.cv==='shape'){setShape(!shapeOpen);if(shapeOpen)root.querySelector('.cv-shape-menu [aria-checked="true"]')?.focus();return;}
    if(d.cvreshape!==undefined){setShape(false);api.reshape?.();return;}
    if(d.cvform){const k=d.cvform;setShape(false);if(k===formOf(x))return;
      const change=()=>{if(api.edit(()=>applyForm(x,k)))api.status?.(`${FORMS[k].name}(으)로 바꿨습니다.`);};
      const lost=formLosses(x,k);if(lost.length){const n=lost.reduce((s,b)=>s+b.lines.filter(l=>l.text.trim()).length,0);void ask(`${FORMS[k].name}(으)로 바꾸면 ${lost[0].kind==='bogi'?'보기':'대화'} ${n}줄을 지웁니다. ⌘Z로 되돌릴 수 있습니다.`,{title:`${FORMS[k].name}(으)로 바꿀까요?`,ok:'바꾸기',icon:'warn',doc:root.ownerDocument}).then(yes=>{if(yes)change();});return;}
      change();return;}
    if(d.cvstage){api.edit(()=>{x.workflow=d.cvstage;});return;}
    if(d.cvslotAct==='add-pic'||d.cvslotAct==='swap'){tileMenu(b,x,d.cvslot);return;}
    if(d.cvslotAct==='to-table'){tableGrid(b,x,d.cvslot);return;}
    // 11-15(시안 review-1115 안 A): 표 편집은 따로 창(한글 엔진)에서.
    if(d.cvslotAct==='table'){focusPreviewTable(d.cvslot);return;}
    if(d.cvcaps){const g=x.blocks.find(v=>v.id===d.cvcaps);if(g)api.edit(()=>{if(g.captions===false)delete g.captions;else g.captions=false;});return;}
    if(d.cvslotAct){if(d.cvslotAct==='remove'&&tileSel===d.cvslot)setTileSel(null);api.slot(d.cvslotAct,x,d.cvslot);return;}
    if(d.cvlineAdd){const key=d.cvlineAdd;api.edit(()=>{let blk=x.blocks.find(v=>v.kind===key);if(!blk){writeField(x,key,'');blk=x.blocks.find(v=>v.kind===key);}
      // 새 줄 하나만 끝에 덧붙인다(H7). 예전에는 모든 줄 글을 이어 붙였다가 줄바꿈으로 다시 나눠서, 한 줄 안에 줄바꿈이 있으면
      // 줄이 늘어나며 ○×·근거·id가 줄 순서대로 다른 문장에 다시 씌워졌다.
      if(blk.lines.length>=30)throw Error('30줄까지 입력하세요.');
      const i=blk.lines.length,BOGI=['ㄱ','ㄴ','ㄷ','ㄹ','ㅁ','ㅂ','ㅅ','ㅇ','ㅈ','ㅊ'],CAP=['(가)','(나)','(다)','(라)','(마)','(바)','(사)','(아)'];
      const label=key==='bogi'?BOGI[i]||String(i+1):key==='steps'?CAP[i]||`(${i+1})`:`학생 ${'ABCDEFGH'[i]||i+1}`;
      blk.lines.push({id:crypto.randomUUID(),label,text:''});});return;}
    if(d.cvlineRemove){const key=d.cvlineRemove,i=Number(d.i);api.edit(()=>{const blk=x.blocks.find(v=>v.kind===key),[gone]=blk.lines.splice(i,1),drop=key==='bogi'&&!isCombo(x)&&!blk.lines.length;
      // 지운 줄에 걸린 근거는 줄이 속한 칸(칸도 없어지면 문항)으로 옮긴다. 남겨 두면 검사에 걸려 ×가 아무 일도 하지 않았다(M16).
      for(const ref of x.references||[])if(gone&&ref.target===gone.id)ref.target=drop?'question':blk.id;
      if(drop){x.blocks=x.blocks.filter(v=>v!==blk);return;}relabel(blk,key);});closeLineMenu();return;}
    if(d.cvlineMenu){openLineMenu(b);return;}
    // 줄 옮기기: 글·○×·근거(줄 id)는 줄과 함께 가고, ㄱㄴㄷ·(가)(나) 이름만 자리 순서로 다시 붙는다.
    if(d.cvlineMove){const key=d.cvlineMove,i=Number(d.i),to=i+Number(d.dir);closeLineMenu();api.edit(()=>{const blk=x.blocks.find(v=>v.kind===key);if(!blk||to<0||to>=blk.lines.length)return;const [l]=blk.lines.splice(i,1);blk.lines.splice(to,0,l);relabel(blk,key);});return;}
    if(d.cvmore){const k=d.cvmore,on=!moreOpen.has(k);on?moreOpen.add(k):moreOpen.delete(k);store.set('cvMore',[...moreOpen]);b.setAttribute('aria-expanded',String(on));
      const g=root.querySelector(`.cv-more-g[data-more="${k}"]`);if(g){g.hidden=!on;if(on){g.querySelectorAll('textarea').forEach(fit);g.scrollIntoView({block:'nearest'});}}return;}
    if(d.cv==='sugg'){suggOpen=!suggOpen;store.set('cvSugg',suggOpen);renderCard();return;}
    if(d.cvcombo!==undefined){const i=Number(d.cvcombo),letter=d.letter;api.edit(()=>{const set=new Set(x.choices[i].text.split(/\s*,\s*/).filter(Boolean));set.has(letter)?set.delete(letter):set.add(letter);const order=(bogiOf(x)?.lines||[]).map(l=>l.label);x.choices[i].text=normalizeCombo([...set].sort((a,b)=>order.indexOf(a)-order.indexOf(b)).join(', '));});return;}
    if(d.cvunit){cardEdit('unit',()=>{x.unitLarge=d.cvunit;});return;}
    if(d.cvsource){const k=d.cvsource,orig=(x.references||[]).find(r=>/^원본 기출 · /.test(r.label));cardEdit('source',()=>{x.source=k==='기출 변형'&&orig?`기출 변형 · ${orig.label.replace(/^원본 기출 · /,'')}`:k==='기타'?(sourceKind(x)==='기타'?x.source:''):k;});if(k==='기타')setTimeout(()=>root.querySelector('[data-cvf="source"]')?.focus(),0);return;}
    if(d.cv==='exp-toggle'){expOpen=!expOpen;store.set('cvExpOpen',expOpen);render();return;}
    if(d.cv==='exp-open'){expOpen=true;store.set('cvExpOpen',true);render();setTimeout(()=>root.querySelector('.cv-exp textarea[data-cvf="explanation"]')?.focus(),0);return;}
    if(d.cv==='exp-skeleton'){const sk=explanationSkeleton(x);if(sk)cardEdit('explanation',()=>{x.explanation=x.explanation?.trim()?`${x.explanation.trimEnd()}\n\n${sk}`:sk;delete x.explanationParts;});setTimeout(()=>{const t=root.querySelector('[data-cvf="explanation"]');if(t){t.focus();t.setSelectionRange(t.value.length,t.value.length);}},0);return;}
    if(d.cvmat){const [k,v]=d.cvmat.split(':');try{api.edit(()=>{setMaterialLayout(x,{[k]:k==='count'?Number(v):v});});}catch(e){api.status?.(e.message,true);}return;}
    if(d.cvpoints){cardEdit('points',()=>{x.points=Number(d.cvpoints);});return;}
    if(d.cvtruth!==undefined||d.cvtruthCycle!==undefined){const l=bogiOf(x)?.lines?.[Number(d.cvtruth??d.cvtruthCycle)];if(!l)return;const cyc=d.cvtruthCycle!==undefined,v=d.v==='1';cardEdit('truth',()=>{if(cyc){if(l.truth===undefined)l.truth=true;else if(l.truth===true)l.truth=false;else delete l.truth;}else if(l.truth===v)delete l.truth;else l.truth=v;const right=comboRight(x);if(right!==null){const i=x.choices.findIndex(c=>normalizeCombo(c.text)===right);if(i>=0)x.answer=i;else if(right&&x.choices.every(c=>!String(c.text||'').trim()))fillCombosFor(x,right);}});return;}
    if(d.cvcombofit!==undefined){const right=comboRight(x);if(right)cardEdit('choices',()=>fillCombosFor(x,right));return;}
    if(d.cvcombofill!==undefined){const set=COMBO_STATS.top[Number(d.cvcombofill)]?.[0];if(set)cardEdit('choices',()=>{x.choices.forEach((c,i)=>c.text=set[i]);const right=comboRight(x);if(right!==null){const i=x.choices.findIndex(c=>normalizeCombo(c.text)===right);if(i>=0)x.answer=i;}});return;}
    if(d.cv==='common-combos'){api.edit(()=>{x.choices.forEach((c,i)=>c.text=COMMON[i]);});return;}
    if(d.cvlayout!==undefined){api.edit(()=>{if(d.cvlayout)x.choiceLayout=d.cvlayout;else delete x.choiceLayout;});return;}
    if(d.cv==='open-standards'){panels.lib=true;store.set('lib',true);setPanel('tab','standards');return;}
    if(d.cv==='sheet'){api.sheet();return;}
    if(d.cvctCol){const add=Number(d.cvctCol)>0;api.edit(()=>{const t=x.choiceTable;if(add&&t.cols<6){t.cells.forEach(r=>r.push({value:''}));t.cols++;}else if(!add&&t.cols>1){t.cells.forEach(r=>r.pop());t.cols--;t.merges=t.merges.filter(m=>m.c+m.cs<=t.cols);}});return;}
    if(d.cv==='typeset'){api.typeset();return;}
    if(d.cv==='review'){openTs();panels.right='ai';store.set('right','ai');render();api.ai(x,{kind:'review',text:'검토해 줘'});return;}
    if(d.aiQuick){const kind=d.aiQuick==='검토해 줘'?'review':d.aiQuick==='새 문항 초안'?'draft':'chat';api.ai(x,{kind,text:d.aiQuick==='새 문항 초안'?'지금까지 정한 요구사항으로 새 문항 초안을 만들어 줘. 정하지 않은 것은 가정으로 남겨 줘.':d.aiQuick});return;}
    if(d.cv==='ai-send'){const input=root.querySelector('#cv-ai-input'),text=input?.value.trim();if(!text)return;input.value='';aiDrafts.delete(x.id);api.ai(x,{kind:/^검토/.test(text)?'review':'chat',text});return;}
    if(d.cv==='ai-cancel'){api.cancelAi?.(x);return;}
    if(d.cv==='ai-login'){api.login?.(x);return;}
    if(d.cvprop){api.proposal?.(x,d.cvprop,d.act);return;}
    if(d.cvrevert!==undefined){api.revert?.(x,Number(d.cvrevert));return;}
    if(d.cvfig){const [i,j]=d.cvfig.split(':').map(Number),f=x.reviews?.[i]?.figures?.[j];if(f)api.figure?.(x,f);return;}
    if(d.cvremake){const request=prompt('어떻게 고칠까요? (비우면 같은 설명으로 다시 만듭니다)','');if(request===null)return;api.remakeFigure?.(x,d.cvremake,request.trim());return;}
    if(d.cvgraphedit){api.editGraph?.(x,d.cvgraphedit);return;}
    if(d.aiApply!==undefined){const m=x.reviews?.[Number(d.aiApply)];if(m?.suggestion)api.applySuggestion(x,m.suggestion);return;}
  });
  // 유형 메뉴: 바깥을 누르거나 Esc면 닫는다.
  document.addEventListener('pointerdown',e=>{if(shapeOpen&&!e.target.closest?.('.cv-shape-wrap'))setShape(false);});
  root.addEventListener('keydown',e=>{if(!shapeOpen)return;if(e.key==='Escape'){e.preventDefault();setShape(false);root.querySelector('.cv-shape')?.focus();return;}
    // 메뉴(role=menu) 안에서 ↑↓·Home·End로 항목을 옮긴다.
    const items=[...root.querySelectorAll('.cv-shape-menu [data-cvform],.cv-shape-menu [data-cvreshape]')],i=items.indexOf(document.activeElement);
    const to={ArrowDown:(i+1)%items.length,ArrowUp:(i-1+items.length)%items.length,Home:0,End:items.length-1}[e.key];
    if(to!==undefined&&items.length){e.preventDefault();items[i<0&&e.key==='ArrowUp'?items.length-1:i<0&&e.key==='ArrowDown'?0:to].focus();}});
  // 한글 입력: 조합 중에는 목록을 다시 그리지 않고(입력 칸이 바뀌면 조합이 끊김), 조합 중 Enter는 마지막 글자가 확정된 뒤(compositionend) 조각으로 넣는다.
  // Safari는 조합 끝(compositionend)을 Enter보다 먼저 보내기도 한다 → 그때는 keyCode 229 Enter로 들어오므로 바로 넣는다.
  root.addEventListener('compositionstart',e=>{if(e.target.dataset?.cvpast==='query')pastComposing=true;});
  root.addEventListener('compositionend',e=>{const t=e.target;if(t.dataset?.cvpast!=='query')return;pastComposing=false;
    if(pastEnterPending){pastEnterPending=false;clearTimeout(t._timer);const v=t.value;t.value='';if(addPastWords({value:v})===false)t.value=v;}
    else{pastFilter[panels.tab==='textbooks'?'bookq':'query']=t.value.trim();store.set('past',pastFilter);clearTimeout(t._timer);t._timer=setTimeout(renderPast,250);}});
  root.addEventListener('keydown',e=>{const t=e.target;if(t.dataset?.cvpast!=='query')return;
    if(e.key==='Enter'&&(e.isComposing||pastComposing)){e.preventDefault();pastEnterPending=true;return;}
    // Enter 순간의 글을 바로 떼어 낸다(미루면 빠르게 이어 친 다음 단어가 같은 조각에 붙음: 「자석」 Enter 「질량」 → 「자석질량」).
    if(e.key==='Enter'){e.preventDefault();clearTimeout(t._timer);const v=t.value;t.value='';if(addPastWords({value:v})===false)t.value=v;}
    else if(e.key==='Backspace'&&!t.value&&pastFilter.tokens.length){e.preventDefault();pastFilter.tokens=pastFilter.tokens.slice(0,-1);store.set('past',pastFilter);renderPast();}});
  root.addEventListener('keydown',e=>{const t=e.target;if(t.dataset?.cvline&&e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();const all=[...root.querySelectorAll(`[data-cvline="${t.dataset.cvline}"]`)],n=all[all.indexOf(t)+1];n?.focus();}});
  root.addEventListener('keydown',e=>{if(e.target.id==='cv-ai-input'&&e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();root.querySelector('[data-cv="ai-send"]')?.click();}});
  // 칸 경계 끌기: 왼쪽 경계는 라이브러리 폭, 오른쪽 경계는 미리보기·AI 폭. 두 번 누르면 기본 폭.
  root.addEventListener('pointerdown',e=>{const sp=e.target.closest('.cv-split');if(!sp)return;e.preventDefault();sp.setPointerCapture(e.pointerId);sp.classList.add('drag');document.body.classList.add('cv-dragging');
    const k=sp.dataset.cvsplit,rect=root.getBoundingClientRect(),min=k==='left'?240:300,max=Math.max(min,rect.width-440-(k==='left'?(root.querySelector('.cv-right')?.offsetWidth||0):(panels.lib?root.querySelector('.cv-left').offsetWidth:0)));
    // 잡은 곳에서 움직인 만큼만 폭을 바꾼다(바깥 여백이 있어도 잡는 순간 칸이 튀지 않음).
    const x0=e.clientX,w0=root.querySelector(k==='left'?'.cv-left':'.cv-right').getBoundingClientRect().width;
    // 창이 좁아 지금 폭이 이미 상한보다 넓으면, 상한을 지금 폭으로 둔다(잡는 순간 줄어들지 않고 줄이는 쪽으로만 움직임).
    const move=ev=>{const w=Math.round(Math.max(min,Math.min(Math.max(max,w0),k==='left'?w0+ev.clientX-x0:w0-(ev.clientX-x0))));root.style.setProperty(k==='left'?'--cv-lw':'--cv-rw',w+'px');fitPaper();};
    const up=ev=>{sp.classList.remove('drag');document.body.classList.remove('cv-dragging');sp.removeEventListener('pointermove',move);sp.removeEventListener('pointerup',up);store.set(k==='left'?'lw':'rw',Math.round(parseInt(getComputedStyle(root).getPropertyValue(k==='left'?'--cv-lw':'--cv-rw'))*(k==='left'?scaleL:scaleR)));fitPaper();fitPage();};
    sp.addEventListener('pointermove',move);sp.addEventListener('pointerup',up);});
  // 상세검색 창: 바깥을 누르면 닫힌다.
  root.addEventListener('pointerdown',e=>{if(root.querySelector('.ig-menu')&&!e.target.closest?.('.ig-menu,.ig-h'))closeLineMenu();},true);
  root.addEventListener('keydown',e=>{if(e.key!=='Escape'||!root.querySelector('.ig-menu'))return;e.preventDefault();e.stopPropagation();const h=root.querySelector('.ig-h[aria-expanded="true"]');closeLineMenu();h?.focus();},true);
  root.addEventListener('pointerdown',e=>{if(!pastAdvOpen||e.target.closest?.('.lp-adv-pop,[data-cvadv]'))return;pastAdvOpen=false;const pop=root.querySelector('[data-cvslot="adv"]');if(pop)pop.hidden=true;root.querySelector('[data-cvadv]')?.setAttribute('aria-expanded','false');},true);
  // 문항(교과서 쪽) 더블클릭 → 라이브러리 칸 안에서 크게 보기. ← → 이전·다음, Esc 닫기.
  // 크게 보기 중에 카드 화면이 다시 그려지면(근거로 연결·화면 색 바꾸기 등) 같은 문항을 찾아 다시 띄운다. 목록에서 빠졌으면 닫는다.
  const zoomKey=f=>{const b=f.querySelector('[data-cvlink],[data-cvbooklink],[data-cvpick-link]');return b?JSON.stringify(b.dataset):'';};
  function reopenZoom(){if(!pastZoomKey)return;const figs=[...root.querySelectorAll('.cv-left .past-list figure.past')],i=figs.findIndex(f=>zoomKey(f)===pastZoomKey);if(i<0){pastZoom=-1;pastZoomKey='';root.querySelector('.lp-zoom')?.remove();return;}zoomTo(i);}
  // 크게 보기 아래 줄(시안 27): [시험지 쪽에서 보기][PDF] ··· [근거로 연결][변형]. 근거·변형은 목록 카드에서는 숨겨 두고 여기서만 보인다.
  function zoomFoot(f){const id=f.querySelector('[data-cvlink]')?.dataset.cvlink,i=id&&pastItem(id),acts=(f.querySelector('.acts')?.innerHTML||'').replace('<span>근거</span>','<span>근거로 연결</span>');
    return `${i?.publicPath?`<button type="button" class="mini" data-cvtopage="${E(i.id)}" title="이 문항이 있는 시험지 쪽을 봅니다">시험지 쪽에서 보기</button><a class="mini lp-pdf-link" href="${E(pdfHref(i.publicPath,i.page))}" target="_blank" rel="noopener" title="시험지 PDF 원본을 새 창에서 열기">PDF</a>`:''}<span class="sp"></span>${acts}`;}
  // 「한 문항」 보기(지적 5): 더블클릭으로 여는 「크게 보기」와 같은 화면을 바로 연다(첫 문항부터). 닫으면 카드 모아 보기로.
  function oneMode(){if(panels.tab==='past'&&pastFilter.view==='one'&&!root.querySelector('.lp-zoom'))zoomTo(Math.max(0,pastZoom));}
  function leaveOne(){pastFilter.view='q';store.set('past',pastFilter);root.querySelectorAll('[data-cvpastview]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.cvpastview==='q')));}
  function zoomTo(i){
    const dir=pastZoom<0?0:i>pastZoom?1:i<pastZoom?-1:0;
    root.querySelector('.lp-zoom')?.remove();
    const figs=[...root.querySelectorAll('.cv-left .past-list figure.past')],lib=root.querySelector('.cv-left');
    if(i<0||!figs.length||!lib){pastZoom=-1;pastZoomKey='';if(i<0&&pastFilter.view==='one')leaveOne();return;}
    pastZoom=Math.max(0,Math.min(figs.length-1,i));const f=figs[pastZoom];pastZoomKey=zoomKey(f);const img=f.querySelector('img'),b=f.querySelector('figcaption b');
    // 목록 그림이 아직 안 받아졌으면(한 문항 보기로 바로 열 때) 비워 두고, 받아지는 대로 채운다.
    const ready=img&&img.complete&&img.naturalWidth>0,src=img?.dataset.full||(ready?img.currentSrc||img.getAttribute('src'):'')||'',meta=(b?.title||'').split(' · ').slice(1).join(' · ');
    const zid=f.querySelector('[data-cvlink]')?.dataset.cvlink,zitem=zid&&pastItem(zid),key=zid?'past:'+zid:'',busy=api.pastBusy?.(),one=pastFilter.view==='one';
    if(zitem)api.prefetchPast?.(zitem);// 「변형」을 누르기 전에 미리 바꿔 둔 문항을 받아 둔다
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches,slide=!reduce&&dir?` data-slide="${dir>0?'next':'prev'}"`:'';
    // 정보(출처·과목·단원·연도) + 메모(이 기기에만, 쓰는 대로 저장) — 문항 아래 빈 자리(지적 2)
    const info=zitem?[['출처',zitem.title],['과목',zitem.subject],['단원',(zitem.parts||[]).join(', ')],['연도',zitem.year?`${zitem.year}학년도`:'']].filter(([,v])=>v):[];
    const note=key?`<div class="lp-zoom-note"><dl class="lp-info">${info.map(([k,v])=>`<dt>${k}</dt><dd>${E(v)}</dd>`).join('')}</dl><label class="lp-memo"><span>메모 <small class="lp-memo-state">${marks.memos()[key]?'저장됨 · 이 기기':''}</small></span><textarea data-cvmemo="${E(key)}" rows="3" placeholder="이 문항에 남길 메모 — 쓰는 대로 저장(이 기기에만)">${E(marks.memos()[key]||'')}</textarea></label></div>`:'';
    const steps=busy&&zid&&busy.id===zid?stepsHtml(zid,busy.stage):'';
    // 넘기기(지적 3): 문항 좌우의 큰 ‹ ›, 제목 줄에는 위치(11 / 40)만. ← → 키도 그대로.
    lib.insertAdjacentHTML('beforeend',`<div class="lp-zoom${one?' is-one':''}" role="dialog" aria-label="크게 보기"><div class="lp-zoom-head">${key?starBtn(key,'mini lp-zstar'):''}<b>${E(b?.textContent||'')}</b><span class="meta">${E(meta)}</span><span class="sp"></span>${zitem?`<button type="button" class="lv-ans" data-cvanswers hidden aria-pressed="${answersShown()}" title="정답 선지 형광펜 보이기/숨기기 — 화면 표시만">정답</button>`:''}<span class="pos">${pastZoom+1} / ${figs.length}</span><button type="button" class="mini" data-cvzoomclose aria-label="닫기 (Esc)" title="닫기 (Esc)">${ICON.close}</button></div><div class="lp-zoom-stage"><button type="button" class="lp-zoom-side prev" data-cvzoomnav="-1" aria-label="이전 문항"${pastZoom?'':' disabled'}>${ICON.left}</button><div class="lp-zoom-pic"${slide}>${src?`<img src="${E(src)}" alt="${E(b?.textContent||'')}">`:''}</div><button type="button" class="lp-zoom-side next" data-cvzoomnav="1" aria-label="다음 문항"${pastZoom<figs.length-1?'':' disabled'}>${ICON.right}</button></div>${steps}${note}<div class="lp-zoom-foot">${zoomFoot(f)}</div></div>`);
    root.querySelector('.lp-zoom [data-cvzoomclose]')?.focus({preventScroll:true});api.markQueued?.(lib);
    if(!src&&img){const k0=pastZoomKey;img.addEventListener('load',()=>{if(pastZoomKey!==k0)return;const pic=root.querySelector('.lp-zoom-pic');if(pic&&!pic.querySelector('img'))pic.insertAdjacentHTML('afterbegin',`<img src="${E(img.currentSrc||img.src)}" alt="${E(b?.textContent||'')}">`);else{const z=pic?.querySelector('img');if(z&&!z.getAttribute('src'))z.src=img.currentSrc||img.src;}},{once:true});}
    // 크게 보기는 원본 PDF에서 문항만 선명하게 다시 그린다(검색어가 있으면 형광펜 포함). 받는 동안·실패하면 카드 그림 그대로.
    const id=f.querySelector('[data-cvlink]')?.dataset.cvlink,item=id&&pastItem(id),zimg=root.querySelector('.lp-zoom-pic img');
    if(item?.publicPath&&Array.isArray(item.box)&&zimg)zoomSharp(item,zimg);
    // 11-07 정답 형광펜(평가원·학력평가): 정답 자료가 있는 문항에서만 「정답」 단추(라이브러리와 같은 켜기/끄기 값).
    const ans=root.querySelector('.lp-zoom [data-cvanswers]');if(ans&&item)loadAnswerBook().then(book=>{const acc=acceptedAnswers(book,item.pdfFile,item.no);ans.hidden=!(Array.isArray(acc)&&acc.length);});
  }
  function zoomSharp(item,zimg){const key=pastZoomKey;zimg.closest('.lp-zoom-pic')?.setAttribute('data-marking','');croppedQuestion(item,pastFilter.tokens.slice(),{answers:answersShown()}).then(r=>{if(r&&zimg.isConnected&&pastZoomKey===key)zimg.src=r.url;}).catch(()=>{}).finally(()=>zimg.closest('.lp-zoom-pic')?.removeAttribute('data-marking'));}
  function refreshZoomAnswers(){const z=root.querySelector('.lp-zoom');if(!z)return;z.querySelector('[data-cvanswers]')?.setAttribute('aria-pressed',String(answersShown()));
    const id=[...root.querySelectorAll('.cv-left .past-list figure.past')][pastZoom]?.querySelector('[data-cvlink]')?.dataset.cvlink,item=id&&pastItem(id),zimg=z.querySelector('.lp-zoom-pic img');if(item?.publicPath&&Array.isArray(item.box)&&zimg)zoomSharp(item,zimg);}
  onAnswersShown(()=>refreshZoomAnswers());
  // 서랍(11-13)에서 끌어 온 그림을 자료 칸에 놓기: 빈 칸 위면 그 칸, 아니면 빈 칸을 찾고 없으면 칸을 하나 더 만든다(3개까지).
  // 11-14(시안 review-1114 1-2): 넣을 칸 고르기·끌어 놓기·붙여넣기.
  // · 클립보드 그림을 잡으면 넣을 수 있는 칸이 모두 옅게 켜지고, 그림이 가까이 간 칸 하나가 진하게 밝아진다(칸 밖이어도 가장 가까운 칸).
  // · 칸을 골라 두지 않고 넣기(넣기 단추·두 번 누르기)하면 왼쪽 빈 칸부터 채운다. 칸을 골라 두면 그 칸에 넣는다(그림이 있으면 바꾼다, ⌘Z로 되돌림).
  function flashTile(id){const b=q()?.blocks.find(v=>v.id===id),name=b?(b.label||KINDS[b.kind]):'자료';
    const go=()=>{const t=root.querySelector(`.cv-tile[data-cvtile="${id}"]`);if(!t){api.status?.(`그림은 문항 카드에서 고칩니다 · 자료 ${name}`);return;}
      t.scrollIntoView({block:'nearest',behavior:'smooth'});t.classList.remove('cv-tile-flash');void t.offsetWidth;t.classList.add('cv-tile-flash');setTimeout(()=>t.classList.remove('cv-tile-flash'),1600);
      api.status?.(`그림은 문항 카드에서 고칩니다 · 자료 ${name}로 이동`);};
    if(!cardShown()&&panels.view==='page'){setView('card');setTimeout(go,380);}else go();}
  function setTileSel(id){tileSel=id||null;root.querySelectorAll('.cv-tile[data-cvtile]').forEach(t=>{const on=t.dataset.cvtile===tileSel;t.classList.toggle('is-target',on);let tag=t.querySelector('.cv-target-tag');if(on&&!tag){tag=document.createElement('span');tag.className='cv-target-tag';tag.textContent=t.classList.contains('empty')?'여기에 넣기':'바꿀 칸';t.querySelector('.pic')?.append(tag);}if(!on)tag?.remove();});window.fiveEClipboard?.sync?.();}
  function tileName(id){const x=q(),b=x&&x.blocks.find(v=>v.id===id);return b?(b.label||KINDS[b.kind]):'';}
  function clipLabel(){return tileSel&&tileName(tileSel)?`자료 칸 ${tileName(tileSel)}에 넣기`:'자료 칸에 넣기';}
  root.addEventListener('click',e=>{const t=e.target.closest?.('.cv-tile[data-cvtile]');if(!t||e.target.closest('button,a,input,textarea,select'))return;
    const b=q()?.blocks.find(v=>v.id===t.dataset.cvtile);
    // 11-15(시안 review-1115 안 A): 표 칸을 누르면 표 편집 창(한글 엔진)이 뜬다 — 카드 칸 안에서는 고치지 않는다.
    if(b?.kind==='table'&&!t.classList.contains('is-tedit')){focusPreviewTable(b.id);return;}
    if(!b||b.kind!=='figure')return;setTileSel(tileSel===b.id?null:b.id);});
  root.addEventListener('dblclick',e=>{const img=e.target.closest?.('.cv-tile[data-cvtile] .pic img');if(!img)return;e.preventDefault();const x=q();if(x)api.slot('edit',x,img.closest('.cv-tile').dataset.cvtile);});
  // 그림 넣기·바꾸기 메뉴: 클립보드에서 / 파일에서
  let tileMenuEl=null;const closeTileMenu=()=>{tileMenuEl?.remove();tileMenuEl=null;};
  function tileMenu(btn,x,id){closeTileMenu();const r=btn.getBoundingClientRect();tileMenuEl=document.createElement('div');tileMenuEl.className='cv-tile-menu';tileMenuEl.setAttribute('role','menu');
    tileMenuEl.innerHTML=`<button type="button" role="menuitem" data-tm="clip">${ICON.pic}<span>클립보드에서<small>클립보드를 열고 이 칸에 넣기</small></span></button><button type="button" role="menuitem" data-tm="file">${ICON.page||ICON.pic}<span>파일에서<small>PNG·JPEG 그림 파일</small></span></button>`;
    Object.assign(tileMenuEl.style,{left:`${Math.round(r.left)}px`,top:`${Math.round(r.bottom+4)}px`});document.body.append(tileMenuEl);
    tileMenuEl.addEventListener('click',ev=>{const k=ev.target.closest('[data-tm]')?.dataset.tm;if(!k)return;closeTileMenu();if(k==='file'){api.slot('file',x,id);return;}setTileSel(id);const clip=window.fiveEClipboard;if(clip?.pickInto)clip.pickInto(`자료 칸 ${tileName(id)}`,it=>insertClipFigure(it,id),{accepts:it=>!!it.src,cancel:()=>setTileSel(null)});else clip?.open?.();});
    tileMenuEl.querySelector('button')?.focus();}
  document.addEventListener('pointerdown',e=>{if(tileMenuEl&&!e.target.closest('.cv-tile-menu'))closeTileMenu();},true);
  // 11-14 시안 review-1114c 1번(A·A·A): 만든 표는 그 칸 안에서 바로 채운다. 칸을 눌러 쓰기(Tab·화살표 이동, $ 수식), 가장자리 ＋로 줄·칸 늘리기,
  // 아래 작은 줄에서 머리 행·칸 합치기(⇧+누르기로 범위)·줄/칸 지우기·완료(⌘Enter·Esc). 옛 「자료 넣기」 창은 열지 않는다.
  // 11-15: 카드 표 칸 미리보기 — 조판과 같은 표 데이터(모든 줄·칸, 합친 칸, 머리 행)로 그린다. 전에는 앞 4×4만 잘라 그리고 합친 칸을 무시했다.
  // 11-15(시안 review-1115 안 A): 카드 칸 표는 조판과 같은 열 폭 비율(표 편집 창에서 정한 colRatio, 기출 표는 원본 열 폭)·칸 모양으로 그린다.
  const CSSLINE={solid:'solid',dotted:'dotted',dashed:'dashed',double:'double'};
  function cellCss(st){if(!st)return '';let s='';const ok=v=>/^#[0-9a-f]{6}$/i.test(v||'');
    if(ok(st.bg))s+=`background:${st.bg};`;if(st.bold)s+='font-weight:700;';if(st.italic)s+='font-style:italic;';if(st.underline)s+='text-decoration:underline;';if(ok(st.color))s+=`color:${st.color};`;
    if(['left','right','justify','center'].includes(st.align))s+=`text-align:${st.align};`;if(['top','bottom'].includes(st.valign))s+=`vertical-align:${st.valign};`;
    if(st.lines)for(const k of ['top','right','bottom','left']){const l=st.lines[k];s+=!l||l.type==='none'?`border-${k}:0;`:`border-${k}:${l.width>3?2:1}px ${CSSLINE[l.type]||'solid'} ${ok(l.color)?l.color:'#000'};`;}
    return s?` style="${s}"`:'';}
  function tableViewRows(t){const ratio=[t.colRatio,t.colWidths,t.viewRatio].find(v=>Array.isArray(v)&&v.length===t.cols&&v.every(x=>Number(x)>0))||null,sum=ratio?ratio.reduce((a,b)=>a+Number(b),0):0;
    let out=ratio&&sum>0?`<colgroup>${ratio.map(v=>`<col style="width:${(Number(v)/sum*100).toFixed(2)}%">`).join('')}</colgroup>`:'';
    for(let r=0;r<t.rows;r++){out+='<tr>';for(let c=0;c<t.cols;c++){if(tableCovered(t,r,c))continue;const m=t.merges.find(v=>v.r===r&&v.c===c),tag=r<t.headerRows?'th':'td',cell=t.cells[r]?.[c],v=String(cell?.value??'');
    out+=`<${tag}${m?` rowspan="${m.rs}" colspan="${m.cs}"`:''}${cellCss(cell?.style)}>${/\$/.test(v)?mathToHtml(v):E(v).replace(/\n/g,'<br>')}</${tag}>`;}out+='</tr>';}return out;}
  let tableEdit=null,tableSel=null,tableFocus=null,tableBlock=false;
  // 11-15(사용자: 작은 한글 창으로 표 편집기): 카드 표 칸을 누르거나 연필·표 만들기 → 표 편집 창(그 표 하나만 담은 작은 한글 창).
  function focusPreviewTable(id){const x=q();if(x)api.slot('table-window',x,id);}
  function paintTableSel(){const s=tableSel;root.querySelectorAll('.cv-tedit td,.cv-tedit th').forEach(cell=>{const d=cell.querySelector('textarea[data-tc]');if(!d)return;const [y,x]=d.dataset.tc.split(':').map(Number);cell.classList.toggle('sel',!!s&&y>=Math.min(s[0],s[2])&&y<=Math.max(s[0],s[2])&&x>=Math.min(s[1],s[3])&&x<=Math.max(s[1],s[3]));});}
  function tableEditHtml(b,name){const t=b.table;let rows='';
    for(let r=0;r<t.rows;r++){rows+='<tr>';for(let c=0;c<t.cols;c++){if(tableCovered(t,r,c))continue;const m=t.merges.find(v=>v.r===r&&v.c===c),tag=r<t.headerRows?'th':'td',sel=tableSel&&r>=Math.min(tableSel[0],tableSel[2])&&r<=Math.max(tableSel[0],tableSel[2])&&c>=Math.min(tableSel[1],tableSel[3])&&c<=Math.max(tableSel[1],tableSel[3]);
      rows+=`<${tag}${m?` rowspan="${m.rs}" colspan="${m.cs}"`:''} class="${sel?'sel':''}"><textarea rows="1" spellcheck="false" data-tc="${r}:${c}" aria-label="${r+1}행 ${c+1}열">${E(String(t.cells[r][c].value??''))}</textarea></${tag}>`;}rows+='</tr>';}
    return `<div class="cv-tile is-tedit" data-cvtile="${b.id}"><div class="pic table-pic cv-tedit"><div class="cv-tedit-wrap"><table>${rows}</table><button type="button" class="cv-tedit-add col" data-tedit="add-col" title="열 추가" aria-label="열 추가">＋</button><button type="button" class="cv-tedit-add row" data-tedit="add-row" title="행 추가" aria-label="행 추가">＋</button></div>
      <div class="cv-tedit-bar"><button type="button" data-tedit="head" aria-pressed="${t.headerRows>0}">머리 행</button><button type="button" data-tedit="merge" title="⇧를 누른 채 칸을 눌러 범위를 고른 뒤">칸 합치기</button><button type="button" data-tedit="unmerge">합치기 풀기</button><button type="button" data-tedit="del-row">줄 지우기</button><button type="button" data-tedit="del-col">칸 지우기</button><button type="button" class="pri" data-tedit="done" title="⌘Enter · Esc">완료</button></div></div><div class="cap"><b>${name}</b> <small>표 편집 중 · ${t.rows} × ${t.cols} · Tab 다음 칸 · $로 수식</small></div></div>`;}
  const refocusTable=()=>requestAnimationFrame(()=>requestAnimationFrame(focusTableCell));
  function startTableEdit(id,focus='0:0'){tableEdit=id;tableSel=null;tableFocus=focus;render();refocusTable();}
  const tcOf=el=>{const f=el?.closest?.('.eq-ce')?._field||el;return f?.matches?.('.cv-tedit textarea[data-tc]')?f:null;};
  function focusTableCell(){const k=tableFocus;if(!k)return;const f=root.querySelector(`.cv-tedit textarea[data-tc="${k}"]`);if(!f)return;mathFields?.decorate?.();const n=f._eqce||f;n.focus();const sel=getSelection(),rg=document.createRange();rg.selectNodeContents(n);rg.collapse(false);sel.removeAllRanges();sel.addRange(rg);}
  function tableOp(op){const x=q(),b=x?.blocks.find(v=>v.id===tableEdit);if(!b||b.kind!=='table')return;const [fr,fc]=(tableFocus||'0:0').split(':').map(Number);
    if(op==='done'){tableEdit=null;tableSel=null;render();return;}
    const ok=api.edit(()=>{const t=b.table,blank=()=>({value:''});
      if(op==='add-row'){if(t.rows>=30)throw Error('표는 30줄까지입니다.');t.cells.push(Array.from({length:t.cols},blank));t.rows++;}
      else if(op==='add-col'){if(t.cols>=12)throw Error('표는 12칸까지입니다.');t.cells.forEach(r=>r.push(blank()));t.cols++;}
      else if(op==='head'){t.headerRows=t.headerRows>0?0:1;}
      else if(op==='del-row'){if(t.rows<=1)throw Error('줄이 하나뿐입니다.');t.cells.splice(fr,1);t.rows--;t.headerRows=Math.min(t.headerRows,t.rows);t.merges=t.merges.filter(m=>!(fr>=m.r&&fr<m.r+m.rs)).map(m=>m.r>fr?{...m,r:m.r-1}:m);}
      else if(op==='del-col'){if(t.cols<=1)throw Error('칸이 하나뿐입니다.');t.cells.forEach(r=>r.splice(fc,1));t.cols--;t.merges=t.merges.filter(m=>!(fc>=m.c&&fc<m.c+m.cs)).map(m=>m.c>fc?{...m,c:m.c-1}:m);}
      else if(op==='merge'){if(!tableSel)throw Error('F5(또는 ⇧+누르기)로 합칠 칸을 먼저 고르세요.');applyTableCommand(t,'table:cell-merge',tableSel);}
      else if(op==='unmerge'){applyTableCommand(t,'table:cell-split',[fr,fc,fr,fc]);}});
    if(ok!==false){if(op==='del-row')tableFocus=`${Math.max(0,Math.min(fr,b.table.rows-1))}:${fc}`;if(op==='del-col')tableFocus=`${fr}:${Math.max(0,Math.min(fc,b.table.cols-1))}`;if(op==='add-row')tableFocus=`${b.table.rows-1}:0`;if(op==='add-col')tableFocus=`0:${b.table.cols-1}`;tableSel=null;render();refocusTable();}}
  root.addEventListener('input',e=>{const t=e.target.matches?.('textarea[data-cvblock]')?e.target:null;if(!t)return;const x=q(),b=x?.blocks.find(v=>v.id===t.dataset.cvblock);if(!b)return;
    api.edit(()=>{b.text=t.value;},{key:'xtext:'+b.id,light:true});});
  root.addEventListener('input',e=>{const n=e.target.matches?.('.cv-tedit textarea[data-tc]')?e.target:null;if(!n)return;const x=q(),b=x?.blocks.find(v=>v.id===tableEdit);if(!b)return;const [r,c]=n.dataset.tc.split(':').map(Number);
    api.edit(()=>{b.table.cells[r][c].value=n.value.slice(0,2000);},{key:`tc:${b.id}:${r}:${c}`,light:true});});
  root.addEventListener('focusin',e=>{const n=tcOf(e.target);if(n)tableFocus=n.dataset.tc;});
  // 11-14 3차 33: 표 바깥을 누르면 편집을 끝낸다(표는 고칠 때만 편집 모양).
  document.addEventListener('pointerdown',e=>{if(!tableEdit||e.target.closest?.('.cv-tile.is-tedit'))return;tableEdit=null;tableSel=null;render();},true);
  root.addEventListener('pointerdown',e=>{const n=tcOf(e.target);if(!n||!e.shiftKey)return;const [r,c]=n.dataset.tc.split(':').map(Number),[fr,fc]=(tableFocus||n.dataset.tc).split(':').map(Number);e.preventDefault();tableSel=[fr,fc,r,c];
    root.querySelectorAll('.cv-tedit td,.cv-tedit th').forEach(cell=>{const d=cell.querySelector('textarea[data-tc]');if(!d)return;const [y,x]=d.dataset.tc.split(':').map(Number);cell.classList.toggle('sel',y>=Math.min(fr,r)&&y<=Math.max(fr,r)&&x>=Math.min(fc,c)&&x<=Math.max(fc,c));});},true);
  root.addEventListener('click',e=>{const k=e.target.closest?.('[data-tedit]')?.dataset.tedit;if(!k||!tableEdit)return;e.preventDefault();e.stopPropagation();tableOp(k);},true);
  root.addEventListener('keydown',e=>{if(!tableEdit)return;
    // 11-14(시안 review-1114d 35번 ③): 한글처럼 F5로 칸 고르기 → 화살표로 넓히기 → M 합치기 · S 나누기. Esc는 고르기부터 푼다.
    if(e.key==='F5'){e.preventDefault();e.stopPropagation();const [r,c]=(tableFocus||'0:0').split(':').map(Number);tableBlock=true;tableSel=[r,c,r,c];paintTableSel();return;}
    if(tableBlock){const k=String(e.key).toLowerCase();
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();tableBlock=false;tableSel=null;paintTableSel();return;}
      const mv={ArrowRight:[0,1],ArrowLeft:[0,-1],ArrowDown:[1,0],ArrowUp:[-1,0]}[e.key];const t=q()?.blocks.find(v=>v.id===tableEdit)?.table;
      if(mv&&t){e.preventDefault();e.stopPropagation();tableSel=[tableSel[0],tableSel[1],Math.max(0,Math.min(t.rows-1,tableSel[2]+mv[0])),Math.max(0,Math.min(t.cols-1,tableSel[3]+mv[1]))];paintTableSel();return;}
      if(k==='m'||e.key==='ㅡ'||e.code==='KeyM'){e.preventDefault();e.stopPropagation();tableBlock=false;tableOp('merge');return;}
      if(k==='s'||e.key==='ㄴ'||e.code==='KeyS'){e.preventDefault();e.stopPropagation();tableBlock=false;const [r,c]=tableSel;tableFocus=`${r}:${c}`;tableSel=null;tableOp('unmerge');return;}
      if(!['Shift','Meta','Control','Alt'].includes(e.key)){tableBlock=false;tableSel=null;paintTableSel();}}
    if(e.key==='Escape'||(e.key==='Enter'&&(e.metaKey||e.ctrlKey))){e.preventDefault();e.stopPropagation();tableOp('done');return;}
    const n=tcOf(e.target);if(!n||e.isComposing||e.keyCode===229)return;const x=q(),t=x?.blocks.find(v=>v.id===tableEdit)?.table;if(!t)return;let [r,c]=n.dataset.tc.split(':').map(Number);const host=e.target;
    const go=(dr,dc)=>{let y=r,z=c;for(let i=0;i<60;i++){z+=dc;y+=dr;if(z>=t.cols){z=0;y++;}if(z<0){z=t.cols-1;y--;}if(y<0||y>=t.rows)return false;if(!tableCovered(t,y,z))break;}tableFocus=`${y}:${z}`;focusTableCell();return true;};
    const caret=getSelection(),txt=host.textContent||'',atEnd=caret.rangeCount&&caret.isCollapsed&&(caret.focusNode===host?caret.focusOffset>=host.childNodes.length:caret.focusOffset>=(caret.focusNode?.textContent?.length||0)&&!caret.focusNode?.nextSibling),atStart=caret.rangeCount&&caret.isCollapsed&&caret.focusOffset===0&&!caret.focusNode?.previousSibling;void txt;
    if(e.key==='Tab'){e.preventDefault();e.stopPropagation();if(!go(0,e.shiftKey?-1:1)&&!e.shiftKey)tableOp('add-row');return;}
    if(e.key==='Enter'){e.preventDefault();e.stopPropagation();go(1,0);return;}
    if(e.key==='ArrowDown'){e.preventDefault();go(1,0);}else if(e.key==='ArrowUp'){e.preventDefault();go(-1,0);}else if(e.key==='ArrowRight'&&atEnd){e.preventDefault();go(0,1);}else if(e.key==='ArrowLeft'&&atStart){e.preventDefault();go(0,-1);}},true);
  // 11-14 시안 review-1114b 1번(A·A·A): 빈 칸의 표 단추 → 그 칸 바로 아래에 붙는 작은 판. 격자를 끌어(올려) 행×열을 고르고 누르면 만든다.
  // 첫 줄 머리 행은 처음에 켬. 끝 줄·끝 칸에 올리면 격자가 늘어난다(행 20·열 12까지). 화살표로 고르고 Enter, Esc로 닫음.
  function tableGrid(btn,x,id){closeTileMenu();const r=btn.closest('.cv-tile')?.getBoundingClientRect()||btn.getBoundingClientRect();
    let R=6,C=6,sel={r:3,c:3};const el=tileMenuEl=document.createElement('div');el.className='cv-tile-menu cv-table-grid';el.setAttribute('role','dialog');el.setAttribute('aria-label','표 만들기');el.tabIndex=-1;
    const paint=()=>{el.querySelector('.ctg-title').textContent=`표 만들기 · ${sel.r} × ${sel.c}`;const g=el.querySelector('.ctg-cells');g.style.gridTemplateColumns=`repeat(${C},16px)`;
      if(g.children.length!==R*C){g.innerHTML='';for(let i=0;i<R;i++)for(let j=0;j<C;j++){const c=document.createElement('button');c.type='button';c.dataset.r=i+1;c.dataset.c=j+1;c.tabIndex=-1;c.setAttribute('aria-label',`${i+1}행 ${j+1}열`);g.append(c);}}
      for(const c of g.children)c.classList.toggle('on',+c.dataset.r<=sel.r&&+c.dataset.c<=sel.c);};
    el.innerHTML='<p class="ctg-title"></p><div class="ctg-cells"></div><label class="ctg-head"><input type="checkbox" checked> 첫 줄은 머리 행</label><p class="ctg-hint">격자를 끌어 고르고 누르면 만듭니다</p>';
    Object.assign(el.style,{left:`${Math.round(Math.min(r.left,innerWidth-260))}px`,top:`${Math.round(Math.min(r.bottom+6,innerHeight-260))}px`});document.body.append(el);paint();el.focus();
    const grow=(r1,c1)=>{let ch=false;if(r1>=R&&R<20){R++;ch=true;}if(c1>=C&&C<12){C++;ch=true;}if(ch){el.querySelector('.ctg-cells').innerHTML='';}sel={r:r1,c:c1};paint();};
    const make=()=>{const head=el.querySelector('.ctg-head input').checked,{r:rows,c:cols}=sel;closeTileMenu();if(api.slot('make-table',x,id,{rows,cols,head}))focusPreviewTable(id);};
    el.addEventListener('pointerover',e=>{const c=e.target.closest('.ctg-cells button');if(c)grow(+c.dataset.r,+c.dataset.c);});
    el.addEventListener('click',e=>{if(e.target.closest('.ctg-cells button'))make();});
    el.addEventListener('keydown',e=>{if(e.target.matches('input'))return;const k={ArrowRight:[0,1],ArrowLeft:[0,-1],ArrowDown:[1,0],ArrowUp:[-1,0]}[e.key];
      if(k){e.preventDefault();e.stopPropagation();grow(Math.max(1,Math.min(20,sel.r+k[0])),Math.max(1,Math.min(12,sel.c+k[1])));}else if(e.key==='Enter'){e.preventDefault();e.stopPropagation();make();}});}
  // 11-14(지적 6): 고른 칸은 아무 곳이나 누르면 풀린다 — 그 칸 자신·클립보드 창(넣으려는 동작)·칸 메뉴를 누를 때만 그대로.
  document.addEventListener('pointerdown',e=>{if(!tileSel)return;const t=e.target;if(t.closest?.(`.cv-tile[data-cvtile="${CSS.escape(tileSel)}"]`)||t.closest?.('.clp,.clpb,.cv-tile-menu'))return;
    if(window.fiveEClipboard?.isOpen?.()&&!t.closest?.('.cv-tile[data-cvtile]')){window.fiveEClipboard.close();return;}// 고르기 중이던 클립보드도 닫으며 풀림(닫힘 → 고른 표시 풀기)
    setTileSel(null);},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&tileMenuEl){e.preventDefault();closeTileMenu();}});
  // 11-14(지적 8) → 1.7.1 사용자 결정: 고른 칸 — Delete·⌫는 그 칸의 그림만 비움(칸은 남음, ⌘Z로 되돌림). 칸째 지우기는 휴지통 단추. Esc는 고르기만 풂. 글을 쓰는 중이면 건드리지 않는다.
  // 11-14(지적 10): ⌘Enter(윈도우 Ctrl+Enter) — 고른 칸(없으면 마우스가 올라간 칸)이 그림이면 편집 창, 표면 표 편집, 빈 칸이면 그림 넣기 메뉴.
  let hoverTile=null;root.addEventListener('pointerover',e=>{hoverTile=e.target.closest?.('.cv-tile[data-cvtile]')?.dataset.cvtile||null;});
  document.addEventListener('keydown',e=>{if(e.key!=='Enter'||!(e.metaKey||e.ctrlKey)||e.isComposing||e.target.closest?.('input,textarea,select,[contenteditable="true"],dialog[open]'))return;
    const id=tileSel||hoverTile,x=q(),b=id&&x?.blocks.find(v=>v.id===id);if(!b)return;e.preventDefault();e.stopPropagation();
    if(b.kind==='table'){startTableEdit(id);return;}if(b.kind==='figure'&&b.figure){api.slot('edit',x,id);return;}
    const btn=root.querySelector(`.cv-tile[data-cvtile="${CSS.escape(id)}"] [data-cvslot-act="add-pic"]`);if(btn)tileMenu(btn,x,id);},true);
  document.addEventListener('keydown',e=>{if(!tileSel||e.isComposing||e.target.closest?.('input,textarea,select,[contenteditable="true"],dialog[open]'))return;
    if(e.key==='Escape'&&!window.fiveEClipboard?.isOpen?.()){e.preventDefault();setTileSel(null);return;}
    if((e.key==='Delete'||e.key==='Backspace')&&!e.metaKey&&!e.ctrlKey&&!e.altKey){const x=q(),id=tileSel;if(!x)return;e.preventDefault();e.stopPropagation();api.slot('clear-figure',x,id);}
    // 1.7.3: 고른 그림 칸 ⌘C — 5E 복사 하나로(600 dpi 흰 바탕·실제 크기, 5E 클립보드에도, 머리줄 단추로 날아감).
    if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='c'){const b=q()?.blocks.find(v=>v.id===tileSel);if(b?.kind!=='figure'||!b.figure?.data)return;e.preventDefault();e.stopPropagation();
      const img=root.querySelector(`.cv-tile[data-cvtile="${CSS.escape(tileSel)}"] img`);void copyToClipboard({dataUrl:b.figure.data,sourceRect:img?.getBoundingClientRect()||null,from:'5E_exam',name:b.label||'문항 그림'});}});
  // 끌기: 잡는 순간 칸들을 켜고, 가까운 칸을 밝힌다.
  const liveTiles=()=>[...root.querySelectorAll('.cv-tile[data-cvtile]')].filter(t=>q()?.blocks.find(v=>v.id===t.dataset.cvtile)?.kind==='figure');
  function nearTile(e){const tiles=liveTiles();if(!tiles.length)return null;const box=tiles.map(t=>t.getBoundingClientRect()),M=90;
    const L=Math.min(...box.map(r=>r.left)),R=Math.max(...box.map(r=>r.right)),T=Math.min(...box.map(r=>r.top)),B=Math.max(...box.map(r=>r.bottom));
    if(e.clientX<L-M||e.clientX>R+M||e.clientY<T-M||e.clientY>B+M)return null;
    let best=null,bd=Infinity;tiles.forEach((t,i)=>{const r=box[i],dx=Math.max(r.left-e.clientX,0,e.clientX-r.right),dy=Math.max(r.top-e.clientY,0,e.clientY-r.bottom),d=dx*dx+dy*dy;if(d<bd){bd=d;best=t;}});return best;}
  const clearNear=()=>root.querySelectorAll('.cv-drop-near').forEach(n=>n.classList.remove('cv-drop-near'));
  document.addEventListener('dragstart',e=>{if(isDrawerDrag(e.dataTransfer))root.classList.add('cv-drag-live');});
  document.addEventListener('dragend',()=>{root.classList.remove('cv-drag-live');clearNear();});
  root.addEventListener('dragover',e=>{if(!isDrawerDrag(e.dataTransfer))return;root.classList.add('cv-drag-live');const t=nearTile(e);if(t&&t.classList.contains('cv-drop-near')){e.preventDefault();e.dataTransfer.dropEffect='copy';return;}clearNear();if(!t)return;e.preventDefault();e.dataTransfer.dropEffect='copy';t.classList.add('cv-drop-near');});
  root.addEventListener('dragleave',e=>{if(!root.contains(e.relatedTarget))clearNear();});
  // 클립보드(11-14): 자료 칸에 그림 넣기 — 끌어 놓기와 클립보드 「넣기」가 같이 쓴다.
  // tileId(끌어 놓은 칸) → 골라 둔 칸 → 왼쪽 빈 칸 → 칸을 하나 더(3개까지). 고른 칸에 그림이 있으면 바꾼다.
  function insertClipFigure(it,tileId=tileSel){const x=q();if(!it||!x)throw Error('문항 카드를 연 뒤 넣으세요.');let placed=null;tileSel=null;// 넣은 뒤 다시 그릴 때 「고른 칸」 표시가 남지 않게 먼저 푼다
    const ok=api.edit(()=>{let slot=tileId&&x.blocks.find(b=>b.id===tileId&&b.kind==='figure');
      if(!slot)slot=slotsOf(x).find(b=>b.kind==='figure'&&!b.figure);
      if(!slot){const L=materialLayout(x);if(!L||slotsOf(x).length!==L.count)throw Error('자료가 상자·묶음 안에 섞여 있어 여기에 넣을 수 없습니다.');if(L.count>=3)throw Error('자료 칸은 3개까지입니다. 칸을 골라 바꾸거나 칸 하나를 지운 뒤 넣으세요.');
        setMaterialLayout(x,{count:L.count+1});slot=slotsOf(x).find(b=>b.kind==='figure'&&!b.figure);}
      if(!slot)throw Error('빈 자료 칸을 만들지 못했습니다.');
      slot.figure={name:`${it.name||'클립보드 그림'}.png`.slice(0,200),data:it.src,...(it.w?{width:it.w,height:it.h}:{})};placed=slot.id;});
    if(ok===false)throw Error('자료 칸에 넣지 못했습니다 — 아래 상태 줄의 이유를 확인하세요.');
    // 11-14 지적 22: 그래프 객체가 든 클립보드 항목은 그림을 먼저 넣고, 5E가 그래프 원본을 품은 그림으로 바꿔 준다(칸을 열면 그래프 편집 창).
    if(placed&&Array.isArray(it.objects)&&it.objects.some(o=>o?.type==='coordplane')&&window.parent!==window){const own=location.protocol==='file:'?'*':location.origin;
      window.parent.postMessage({channel:'5e-question-sheet',action:'graph-figure',qid:x.id,key:'block:'+placed,name:it.name||'그래프',graph:{objects:it.objects,groups:[]}},own);}
    // 1.7.3: 그래프가 아니어도 5E 객체(라벨·길이 표시·글·도형)가 들어 있으면 그 원본을 품은 그림으로 바꿔 준다 — 칸에서 「고치기」로 객체를 그대로 고친다.
    else if(placed&&Array.isArray(it.objects)&&it.objects.some(o=>o&&(o.type!=='image'||o.aiEditableLabelPlan?.labels?.length||o.aiLabelEditingBackground))&&window.parent!==window){const own=location.protocol==='file:'?'*':location.origin;
      window.parent.postMessage({channel:'5e-question-sheet',action:'objects-figure',qid:x.id,key:'block:'+placed,name:it.name||'5E 그림',objects:it.objects},own);}
    tileSel=null;window.fiveEClipboard?.sync?.();
    // 1.7.3(시안 10): 넣은 칸의 화면 자리(위 문서 좌표)를 돌려준다 — 클립보드가 카드에서 이 칸으로 날아가는 모습을 그린다.
    const pic=placed&&document.querySelector(`[data-cvtile="${placed}"] .pic, [data-cvtile="${placed}"]`)?.getBoundingClientRect();
    if(!pic||!(pic.width>0))return null;let ox=0,oy=0;try{const f=window.frameElement?.getBoundingClientRect();if(f){ox=f.left;oy=f.top;}}catch{}
    return {left:pic.left+ox,top:pic.top+oy,width:pic.width,height:pic.height};}
  // 11-14 시안 review-1114b 2번(A·A·A): 칸에서 연 AI 작업 표시. 도는 동안 = 그림 흐림 + 파란 숨쉬는 테두리 + 아래 띠(작업·시간·4칸 단계),
  // 끝 = 초록 테두리 + 「결과 보기 · 이 칸에 넣기」, 실패 = 빨간 테두리 + 「다시 하기」. 저절로 넣지 않는다(11-11). 단계 칸은 AI 창 로딩과 같은 시간 기준.
  const aiJobs=new Map(),AI_STEPS={graph:[['축·눈금 읽기',12],['곡선·점 찾기',30],['편집 객체로',15],['검증',8]],image:[['원본 읽기',12],['그림 새로 그리기',50],['배경 정리',5],['결과 확인',6]]};
  const aiWord=(k,st)=>k==='graph'?(st==='busy'?'그래프 복원 중':st==='failed'?'복원 실패':'복원 끝'):(st==='busy'?'이미지 변환 중':st==='failed'?'변환 실패':'변환 끝');
  const aiClock=ms=>{const t=Math.max(0,Math.floor(ms/1000));return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;};
  const toParent=msg=>window.parent!==window&&window.parent.postMessage({channel:'5e-question-sheet',...msg},location.protocol==='file:'?'*':location.origin);
  let aiRaf=0;
  function paintAiJobs(){cancelAnimationFrame(aiRaf);aiRaf=0;const x=q();
    root.querySelectorAll('.cv-ai-job').forEach(n=>{const id=n.closest('.cv-tile')?.dataset.cvtile,j=id&&aiJobs.get(id);if(!j||j.qid!==x?.id)n.remove();});
    document.dispatchEvent(new CustomEvent('cv-ai-jobs',{detail:{qid:x?.id,jobs:[...aiJobs].filter(([,j])=>j.qid===x?.id).map(([id,j])=>({id,state:j.state,kind:j.kind,text:j.state==='busy'?`● ${aiWord(j.kind,'busy')} · ${aiClock(Date.now()-j.startedAt)}`:aiWord(j.kind,j.state)}))}}));
    if(!x)return;let busy=false;
    for(const [id,j] of aiJobs){if(j.qid!==x.id)continue;const tile=root.querySelector(`.cv-tile[data-cvtile="${CSS.escape(id)}"]`),pic=tile?.querySelector('.pic');if(!pic)continue;
      let n=pic.querySelector('.cv-ai-job');if(!n){n=document.createElement('div');n.className='cv-ai-job';pic.append(n);}
      if(n.dataset.state!==j.state){n.dataset.state=j.state;
        n.innerHTML=j.state==='busy'?`<div class="cv-ai-band"><span class="cv-ai-t"></span><span class="cv-ai-steps">${AI_STEPS[j.kind].map(([nm])=>`<i title="${nm}"><b></b></i>`).join('')}</span></div>`
          :`<div class="cv-ai-done"><span class="cv-ai-t">${aiWord(j.kind,j.state)}</span>${j.state==='failed'?'<button type="button" data-ai-job-act="open">다시 하기</button>':'<button type="button" data-ai-job-act="open">결과 보기</button><button type="button" class="pri" data-ai-job-act="send">이 칸에 넣기</button>'}<button type="button" class="x" data-ai-job-act="dismiss" aria-label="표시 지우기" title="표시 지우기">×</button></div>`;
        n.title=j.state==='busy'?'AI 창을 닫아도 작업은 계속됩니다 · 눌러서 AI 창의 그 작업 보기':'';}
      if(j.flash&&Date.now()-j.flash<2600)n.dataset.flash='true';else delete n.dataset.flash;
      if(j.state==='busy'){busy=true;const el=Date.now()-j.startedAt,steps=AI_STEPS[j.kind];n.querySelector('.cv-ai-t').textContent=`● ${aiWord(j.kind,'busy')} · ${aiClock(el)}`;
        let t=el/1000;n.querySelectorAll('.cv-ai-steps b').forEach((b,i)=>{const sec=steps[i][1],last=i===steps.length-1,f=last?Math.min(.92,Math.max(0,t)/sec):Math.min(1,Math.max(0,t)/sec);b.style.width=`${Math.round(f*100)}%`;t-=sec;});}
      else if(j.flash&&Date.now()-j.flash<2600)busy=true;}
    if(busy)aiRaf=requestAnimationFrame(()=>setTimeout(paintAiJobs,250));}
  window.addEventListener('message',e=>{const m=e.data;if(e.source!==window.parent||m?.channel!=='5e-question-sheet')return;
    if(m.action==='ai-job'&&typeof m.key==='string'&&m.key.startsWith('block:')){const id=m.key.slice(6),prev=aiJobs.get(id);
      aiJobs.set(id,{qid:m.qid,taskId:m.taskId,kind:m.kind,state:m.state,startedAt:m.state==='busy'&&prev?.taskId===m.taskId&&prev.state==='busy'?prev.startedAt:m.state==='busy'?Date.now():prev?.startedAt||Date.now(),flash:m.state==='completed'&&prev?.state!=='completed'?Date.now():prev?.flash||0});paintAiJobs();}
    else if(m.action==='figure-ready'&&typeof m.key==='string'&&m.key.startsWith('block:')&&aiJobs.has(m.key.slice(6))&&aiJobs.get(m.key.slice(6)).state!=='busy'){aiJobs.delete(m.key.slice(6));paintAiJobs();}
    else if(m.action==='ai-job-gone'){for(const [id,j] of aiJobs)if(j.taskId===m.taskId)aiJobs.delete(id);paintAiJobs();}});
  root.addEventListener('click',e=>{const job=e.target.closest?.('.cv-ai-job');if(!job)return;e.preventDefault();e.stopPropagation();const id=job.closest('.cv-tile')?.dataset.cvtile,j=id&&aiJobs.get(id);if(!j)return;
    const act=e.target.closest('[data-ai-job-act]')?.dataset.aiJobAct||'open';if(act==='dismiss'){aiJobs.delete(id);paintAiJobs();return;}
    toParent({action:act==='send'?'ai-job-send':'ai-job-open',qid:j.qid,key:'block:'+id,taskId:j.taskId});},true);
  new MutationObserver(()=>{if(aiJobs.size&&!aiRaf)paintAiJobs();}).observe(root,{childList:true,subtree:true});
  root.addEventListener('drop',async e=>{if(!isDrawerDrag(e.dataTransfer))return;const t=nearTile(e);root.classList.remove('cv-drag-live');clearNear();if(!t)return;e.preventDefault();
    let it=null;try{it=await drawerFromDrop(e.dataTransfer);}catch{}
    if(!it){api.status?.('클립보드 그림을 읽지 못했습니다.',true);return;}
    try{insertClipFigure(it,t.dataset.cvtile);if(it.moving)void clipConsume(it.id);}catch(err){api.status?.(err.message,true);}});
  root.addEventListener('click',e=>{if(!e.target.closest('[data-cvanswers]'))return;e.stopPropagation();setAnswersShown(!answersShown());});
  // 고르는 중에는 그림을 누르기만 해도 골라진다(두 번 눌러 크게 보기는 고르기를 마친 뒤).
  root.addEventListener('click',e=>{if(!pastPick.size)return;const f=e.target.closest('.cv-left .past-list figure.past');if(!f||e.target.closest('button,a,input,textarea,select'))return;const id=f.querySelector('[data-cvpick]')?.dataset.cvpick;if(id)togglePick(id,e.shiftKey);});
  root.addEventListener('dblclick',e=>{const f=e.target.closest('.cv-left .past-list figure.past');if(!f||e.target.closest('button')||pastPick.size)return;
    if(f.classList.contains('book')){Object.assign(pastFilter,{bookview:'page',bookpage:Number(f.dataset.page)||1,query:''});store.set('past',pastFilter);render();return;}zoomTo([...root.querySelectorAll('.cv-left .past-list figure.past')].indexOf(f));});
  // Esc·←→는 문서 전체에서 받는다(상세검색에서 고른 뒤 다시 그리면 커서가 칸 밖 body로 빠지기 때문, WebKit).
  root.ownerDocument.addEventListener('keydown',e=>{
    if(pastPick.size&&!root.hidden&&!e.target.matches?.('input,textarea,select,[contenteditable]')){if(e.key==='Escape'){e.preventDefault();pastPick.clear();pastAnchor=-1;pickSync();return;}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='a'){e.preventDefault();for(const id of pickIds())pastPick.add(id);pickSync();return;}}
    if(pastZoom>=0&&root.querySelector('.lp-zoom')){if(e.key==='Escape'){e.preventDefault();zoomTo(-1);return;}if(e.key==='ArrowLeft'||e.key==='ArrowRight'){if(e.target.matches?.('input,textarea,select'))return;e.preventDefault();zoomTo(pastZoom+(e.key==='ArrowRight'?1:-1));return;}}
    if(pastAdvOpen&&e.key==='Escape'){pastAdvOpen=false;const pop=root.querySelector('[data-cvslot="adv"]');if(pop)pop.hidden=true;root.querySelector('[data-cvadv]')?.setAttribute('aria-expanded','false');}
  });
  root.addEventListener('dblclick',e=>{const sp=e.target.closest('.cv-split');if(!sp||sp.dataset.cvsplit==='idea')return;store.set(sp.dataset.cvsplit==='left'?'lw':'rw',null);render();});
  // 시험지 전체 보기: 다른 문항을 한 번 누르면 그 문항 자리에 옅은 테(고르기만), 두 번 누르면 그 문항 카드로 돌아간다.
  root.addEventListener('click',e=>{const hit=e.target.closest('.pg-q-hit');if(!hit)return;root.querySelectorAll('.pg-q-hit.is-picked').forEach(n=>n!==hit&&n.classList.remove('is-picked'));hit.classList.toggle('is-picked');});
  root.addEventListener('dblclick',e=>{const hit=e.target.closest('.pg-q-hit');if(!hit)return;panels.view='card';store.set('view','card');api.open(hit.dataset.cvpgQ);});
  // 조판 칸(한글 층)의 「이 문항 | 시험지 전체」
  hwpLayer.addEventListener('click',e=>{const b=e.target.closest('.ts-scope [data-cvview]');if(b)setView(b.dataset.cvview);});
  // 한글 창에서 고친 글을 카드 칸에 옮긴다(입력 중인 칸은 건드리지 않는다). 카드 전체를 다시 그리지 않아 한글 창 입력이 끊기지 않는다.
  function syncFields(target){const x=q();if(!x||x!==target)return;
    for(const t of root.querySelectorAll('[data-cvf]')){if(t===document.activeElement||t._eqce?.contains(document.activeElement))continue;const f=t.dataset.cvf;
      const v=f==='passage'?(x.blocks.find(b=>b.kind==='text'&&!b.box)?.text||''):f==='answer'?(x.modelAnswer||''):f==='points'?String(x.points??''):String(x[f]??'');
      if(t.value!==v){t.value=v;if(t.tagName==='TEXTAREA')fit(t);}}mathFields?.refresh();
    for(const t of root.querySelectorAll('textarea[data-cvblock]')){if(t===document.activeElement||t._eqce?.contains(document.activeElement))continue;const v=x.blocks.find(b=>b.id===t.dataset.cvblock)?.text||'';if(t.value!==v){t.value=v;fit(t);}}
    // 11-15: 한글 창에서 고친 표 칸 글도 카드 자료 칸에 바로 보이게(전에는 입력칸만 맞추고 자료 칸 그림은 옛 모양 그대로였다). 표 편집 중인 칸은 건드리지 않는다.
    const mat=root.querySelector('.cv-matrow .cv-v');if(mat&&!mat.contains(document.activeElement)&&!tableEdit){const html=slotsHtml(x);if(mat.innerHTML!==html)mat.innerHTML=html;}
    refreshLight();}
  return {saveBack,render,refreshLight,setView,syncFields,
    // 11-12 작업 칸
    insertClipFigure,clipLabel,flashTile,clearTileSel:()=>{if(tileSel)setTileSel(null);},clipCardOn:()=>!!(bench.card&&q())&&!(bench.board&&!bench.bfold&&(panels.lib||bench.fold)),clipBoardOn:()=>!!(bench.board&&!bench.bfold),
    confirmSwitch,confirmBoardSwitch,setCard(on){if(on&&!bench.card){panels.rightOpen=true;store.set('rightOpen',true);}/* 11-14: 문항 카드를 열면 조판도 같이 연다(카드 2 : 조판 1이 기본) */bench.card=!!on;if(!on){bench.fold=false;bench.bfold=false;cardSnap=null;}else if(bench.board){bench.bfold=true;bench.fold=false;}},openBoard,closeCard,closeBoard,closeCardQuiet(){bench.card=false;bench.fold=false;bench.bfold=false;cardSnap=null;},
    toggleLib(){panels.lib=!panels.lib;store.set('lib',panels.lib);if(!root.hidden&&!root.closest('[hidden]'))render();},libOn:()=>!!panels.lib,cardOn:()=>bench.card&&!!q(),
    benchBusy:()=>!!bench.board||(bench.card&&!!q()),ideaState:()=>bench.board?{id:bench.board}:null,aimField,resetIdea(){},
    refreshTabs(){const tabs=root.querySelector('.cv-qtabs');if(tabs){const sc=tabs.scrollLeft;tabs.outerHTML=tabsHtml();root.querySelector('.cv-qtabs').scrollLeft=sc;}},
    clearSourceSearch(){srcQuery[panels.tab]='';store.set('srcq',srcQuery);const n=root.querySelector('[data-cvsrc]');if(n)n.value='';},refreshLibrary(){if(panels.lib&&['past','textbooks'].includes(panels.tab))renderPast();},
    // 「보내기 → ExamPool」로 받은 자료가 보이게: 라이브러리 칸을 열고 기출·교과서 탭이 아니면 기출 탭으로(가져온 자료는 목록 맨 위).
    // 11-13 밤: 다른 화면(라이브러리·판 목록)에서 들어올 때 — 고른 문항·판 그림 자리에서 커지며 열린다(화면 전체 흐림 대신).
    enterFrom(rect){finishPanes();if(root.hidden||root.closest('[hidden]'))return;root.getAnimations().forEach(a=>a.cancel());if(reduceMotion())return;
      const o={duration:PANE_MS,easing:PANE_EASE,fill:'both'},main=root.querySelector(':scope>[data-pane="board"]')||root.querySelector(':scope>[data-pane="card"]');
      const fade=n=>n.animate([{opacity:0},{opacity:0,offset:.4},{opacity:1}],o);
      if(!main||!rect||!(rect.width>4)){root.animate([{opacity:0},{opacity:1}],{duration:220,easing:PANE_EASE});return;}
      const r=main.getBoundingClientRect();main.animate([{transformOrigin:'0 0',transform:`translate(${rect.left-r.left}px,${rect.top-r.top}px) scale(${rect.width/r.width},${rect.height/r.height})`},{transformOrigin:'0 0',transform:'none'}],o);
      for(const c of main.children)c.animate([{opacity:0},{opacity:0,offset:.3},{opacity:1}],o);
      root.querySelectorAll(':scope>[data-pane]').forEach(n=>{if(n!==main)fade(n);});if(!hwpLayer.hidden)fade(hwpLayer);},
    showPicks(){panels.lib=true;store.set('lib',true);if(!['past','textbooks'].includes(panels.tab)){panels.tab='past';store.set('tab','past');}render();},showHwp(){openTs();panels.right='paper';store.set('right','paper');render();},refreshAi(){if(panels.rightOpen&&panels.right==='ai'){renderAi();markAiSeen();}else{const r=root.querySelector('.cv-rseg [data-cvright="ai"]');if(r&&q()){const n=unseenAi(q());r.querySelector('.badge')?.remove();if(n)r.insertAdjacentHTML('beforeend',`<i class="badge">${n}</i>`);}}},showAi(){openTs();panels.right='ai';store.set('right','ai');render();},toggleNav(){setPanel('nav',!panels.nav);},get navOpen(){return panels.nav;},get tab(){return panels.tab;}};
}
