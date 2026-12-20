// 수동 출제(선택 모드) 단계 — 화면 없이 시험하는 순수 로직(12-14).
// 고정 7단계 대신: 선생님 말에 이미 있는 조건(15개정 물리학Ⅱ·난이도·배점·형식 …)은 묻지 않고,
// 과목이 정해지면 그 과목의 단원을 묻고, 고른 성취기준에 걸린 기출만 같은 과목·연도 안에서 보여 준다.
// 근거는 실제 자료에서 고른 것(성취기준 원문·기출 분석 카드)만 문항에 연결한다.
import {rememberStandards} from './quality.js';

const squash=s=>String(s??'').normalize('NFC').replace(/\s+/g,'');
const LEVEL=v=>/^(Ⅱ|II|2)$/i.test(v)?'Ⅱ':/^(Ⅰ|I|1)$/i.test(v)?'Ⅰ':'';
// 수준 숫자 뒤에 오면 과목 수준이 아닌 말(「물리 2문항」 「물리 2점」)
const NOT_LEVEL=/^\s*(?:점|개|번|문항|문제|학년|학기|차시|쪽|장|시간|분)/;
const FAMILIES=[
  // [과목 이름, 수준 없이도 과목으로 볼 말, 수준이 붙을 때만 과목으로 볼 줄임말]
  ['물리학',/물리학|물리(?=$|[^가-힣]|[은는을를로의도](?:$|[^가-힣]))/y,/물리학|물리|물/y],
  ['화학',/화학/y,/화학|화/y],
  ['생명과학',/생명과학/y,/생명과학|생명|생과|생물|생/y],
  ['지구과학',/지구과학/y,/지구과학|지구|지과|지/y]
];
export const KICE_LATEST=2027,KICE_FIRST=2018;

// 선생님 말에서 과목·개정을 읽는다. 「15개정 물리2」 → {edition:'2015',subject:'물리학Ⅱ'}.
export function readSubject(text){
  const t=String(text||'').normalize('NFC');
  const ed=/(?:20)?15\s*개정/.test(t)?'2015':/(?:20)?22\s*개정/.test(t)?'2022':null;
  // 말에 나온 과목 말을 모두 모은다: {at 위치, leveled 수준·번호까지 분명한지, r 읽은 결과}
  const hits=[];
  const ig=/통합\s*과학/.exec(t);
  if(ig){
    const lv=/^\s*(1|2|Ⅰ|Ⅱ)(?![0-9])/.exec(t.slice(ig.index+ig[0].length));
    // 「통합과학 2문항」은 문항 수, 「통합과학2」·「통합과학1 문항」은 과목(물리2와 같은 규칙)
    const aft=lv?t.slice(ig.index+ig[0].length+lv[0].length):'';
    const count=lv&&/[12]/.test(lv[1])&&(/^\s/.test(lv[0])?NOT_LEVEL.test(aft):/^(?:점|개|번|문항|문제|학년|학기|차시|쪽|장|시간|분)/.test(aft));
    if(lv&&!count){const n=/^(1|Ⅰ)$/.test(lv[1])?'1':'2';hits.push({at:ig.index,leveled:true,r:{edition:'2022',subject:'통합과학'+n,family:'통합과학',span:ig[0]+lv[0]}});}
    else hits.push({at:ig.index,leveled:false,r:ed==='2015'?{edition:'2015',subject:'통합과학',family:'통합과학',span:ig[0]}:{edition:ed,subject:null,family:'통합과학',span:ig[0],options:ed==='2022'?['통합과학1','통합과학2']:['통합과학1','통합과학2','통합과학']}});
  }
  for(let i=0;i<t.length;i++){
    if(i>0&&/[가-힣]/.test(t[i-1]))continue;// 「동물」 「생물학적」처럼 낱말 가운데는 보지 않는다
    for(const [name,bare,short] of FAMILIES){
      short.lastIndex=i;const m=short.exec(t);if(!m)continue;
      const rest=t.slice(i+m[0].length),lv=rest.match(/^\s*(Ⅱ|Ⅰ|II|I(?![A-Za-z])|2|1)(?![0-9])/);
      // 「물리2 문항」은 물리학Ⅱ, 「물리 2문항」·「물리2문항」은 문항 수: 숫자가 과목 말에 붙어 있고 뒤 말과 떨어져 있어야 수준으로 본다.
      const after=lv?rest.slice(lv[0].length):'',digit=lv&&/[12]/.test(lv[1]),attached=lv&&!/^\s/.test(lv[0]);
      const isLevel=lv&&(!digit||(attached?!/^(?:점|개|번|문항|문제|학년|학기|차시|쪽|장|시간|분)/.test(after)&&!/^\s*(?:점|개|번)/.test(after):!NOT_LEVEL.test(after)));
      if(isLevel){
        const level=LEVEL(lv[1]);
        hits.push({at:i,leveled:true,r:{edition:'2015',subject:name+level,family:name,level,span:m[0]+lv[0],...(ed==='2022'?{conflict:'Ⅰ·Ⅱ 과목은 2015 개정 과목이라 2015 개정으로 봤어요'}:{})}});break;
      }
      bare.lastIndex=i;const b=bare.exec(t);if(!b)continue;
      hits.push({at:i,leveled:false,r:ed==='2022'?{edition:'2022',subject:name,family:name,span:b[0]}
        :ed==='2015'?{edition:'2015',subject:null,family:name,span:b[0],options:[name+'Ⅰ',name+'Ⅱ']}
        :{edition:null,subject:null,family:name,span:b[0],options:[name+'Ⅰ',name+'Ⅱ',name]}});break;
    }
  }
  if(!hits.length)return {edition:ed,subject:null,family:null,span:''};
  hits.sort((x,y)=>x.at-y.at);
  // 수준까지 분명히 말한 과목이 있으면 그것을 쓴다(「화학 반응 소재로 물리학Ⅱ」에서 앞의 소재 말 「화학」이 과목을 가로채지 않게).
  const sure=hits.filter(h=>h.leveled),pool=sure.length?sure:hits;
  const subjects=[...new Set(sure.map(h=>h.r.subject))];
  // 서로 다른 과목을 분명히 둘 이상 말했으면 하나를 짐작해 섞지 않고 그 과목들 중에서 묻는다.
  if(subjects.length>1)return {edition:ed,subject:null,family:'여러 과목',span:'',options:subjects};
  return pool[0].r;
}
export const subjectEdition=s=>/[ⅠⅡ]$/.test(String(s||''))||String(s||'')==='통합과학'?'2015':s?'2022':null;

// 선생님 말에 분명히 있는 조건(없으면 null). 낱말 하나만으로 짐작하지 않는다.
export function readConditions(text,{metaSubject=null}={}){
  const t=String(text||'').normalize('NFC');
  const subject=readSubject(t);
  if(!subject.subject&&!subject.family&&metaSubject){subject.subject=metaSubject;subject.edition=subjectEdition(metaSubject);subject.fromMeta=true;}
  const pick=(list)=>{for(const [re,v] of list)if(re.test(t))return v;return null;};
  const difficulty=pick([
    [/난이?도\s*(?:는|은|를|:)?\s*(?:상|높|어렵|심화)|(?:^|[^가-힣])(?:고난이?도|킬러|어려운|어렵게|심화|변별력)/,'심화'],
    [/난이?도\s*(?:는|은|를|:)?\s*(?:중|보통|중간)|(?:보통|중간)\s*난이?도/,'보통'],
    [/난이?도\s*(?:는|은|를|:)?\s*(?:하|낮|쉽|기본)|(?:^|[^가-힣])(?:쉬운|쉽게|기본\s*(?:문항|수준|난이?도))/,'기본']]);
  const pointsM=t.match(/(?:^|[^0-9])([234])\s*점(?!\s*(?:짜리\s*)?(?:만점|총점))/);
  const form=pick([[/합답형|〈\s*보기\s*〉|<\s*보기\s*>|보기\s*(?:조합|고르기)/,'〈보기〉 조합형'],[/5\s*지\s*선다|오지\s*선다|객관식|선다형/,'5지선다형'],[/단답형/,'단답형'],[/서술형|논술형/,'서술형']]);
  const material=pick([[/실생활|일상\s*(?:생활|소재|사례)/,'실생활 사례'],[/실험|관찰|탐구\s*활동/,'실험과 관찰'],[/(?:자료|그래프|표)\s*(?:를\s*)?해석/,'자료 해석']]);
  const misconception=pick([[/오개념\s*(?:없이|빼고|유도\s*없이|없는)/,'오개념 유도 없이 출제']]);
  // 연도: 「2023학년도 이후」 「최근 3년」 「2025학년도 수능」
  let since=null,until=null;const y=t.match(/(?:20)?(\d{2})\s*학년도\s*(이후|부터|이전|까지)?/);
  if(y){const n=2000+Number(y[1]);if(/이후|부터/.test(y[2]||''))since=n;else if(/이전|까지/.test(y[2]||''))until=n;else since=until=n;}
  const recent=t.match(/최근\s*(\d{1,2})\s*(?:년|개년|학년도)/);if(recent)since=KICE_LATEST-Number(recent[1])+1;
  // 「단원 상관없이」 「단원 없이」 「모든 단원」: 단원을 이미 정해 준 것이므로 다시 묻지 않는다(「단원」 앞 말을 단원 이름으로 읽지도 않는다).
  const noUnit=/단원\s*(?:은|는|을|를|이|도)?\s*(?:구분|제한|관계|상관|구애)?\s*(?:없이|없음|없어|없는|무관)|단원\s*(?:에\s*)?(?:관계|상관)\s*없|(?:모든|전체|전)\s*단원|어느\s*단원(?:이든|이나|에서나)/.test(t);
  const unitM=noUnit?null:t.match(/([가-힣A-Za-z0-9 ·]{2,24}?)\s*단원/);
  return {subject:subject.subject,noUnit,edition:subject.edition,family:subject.family,subjectOptions:subject.options||null,subjectNote:subject.conflict||null,subjectFromMeta:!!subject.fromMeta,
    difficulty,points:pointsM?pointsM[1]+'점':null,form,material,misconception,since,until,unitHint:unitM?unitM[1].trim():null,
    query:topicQuery(t,subject.span)};
}
// 검색 낱말: 조건·요청 말을 뺀 주제
export function topicQuery(text,span=''){
  let t=String(text||'');if(span)t=t.replace(span,' ');
  return t.replace(/수준의?|(?:나한테|저한테|내게|저에게)|다양한\s*(?:걸|것을)|물어(?:봐|서|보면서)|한\s*번|설계해\s*보자고|하려고\s*해/g,' ')
    .replace(/(?:20)?(?:15|22)\s*개정/g,' ').replace(/(?:20)?\d{2}\s*학년도\s*(?:이후|부터|이전|까지)?|최근\s*\d+\s*(?:년|개년|학년도)/g,' ')
    .replace(/난이?도\s*(?:는|은|를|:)?\s*(?:상|중|하|높게|낮게|보통|중간|쉽게|어렵게|심화|기본)?|고난이?도|킬러|변별력|어려운|어렵게|쉬운|쉽게|보통|심화/g,' ')
    .replace(/합답형|〈\s*보기\s*〉|<\s*보기\s*>|보기\s*(?:조합|고르기)|5\s*지\s*선다형?|오지\s*선다형?|객관식|선다형|단답형|서술형|논술형/g,' ')
    .replace(/[0-9]+\s*(?:문항|문제|개)|기출(?:을|를)?|참고(?:해서|하여|해|로)?|평가원|수능|모평/g,' ')
    .replace(/(?<![가-힣])(?:반\s*자동|수동|자동)(?:\s*(?:출제|모드))?(?![가-힣])/g,' ')// 출제 방식 말(수동·반자동)은 주제가 아니다
    .replace(/문항|출제|만들어|주세요|줘|한\s*개|하나|문제|해\s*줘|[0-9]+\s*점|짜리|으로|로\s|에\s*대한|관련|단원/g,' ').replace(/(?:^|\s)(?:을|를|이|가|에|고|의)(?=\s|$)|[.?!]/g,' ').replace(/\s+/g,' ').trim();
}

// ── 단원 목록(자료에서 바로) ──
export function units2015(items,course){return [...new Set((items||[]).filter(x=>x.course===course).map(x=>x.unit).filter(Boolean))];}
export function units2022(data,subject){
  const s=(data?.subjects||[]).findIndex(x=>squash(x.n)===squash(subject));if(s<0)return [];
  return [...new Set((data.items||[]).filter(x=>x.s===s&&x.a!=null).map(x=>data.areas[x.a]).filter(Boolean))];
}
export function matchUnit(units,hint){if(!hint)return null;const h=squash(hint);return units.find(u=>squash(u)===h)||units.find(u=>squash(u).includes(h)||h.includes(squash(u)))||null;}

// ── 단계 ──
// 상태: cond(말에서 읽은 것) · answers(고른 것) · unlocked(말한 조건도 다시 고르기로 연 칸)
export const FIXED_STEPS=[
  ['material','소재','어떤 소재를 사용할까요?',['실생활 사례','실험과 관찰','자료 해석','선택한 기출의 소재 유지']],
  ['form','형식','어떤 형식으로 출제할까요?',['5지선다형','〈보기〉 조합형','단답형','서술형']],
  ['misconception','오개념','어떤 오개념을 점검할까요?',['조건을 바꾸어 적용하는 오류','원인과 결과의 혼동','그래프 축과 단위 해석 오류','오개념 유도 없이 출제']],
  ['difficulty','난이도','난이도는 어떻게 할까요?',['기본','보통','심화','기존 조건 유지']],
  ['points','배점','배점은 어떻게 할까요?',['2점','3점','4점','기존 조건 유지']]];
export const STEP_NAME={subject:'과목',unit:'단원',standard:'성취기준',kice:'기출 문항',confirm:'설계 확인',...Object.fromEntries(FIXED_STEPS.map(([k,n])=>[k,n]))};
export function newManualState(cond){return {cond,answers:{},unlocked:new Set(),labels:{},old:{}};}
// 정해진 값: 고른 것 > 말한 것
export function valueOf(state,key){
  const a=state.answers[key];if(a!=null)return a;
  if(state.unlocked.has(key))return null;
  if(key==='subject')return state.cond.subject||null;
  if(key==='unit')return state.cond.unit||(state.cond.noUnit?'상관없음':null);// 「상관없음」은 단원 고르기의 기존 선택지 값
  return state.cond[key]??null;
}
// 고른 성취기준에서 과목을 알게 된 경우(과목을 묻지 않고 성취기준부터 고름)
export const subjectOf=state=>valueOf(state,'subject')||state.answers.standardRow?.course||state.answers.standardRow?.subject||null;
export function hasKice(subject){return /^(물리학|화학|생명과학|지구과학)[ⅠⅡ]$/.test(String(subject||''))||/^(물리학|화학|생명과학|지구과학)$/.test(String(subject||''));}
export function stepList(state,{std=true,past=true}={}){
  // 한 번 고른 칸은 목록에서 빠지지 않는다(빠지면 다음 칸 번호가 밀린다).
  const out=[],c=state.cond,a=state.answers,open=k=>a[k]!=null||state.unlocked.has(k);
  // 과목: 말하지 않았고 성취기준으로도 정할 수 없으면 묻는다(Ⅰ·Ⅱ만 빠졌으면 그 둘 중에서)
  if(open('subject')||!c.subject&&(c.subjectOptions||!std))out.push('subject');
  // 단원: 과목을 성취기준보다 먼저 알 때만, 그 과목 자료의 단원으로
  if(open('unit')||valueOf(state,'unit')==null&&valueOf(state,'subject')&&state.units?.length)out.push('unit');
  if(std)out.push('standard');
  // 기출: 평가원 기출 자료가 있는 과목만(과목을 아직 모르면 성취기준을 고른 뒤 정한다)
  const sub=subjectOf(state);if(past&&(open('kice')||!sub||hasKice(sub)))out.push('kice');
  for(const [k] of FIXED_STEPS)if(open(k)||c[k]==null)out.push(k);
  out.push('confirm');
  return out;
}
// 앞 칸을 바꾸면 그 칸에 걸린 뒤 칸을 비운다(과목 → 단원 → 성취기준 → 기출).
const DEPENDS={subject:['unit','standard','kice'],unit:['standard','kice'],standard:['kice']};
// 정해진 과목(물리학Ⅱ)에 다른 계열·다른 수준(화학, 물리학Ⅰ)의 성취기준을 고르지 못하게 한다. 과목·수준 정보가 없는 쪽은 막지 않는다(2022 「물리학」 등).
export function standardFitsSubject(row,subject){
  const course=row?.course||row?.subject;if(!subject||!course)return true;
  const f1=familyOf(subject),f2=familyOf(course);if(f1&&f2&&f1!==f2)return false;
  const l1=levelOf(subject),l2=levelOf(course);return !l1||!l2||l1===l2;
}
export function setAnswer(state,key,value,extra={}){
  if(key==='standard'&&extra.row&&!standardFitsSubject(extra.row,valueOf(state,'subject')))return false;// 과목 유지: 저장하지 않고 그 칸에 머문다
  const before=key in state.old?state.old[key]:key==='subject'?subjectOf(state):valueOf(state,key);delete state.old[key];
  const changed=JSON.stringify(before??null)!==JSON.stringify(value);
  state.answers[key]=value;state.unlocked.delete(key);
  if(key==='standard')state.answers.standardRow=extra.row||null;
  if(key==='kice')state.answers.kiceRow=extra.row||null;
  if(changed)for(const d of DEPENDS[key]||[]){delete state.answers[d];if(d==='standard')delete state.answers.standardRow;if(d==='kice')delete state.answers.kiceRow;state.cache?.delete?.(d);}
  if(changed&&key==='subject')delete state.units;
  return changed;
}
export function reopen(state,key){state.old[key]=key==='subject'?subjectOf(state):valueOf(state,key);state.unlocked.add(key);delete state.answers[key];}
// 다음에 보일 칸: 아직 값이 없는 첫 칸(차례대로 고를 때는 바로 다음 칸, 확인 화면에서 고친 뒤에는 비워진 칸이나 확인 화면)
export function nextPage(state,opts){const list=stepList(state,opts);const i=list.findIndex(k=>k==='confirm'||(k==='subject'?subjectOf(state):valueOf(state,k))==null);return i<0?list.length-1:i;}

// 설계 확인 줄: [이름, 값, 말한 조건인지]
export function summaryRows(state,opts){
  const list=stepList(state,opts).filter(k=>k!=='confirm');
  const keys=[...new Set([...(subjectOf(state)||list.includes('subject')?['subject']:[]),...(valueOf(state,'unit')?['unit']:[]),...list,...FIXED_STEPS.map(([k])=>k)])];
  return keys.map(k=>{const v=k==='subject'?subjectOf(state):valueOf(state,k);const said=state.answers[k]==null&&v!=null&&state.cond[k]!=null&&!state.unlocked.has(k);
    return {key:k,name:STEP_NAME[k],value:v==null?'정하지 않음':String(state.labels[k]||v),said};});
}
export function confirmRows(state,opts){
  return [{label:'이대로 출제',value:'__go'},...summaryRows(state,opts).map(r=>({label:`${r.name} 다시 고르기 · 지금: ${r.value}${r.said?' (말씀하신 조건)':''}`,value:'__edit:'+r.key}))];
}

// ── 기출 후보: 과목·성취기준·연도를 엄격히 거른다(다른 과목·다른 성취기준·범위 밖 연도 추천 막기) ──
const refSubject=ref=>String(ref||'').slice(0,2);
export function strictKice(list,{codes=[],standards=[],since=null,until=null}={}){
  const allow=new Set(codes),stds=new Set(standards.map(squash)),seen=new Set();
  return (list||[]).filter(x=>{
    if(!x?.ref||seen.has(x.ref))return false;
    const y=Number(String(x.ref).split('_')[1]);
    if(allow.size&&!allow.has(refSubject(x.ref)))return false;
    if(stds.size&&!stds.has(squash(x.standard)))return false;
    if(since&&y<since)return false;if(until&&y>until)return false;
    seen.add(x.ref);return true;});
}
// 고른 성취기준 → 기출 검색에 쓸 2015 코드(2022 성취기준이면 대응표의 2015 코드)
export function kiceStandardCodes(row,map){
  if(!row?.code)return [];
  if(/^\[?12(물리|화학|생과|지과)[ⅠⅡ]/.test(row.code))return [row.code];
  return (map?.from2015||[]).map(x=>x.code).filter(c=>/^\[?12(물리|화학|생과|지과)[ⅠⅡ]/.test(c));
}
// findKice를 넘겨받아 후보를 모은다. 성취기준이 있으면 그 코드로만, 없으면 같은 과목에서 낱말로.
export async function kiceCandidates({findKice,subjectCodes,subject,standardCodes=[],query='',since=null,until=null,max=30}){
  // 과목이 비면 subjectCodes가 전 과목을 돌려준다 → 과목을 모르면 성취기준 코드로만 찾는다.
  const codes=subject?subjectCodes(subject):[];const out=[];
  const pull=async args=>{for(let offset=0;offset<max;offset+=10){const r=await findKice({...args,limit:10,offset,...(since?{since}:{})});out.push(...(r.results||[]));if(!r.hasMore)break;}};
  if(standardCodes.length){
    for(const code of standardCodes){const before=out.length;if(query)await pull({subject:subject||'',code,query});if(out.length===before)await pull({subject:subject||'',code});}
    return strictKice(out,{codes:codes.length?codes:[...new Set(standardCodes.map(codeSubject).filter(Boolean))],standards:standardCodes,since,until}).slice(0,max);
  }
  if(!codes.length)return [];
  await pull({subject,query});
  return strictKice(out,{codes,since,until}).slice(0,max);
}
export const codeSubject=code=>{const m=/12(물리|화학|생과|지과)(Ⅰ|Ⅱ)/.exec(String(code||''));return m?{물리:'p',화학:'c',생과:'b',지과:'e'}[m[1]]+(m[2]==='Ⅰ'?'1':'2'):null;};

// ── 결과: 대화에 붙일 글 + 근거 연결에 쓸 선택 기록 ──
export function detailsText(state,opts){
  const rows=summaryRows(state,opts).filter(r=>r.value!=='정하지 않음');
  const lines=rows.map(r=>`${r.name} · ${r.value}${r.said?' (선생님이 말한 조건)':''}`);
  const s=state.answers.standardRow;
  if(state.cond.subjectNote)lines.push('참고 · '+state.cond.subjectNote);
  if(s?.ref)lines.push(`근거 연결 · 문항 카드(put_question)의 standardRef는 ${s.ref}로 둔다. 선택한 성취기준·기출만 근거로 인용하고 다른 과목·다른 성취기준 기출은 쓰지 않는다.`);
  return '\n\n[선생님이 선택한 조건]\n'+lines.join('\n');
}
export function pickRecord(state){
  const s=state.answers.standardRow,k=state.answers.kiceRow;
  return {at:new Date().toISOString(),subject:subjectOf(state),edition:s?.edition||subjectEdition(subjectOf(state)),unit:valueOf(state,'unit'),
    standard:s?.code&&s?.text?{ref:s.ref,code:s.code,edition:s.edition,course:s.course||s.subject||null,unit:s.unit||s.area||null,text:s.text,label:s.label||null,
      ...(s.commentary?{commentary:s.commentary}:{}),...(s.limits?{limits:s.limits}:{})}:null,
    kice:k?.ref?[{ref:k.ref,title:k.title||null,standard:k.standard||null}]:[],
    conditions:Object.fromEntries(FIXED_STEPS.map(([key])=>[key,valueOf(state,key)]).filter(([,v])=>v!=null))};
}

// AI의 기출 찾기 인자를 정해진 과목으로 좁힌다: 과목이 비었거나 같은 계열에서 Ⅰ·Ⅱ만 빠졌을 때만. 성취기준 코드로 찾거나 다른 과목을 분명히 주면 그대로.
export function narrowKiceSubject(args,fixed){
  const a={...(args||{})};
  if(!fixed||!/^(물리학|화학|생명과학|지구과학)[ⅠⅡ]$/.test(fixed)||a.code)return {args:a,narrowed:false};
  const s=squash(a.subject);
  if(!s||(familyOf(s)===familyOf(fixed)&&!levelOf(s))){a.subject=fixed;return {args:a,narrowed:true};}
  return {args:a,narrowed:false};
}
// ── 근거 연결 ──
const familyOf=s=>{const t=squash(s);return /물리/.test(t)?'p':/화학/.test(t)?'c':/생명|생과/.test(t)?'b':/지구|지과/.test(t)?'e':/통합/.test(t)?'i':'';};
const levelOf=s=>/Ⅱ|II$|2$/.test(squash(s))?'2':/Ⅰ|I$|1$/.test(squash(s))?'1':'';
// 카드 과목과 선택한 과목이 어긋나면 선택 기록을 쓰지 않는다(물리학Ⅱ로 고르고 화학 카드를 만든 경우).
export function pickMatches(pick,subject){
  if(!pick)return false;if(!subject||!pick.subject)return true;
  if(familyOf(subject)!==familyOf(pick.subject))return false;
  const a=levelOf(subject),b=levelOf(pick.subject);return !a||!b||a===b;
}
// 차례 장부에 선생님이 고른 성취기준을 실제 원문 그대로 미리 넣는다(put_question·set_plan의 standardRef 확인용).
export function primeTurn(turn,pick){
  if(!turn||!pick)return turn;
  turn.teacherPick=pick;
  const s=pick.standard;
  if(s?.ref&&s.code&&s.text)rememberStandards(turn,s.edition||'',[{...s,label:s.label||[s.edition,s.course,s.code].filter(Boolean).join(' ')}]);
  return turn;
}
// 선생님이 고른 참고 기출을 문항 근거로 연결한다. 실제 분석 카드가 있을 때만(지어낸 ref·다른 과목 카드는 버림).
export async function linkTeacherKice(q,pick,{cardById,subject=null}={}){
  const out=[];if(!q?.authoring||!pick?.kice?.length||!pickMatches(pick,subject))return out;
  for(const k of pick.kice){
    let card=null;try{card=await cardById?.(k.ref);}catch{}
    if(!card||card.id!==k.ref)continue;
    if(pick.subject&&familyOf(pick.subject)&&familyOf(pick.subject)!==refSubject(card.id)[0]&&familyOf(pick.subject)!=='i')continue;
    if(levelOf(pick.subject)&&levelOf(pick.subject)!==refSubject(card.id)[1])continue;
    if(q.authoring.evidence.some(e=>e.source?.ref===card.id&&e.target==='meta'))continue;
    const quote=[card.ask&&'발문: '+card.ask,card.keyIdea&&'핵심: '+card.keyIdea,card.std&&'성취기준: '+card.std].filter(Boolean).join('\n').slice(0,1200);
    const e={id:crypto.randomUUID(),target:'meta',by:'teacher',judgement:'conditional',claim:'선생님이 고른 참고 기출 — 출제 아이디어와 수준의 참고',
      condition:'참고 문항이며 새 문항 선지의 참·거짓을 증명하지 않음',reviewVersion:null,at:new Date().toISOString(),
      source:{kind:'past',ref:card.id,title:card.title||card.id,quote,page:null}};
    q.authoring.evidence.push(e);out.push(e);
  }
  return out;
}
