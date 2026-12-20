import {planFigures,combo} from './model/exam-policy.js';
import {tableIssue,briefRules,physicsBrief,briefIssues,normalizeCardSpec} from './model/physics-brief.js';
import {directionShortcut,physicsCourseMismatch,physicsSubject,selectPhysics} from './model/physics.js';
import {cardById} from './evidence.js';
import {resolveTarget} from '../exampool/authoring/contract.js';
import {rememberStandards,linkStandard,evidenceSourceKind} from './model/quality.js';
import {draftStandards,planStandardRefs} from './model/draft.js';
import {codeSubject,standardFitsSubject,pickMatches,linkTeacherKice,narrowKiceSubject} from './model/manual-steps.js';
import {normalizeCombo,comboParts,stripChoiceLabel} from '../exampool/sheet/choice-text.js';
import {ensureAuthoring} from '../exampool/authoring/session.js';
// 1.8.0 출제 하네스 새 엔진 — AI가 부르는 5E 도구(11-27 계획-엔진전환 3절).
// 도구는 화면(app.js)이 넘겨 준 api로만 일한다. 규칙 판정은 guard.js(순수 함수)가 하고, 여기서는 그 판정대로 실행한다.
// 고침의 길은 하나다: 변경 → (계약 미리 적용으로 검사) → 제안 만들기 → 권한·안전망을 지나면 그 제안을 바로 받음. 아니면 제안으로 남김.
import {teacherIntent,checkDirect,checkAccept,normalizeChange,staleReason,PERMISSION_LABEL,isPlaceholder,teacherPlanText,wantsPlanApply,saidByTeacher,pickFigureSlot,deferred,scopedFigureReplacement} from './guard.js';

const obj=(properties,required=[])=>({type:'object',properties,required});
const S={str:d=>({type:'string',description:d}),int:d=>({type:'integer',description:d})};
const clip=(v,n)=>{const s=String(v??'');return s.length>n?s.slice(0,n)+'…':s;};

// 한 차례 동안의 장부(바로 고친 칸 수, 이번에 만든 제안, 되돌리기용 사본, 선생님께 물을 것).
// 만드는 도구 장부(11-27 저녁): info 정한 시험지 정보 · planFirst 설계표가 이번에 처음 생김 · planNew 이번에 저장한 설계표 안 · bumped 올린 판 · started 뒤에서 시작한 일 · ruleCards 규칙 저장 물음 카드.
export function newTurnState(text){return {text:String(text||''),intent:teacherIntent(text),applied:0,created:new Set(),undo:null,changes:[],asks:[],proposed:[],
  info:[],planFirst:false,planNew:new Set(),bumped:null,started:[],ruleCards:[],carry:[]};}

// 선생님 말 안에 문항(〈보기〉·선지)이 붙어 있는가(app.js의 상태 안내와 같은 판정).
// 12-03 사용자: 「길이가 너무 길고 그림도 없어 평가가 안 된다」 → 평가원 2018~2027 과탐 문항(과목마다 약 900개)의 글 길이로 막는다.
// 글 길이 = 지문·조건·〈보기〉·발문 글자 수(공백·수식 기호 뺌, 표·그림·선지 뺌). [중앙, 90%, 97%, 그림·표 없는 문항 비율]
export const SUNEUNG_LEN={p1:[189,268,305,.04],p2:[181,264,307,.02],c1:[161,273,344,.22],c2:[187,299,353,.12],b1:[204,385,482,.12],b2:[179,365,453,.17],e1:[160,240,303,.01],e2:[147,214,272,.01]};
export const subjectCode=s=>{const t=String(s||'').replace(/\s/g,''),m=t.match(/(물리|화학|생명|지구)/);if(!m)return null;
  return {물리:'p',화학:'c',생명:'b',지구:'e'}[m[1]]+(/(Ⅱ|II|2)$/.test(t.replace(/(과학|학)$/,''))||/Ⅱ|II/.test(t)?'2':'1');};
export const textLength=q=>{const parts=[q?.ask||''];for(const b of q?.blocks||[]){if(b.kind==='bogi')parts.push(...(b.lines||[]).map(l=>l.text||''));else if(b.kind!=='table'&&b.kind!=='figure')parts.push(b.text||'');}
  return parts.join('').replace(/\$([^$]*)\$/g,(_,m)=>m.replace(/\\[a-zA-Z]+|[{}_^]/g,'')).replace(/\s+/g,'').length;};
// 길이·그림 검사: 넘치면 error(카드를 넣지 않음). base는 변형의 원문 글 길이(원문보다 15% 넘게 길어지지 않게).
// 해설에 섞이면 안 되는 작업 메모(12-03 반복 연습 1바퀴)
export const EXPLANATION_MEMO=/(원문|원본 ?(문항|기출)|변형(본|에서|은|하여|했|한)|기출 분석|단계를? (추가|늘)|\d단계\s*→|난도(를)? 유지|기존의 .{0,30}단계)/;
// 해설 끝 「정답은 ③」이 정답 칸과 다른가(12-03 R1-4: 정답 칸 ④, 해설 「정답은 ③이다」)
export const explanationAnswers=q=>[...String(q.explanation||'').matchAll(/정답(?:은|이|\s*[:：])?\s*[(（]?\s*([①②③④⑤]|[1-5]\s*번)/g)];
export const explanationAnswerIssue=q=>{if(!Number.isInteger(q?.answer))return '';const ms=explanationAnswers(q);if(!ms.length)return '';
  const v=ms.at(-1)[1],k='①②③④⑤'.includes(v[0])?'①②③④⑤'.indexOf(v[0]):Number(v[0])-1;return k===q.answer?'':`해설에는 「정답은 ${'①②③④⑤'[k]}」인데 정답 칸은 ${'①②③④⑤'[q.answer]}이에요.`;};
// 12-03 선생님: 「변형할 때는 변형의 정도를 정해야 한다(아이디어만 살릴지 그림을 바꿀지). 그림이 안 바뀌면 말짱 도루묵」.
export const VARIATION={idea:'아이디어만 살리기',figure:'그림·자료 바꾸기',numbers:'수치·조건만 바꾸기',part:'일부만 바꾸기'};
export const variationOf=t=>{t=String(t||'');
  if(/아이디어만|발상만|개념만|아이디어(를|만)? 살려|완전히 새|소재(를|까지)? (바꿔|새로)/.test(t))return 'idea';
  if(/[ㄱㄴㄷ](만|\s*하나만)|보기\s*(하나|한 개)(만)?|선지만|발문만|일부만/.test(t))return 'part';
  if(/그림(·|과|이랑|와)?\s*자료\s*바꾸기|그림(을|도|까지)?\s*(바꿔|바꾸|변형|새로)|자료\s*(형식|배치)(을|를)?\s*(바꿔|바꾸|다르게)|자료 형식/.test(t))return 'figure';
  if(/수치[·와]?\s*조건만|숫자(와|랑)?\s*(상황)?만|숫자만|수치만|값만|조건만/.test(t))return 'numbers';
  return null;};
// 글이 가리키는 자료가 실제로 있는가(12-03 3바퀴 R3-8: 「표는 … 혼합한 결과이다」인데 표 칸이 없어 풀 수 없음)
export const missingMaterial=q=>{const t=[q?.ask||'',...(q?.blocks||[]).filter(b=>b.kind==='text').map(b=>b.text||'')].join(' '),has=k=>(q?.blocks||[]).some(b=>b.kind===k)||(k==='figure'&&(q?.figureSpecs||[]).length>0);
  const out=[];if(/(^|[\s(])표(는|와 같|의|에서|에 |를)/.test(t)&&!has('table'))out.push('글에 「표」가 나오는데 표 칸이 없어요');
  if(/(?:그림|그래프)(은|는|과 같이|와 같이|\s*\([가-하]\)|에서|의 |처럼)/.test(t)&&!has('figure'))out.push('글에 「그림」이 나오는데 그림 칸이 없어요');return out;};
// 문항 하나와 설계표 초안 모두 같은 기준으로 검사한다. 검증 가능한 형식 오류만 차단한다.
export function draftProblems(q){
  const problems=[];
  if(!q.ask?.trim())problems.push('발문이 비어 있음');
  if(!q.explanation?.trim())problems.push('해설이 비어 있음');
  if(EXPLANATION_MEMO.test(q.explanation||''))problems.push('해설에 작업 메모가 섞임');
  const mismatch=explanationAnswerIssue(q);
  if(mismatch)problems.push(mismatch);
  if(q.type==='서술형'&&!q.modelAnswer?.trim())problems.push('모범 답안이 비어 있음');
  if(q.type!=='서술형'){
    if(!Number.isInteger(q.answer)||q.answer<0||q.answer>4)problems.push('정답 번호가 없거나 범위를 벗어남');
    if(q.style!=='대응표'){
      const choices=(q.choices||[]).map(c=>stripChoiceLabel(c.text||'').trim());
      if(choices.length!==5||choices.some((t,i)=>!t&&!q.choices[i].figure?.data))problems.push('선지가 비어 있음');
      const combo=q.type==='합답형';
      const keys=choices.filter(Boolean).map(t=>combo?normalizeCombo(t):t.replace(/\s+/g,' '));
      if(new Set(keys).size!==keys.length)problems.push('같은 선지가 두 번 이상 있음');
      if(combo){
        const lines=q.blocks.find(b=>b.kind==='bogi')?.lines||[];
        if(!lines.length||lines.some(l=>!l.text?.trim()))problems.push('보기 내용이 비어 있음');
        if(keys.some(t=>!comboParts(t)||t.split(', ').some(c=>!lines.some(l=>l.label===c))))problems.push('선지 조합이 보기 기호와 맞지 않음');
      }
    }
  }
  return [...problems,...missingMaterial(q)];
}
export const lengthCheck=(q,code,base=0,noPicture=false)=>{const L=SUNEUNG_LEN[code];if(!L)return {};const n=textLength(q),cap=Math.round(Math.max(L[1],base*1.15)),
  hasVisual=(q.blocks||[]).some(b=>b.kind==='table'||b.kind==='figure');
  if(n>cap)return {error:`글이 너무 길어요(${n}자, 이 과목 수능 문항은 중앙 ${L[0]}자·90%가 ${L[1]}자 이하${base?`, 원문 ${base}자`:''}). ${cap}자 이하로 줄이세요: 상황·배치·그래프는 요청 조건에 맞게 figure 칸(request)으로 옮기고 단순 수치는 지문에 두며, 같은 말 되풀이·쓰이지 않는 조건을 뺍니다.`,len:n,cap};
  if(!noPicture&&!hasVisual&&L[3]<.1&&base>0)return {error:`그림·표가 없어요. 이 과목 수능 문항은 ${Math.round((1-L[3])*100)}%가 그림이나 표로 상황을 줍니다. 상황·장치·그래프를 figure 칸(request에 그릴 것을 자세히, figureKind)으로 넣고 그만큼 글을 줄이세요.`,len:n,cap};
  return {len:n,cap,median:L[0]};};
export const pastedQuestion=t=>/(<보기>|〈보기〉|[ㄱㄴㄷ]\.\s)/.test(String(t||''))&&/[①②③④⑤]|고른 것은\?|것은\?/.test(String(t||''));

export function createTools(api){
  const {X,CIRCLED}=api;const work=()=>api.work();
  const qs=()=>X.orderedQuestions(work());
  const byNo=no=>qs().find(q=>String(q.number)===String(no));
  const noSuch=no=>({error:`${no}번 문항이 없어요. 문항 번호: ${qs().map(q=>q.number).join(', ')||'없음'}`});
  const lockNames=q=>(q.locks||[]).map(l=>api.cellLabel(q,l.key));
  const where=c=>c.path==='choice'?`선지 ${CIRCLED[c.index]}`:c.path==='bogi'?`보기 ${c.line}`:c.path==='block'?`자료 「${c.id}」`:({ask:'발문',passage:'지문',explanation:'해설',answer:'정답',points:'배점'})[c.path];
  // 되돌리기용 사본: 이번 차례에 처음 바로 고치기 직전의 상태를 한 번만 떠 둔다.
  const snapshot=turn=>{if(turn.undo)return;const w=work();turn.undo={questions:JSON.stringify(w.questions),comments:JSON.stringify(w.comments),proposals:JSON.stringify((w.proposals||[]).map(p=>[p.id,p.state])),pendingEdits:JSON.stringify(w.pendingEdits||[]),pendingApplied:JSON.stringify(w.pendingApplied??null),marks:JSON.stringify(w.ui?.aiMarks||[]),items:JSON.stringify(w.items||[]),plan:JSON.stringify(w.plan||[])};};

  const tools={
    read_exam:{description:'지금 시험지의 정보·설계표·문항 목록·판·코멘트 수·열린 제안을 읽는다. 시험지에 대해 답하거나 일하기 전에 부른다.',inputSchema:obj({}),
      run:()=>{const w=work();return {title:w.meta.title||'(이름 없음)',permission:PERMISSION_LABEL[api.permission()],
        info:Object.fromEntries(X.META_KEYS.filter(k=>w.meta[k]?.value!=null&&w.meta[k].value!=='').map(k=>[k,w.meta[k].value])),missing:X.missingBlocking(w),
        plan:w.plan.map(r=>({no:r.no,unit:r.unit,difficulty:r.difficulty,points:r.points,form:r.form,figure:r.figure,hasQuestion:!!r.qid})),
        questions:qs().map(q=>({no:q.number,type:q.type,points:q.points,answer:q.answer!=null?CIRCLED[q.answer]:null,lockedCells:lockNames(q)})),
        version:w.head||'v0.0',editsNotInVersion:api.pendingCount(),comments:X.commentCounts(w),
        openProposals:api.openProposals().map(p=>({proposalId:p.id,no:w.questions.find(q=>q.id===p.qid)?.number,summary:clip(p.summary,120),touchesLockedCell:!!p.touchesLock}))};}},
    read_question:{description:'문항 하나의 전문을 읽는다(발문·자료·보기·선지·정답·배점·해설·잠긴 칸). 문항을 고치거나 문항에 대해 말하기 전에 꼭 부른다.',inputSchema:obj({no:S.int('문항 번호')},['no']),
      run:({no})=>{const q=byNo(no);if(!q)return noSuch(no);return {no:q.number,type:q.type,points:q.points,ask:q.ask||'',body:api.plainBlocks(q),choices:(q.choices||[]).map((c,i)=>({number:i+1,mark:CIRCLED[i],text:c.text||(c.figure?.data?'[그림 선지]':'')})),
        answer:q.answer!=null?q.answer+1:null,explanation:clip(q.explanation,1500),lockedCells:lockNames(q),lockedNote:(q.locks||[]).length?'잠긴 칸은 선생님이 직접 고친 칸이라 바로 고칠 수 없고 제안만 돼요.':undefined};}},
    read_comments:{description:'코멘트 대장을 읽는다(선생님이 문항에 단 코멘트와 상태: new 새로 달림 · talk 의논 중 · decided 결정됨 · applied 반영됨 · dropped 안 함).',inputSchema:obj({status:S.str('이 상태만(생략하면 new·talk·decided)')}),
      run:({status})=>{const w=work();const want=status?[status]:['new','talk','decided'];return {comments:w.comments.filter(c=>want.includes(c.status)).slice(-40).map(c=>({id:c.id,no:w.questions.find(q=>q.id===c.qid)?.number??null,cell:c.target||null,status:c.status,text:clip(c.text,600),decision:c.decision||null,proposalIds:(c.proposals||[]).filter(pid=>w.proposals?.some(p=>p.id===pid&&['current','agreed'].includes(p.state)))}))};}},
    find_standard:{description:'교육과정 성취기준 원문과 해설·범위 제한(「다루지 않는다」 등)을 찾는다(앱에 실린 고시 원문). edition: 2022(기본, 중·고 모든 과목) · 2015(과학과 — 물리학Ⅰ·화학Ⅱ처럼 Ⅰ·Ⅱ 과목, 지금 고2·고3과 평가원 기출의 교육과정). 「통합과학」·「과학탐구실험」만 쓰면 지금 고1의 2022(통합과학1·2)로 찾는다 — 옛 통합과학(2015)은 edition 2015를 준다. 성취기준·교육과정을 말하거나 근거로 댈 때는 꼭 이 도구의 결과만 인용한다. code를 알면 code로, 모르면 query(낱말)로. 과학과 2015 성취기준이면 평가원이 최근 10년 동안 몇 번·어떻게 냈는지(kice)와 2022 개정의 어디로 옮겨 갔는지(in2022)가, 2022 성취기준이면 2015의 어디에서 왔는지(from2015, 옛 기출을 근거로 쓸 때)와 통합과학이면 2028 수능 예시문항(suneung2028Samples — [예시:ref]로 인용)이 함께 온다. 대응은 AI가 원문으로 만든 참고용이라 「대응(참고)」라고 말한다. kice.combosUntried는 그 성취기준에서 아직 안 나왔지만 같은 과목에서 자주 쓴 (자료 형식+사고 유형) 조합 — 새 문항 아이디어·기출과 겹치지 않게 할 때 「평가원에서 이 성취기준엔 아직 없던 조합」으로 제안한다(추정이라 참고용).',
      inputSchema:obj({query:S.str('찾을 낱말들(예: 충격량 운동량)'),code:S.str('성취기준 코드(예: 10통과1-03-04, 12물리Ⅰ01-03)'),subject:S.str('과목 이름(예: 통합과학1, 물리학, 물리학Ⅰ)'),edition:{type:'string',enum:['2022','2015'],description:'교육과정(기본 2022, 코드나 과목 이름이 2015 꼴이면 2015)'},school:{type:'string',enum:['middle','high'],description:'middle 중학교 · high 고등학교'},limit:S.int('몇 개까지(기본 5)')}),
      run:async({query,code,subject,edition,school,limit},{turn}={})=>{const lim=Math.max(1,Math.min(8,Number(limit)||5));
        const fixed=api.work?.()?.meta?.subject?.value||turn?.teacherPick?.subject;
        if(/[ⅠⅡ]$/.test(fixed||'')){
          if(subject&&!standardFitsSubject({course:subject},fixed))return {results:[],note:fixed+' 범위에서만 검색하세요.'};
          subject=fixed;
        }
        if(edition==='2022'&&(/^물리학(?:Ⅰ|Ⅱ|II?|[12])$/.test(String(subject||'').replace(/\s/g,''))||/12물리[ⅠⅡ]/.test(code||'')))
          return {results:[],note:'물리학Ⅰ·Ⅱ는 2015 개정 과목입니다. 2022 개정 물리학은 subject를 물리학으로 지정하고 코드 없이 개념으로 다시 찾으세요.'};
        const is2015=edition==='2015'||/[ⅠⅡ]|(^|[^\d])[12]$/.test(String(subject||'').trim())&&!/통합과학|과학탐구실험/.test(String(subject||''))||/^\[?(1[02](물리|화학|생과|지과)[ⅠⅡ]|10통과\d{2}-|10과탐\d{2}-|12(과사|생활|융과))/.test(String(code||''));
        if(is2015){const r=(await api.find2015({query,code,subject,limit:lim})).filter(row=>!/[ⅠⅡ]$/.test(fixed||'')||!row.course||row.course===fixed);
          const withStats=await Promise.all(r.map(async x=>({...x,kice:/^\[12(물리|화학|생과|지과)/.test(x.code)?await api.standardStats(x.code):undefined,in2022:await api.mapEditions(x.code)||undefined})));
          for(const row of withStats)row.ref='kr-2015:'+row.code;
          rememberStandards(turn,'2015 개정',withStats);
          return {edition:'2015 개정',source:'교육부 고시 제2015-74호 [별책 9] 과학과 교육과정(원문 그대로)',results:withStats,...(r.length?{}:{note:'2015 개정에서 찾지 못했어요. 낱말을 바꾸거나 edition 2022로 찾아 보세요.'})};}
        const r=await api.findStandards({query,code,subject,school,limit:lim});
        const rows=await Promise.all(r.map(async x=>{const [n,m,sm]=await Promise.all([api.notes2022(x.code),api.mapEditions(x.code),/^\[10통과/.test(x.code)?api.samples2028(x.code):null]);return {code:x.code,label:api.standardLabel(x),area:x.area||null,text:x.text,ref:x.ref,...(n?.commentary?{commentary:n.commentary}:{}),...(n?.limits?{limits:n.limits}:{}),...(m?.from2015?{from2015:m.from2015}:{}),...(sm?{suneung2028Samples:sm}:{})};}));
        rememberStandards(turn,'2022 개정',rows);
        return {edition:'2022 개정',source:'앱에 실린 고시 원문(과학과 해설·범위 제한 포함)',results:rows,...(r.length?{}:{note:'찾지 못했어요. 낱말을 바꿔 보거나, 물리학Ⅰ처럼 2015 개정 과목이면 edition 2015로 다시 찾으세요.'})};}},
    find_kice:{description:'평가원 기출(2018~2027학년도 모평·수능, 과학탐구 8과목 약 4,400문항)의 분석 카드를 찾는다. 결과의 summary는 찾은 전체의 분포(해마다·시험·번호 자리·배점·자료 종류·출제 틀 묶음(frames, 비슷한 틀을 과목마다 45개로 묶은 것)·거짓 수법·성취기준별 횟수)라 경향 질문은 한 번 부르고 답한다. summary.count는 질문 낱말을 대부분 덮는 문항만 센 수다(낱말 하나만 걸린 문항은 안 셈). 「몇 번·몇 문항」 질문이면 summary.countTopStandard(byStandard 1위 성취기준의 전체 문항 수, code로 다시 부른 것과 같음)로 「그 성취기준으로 ○문항」이라 말하고, count는 「낱말이 거의 다 맞는 문항 ○개」로 덧붙인다. 과목만 주고 낱말·코드를 비우면 그 과목 전체 분포와 한 번도 안 나온 성취기준(neverAsked)이 온다. 카드에는 성취기준·개념·출제 틀·핵심·함정·난이도·〈보기〉 명제마다 참거짓과 거짓을 만든 수법. 「평가원은 이걸 어떻게 냈나」, 출제 아이디어, 비슷한 기출, 〈보기〉 거짓 만드는 법을 말할 때 부른다. 답에서 기출을 말할 때는 결과의 ref로 [기출:ref]를 붙인다(선생님이 눌러 원문을 본다). 결과에 없는 기출을 지어내지 않는다.',
      inputSchema:obj({query:S.str('개념·소재 낱말(예: 충격량 충돌 시간)'),subject:S.str('과목 — 선생님이 말했거나 문항에 적혀 있을 때만 물리학Ⅰ·화학Ⅱ처럼 Ⅰ·Ⅱ까지, 모르면 「화학」처럼 Ⅰ·Ⅱ 없이(둘 다 찾음)'),code:S.str('2015 성취기준 코드로만(예: 12물리Ⅰ01-03)'),technique:S.str('〈보기〉 거짓을 만든 수법으로 거르기(예: 비교 방향 뒤집기, 대상 바꾸기, 수치 바꾸기)'),since:S.int('이 학년도부터(예: 2023)'),limit:S.int('몇 개까지(기본 5, 최대 10)')}),
      run:async(a,{turn}={})=>{
        // 12-14: 선생님이 정한 과목이 물리학Ⅱ처럼 분명하면, 과목을 비우거나 「물리」로만 찾아도 그 과목 안에서만 찾는다(다른 과목 기출 추천 막기).
        const course=api.work?.()?.meta?.subject?.value||turn?.teacherPick?.subject;
        const fixed=narrowKiceSubject(a||{},course);a=fixed.args;
        if(/[ⅠⅡ]$/.test(course||'')){
          if(a.subject&&!standardFitsSubject({course:a.subject},course))return {results:[],note:course+' 과목과 일치하지 않아요.'};
          if(codeSubject(a.code)&&codeSubject(a.code)!==subjectCode(course))return {results:[],note:course+' 성취기준이 아니에요.'};
          a={...a,subject:course};
        }
        const r=await api.findKice(a||{});if(fixed.narrowed)r.subjectFilter=`선생님이 정한 과목 ${a.subject}에서만 찾았어요`;
        if(physicsSubject(a?.subject)&&a.query&&r.results?.length){
          const cards=await Promise.all(r.results.map(c=>cardById(c.ref)));
          return {...r,physicsIdeas:selectPhysics(cards,{twist:a.query},{ideas:true,limit:4}),
            note:'아이디어 상의는 physicsIdeas에서 서로 다른 발상을 비교하세요. [기출:ref]는 분석 카드의 출처이고 창작은 제안으로 구별하세요. 횟수·분포는 summary만 사용하세요.'};
        }
        return {...r,note:r.results?.length?'summary는 찾은 전체의 분포예요 — 경향·몇 번 자리·자료 형식 질문은 summary로 답하고 같은 뜻으로 다시 부르지 마세요. 「몇 번」 질문은 summary.countTopStandard.count를 그 성취기준 코드와 함께 말하세요(필요하면 그 code로 다시 불러 확인). 답에 기출을 말할 때 [기출:ref]를 붙이세요. statements의 truth·technique은 분석 결과예요.':'찾지 못했어요. 낱말을 줄이거나 과목을 넓혀 한 번만 더 찾아 보세요. 없으면 「찾지 못했다」고 말하세요.'};}},
    check_phrase:{description:'발문·조건·〈보기〉·선지 문장이 평가원에서 실제로 쓰는 꼴인지 센다(평가원 2007~2027학년도 약 3만 8천 문장, 기호·수는 자리표로 바꿔 같은 꼴을 셈). 「이 선지 어색해?」 「평가원스럽게 고쳐 줘」처럼 표현을 판단하거나 고칠 때 부른다. 살펴볼 문장이 여러 개면(원문과 수정안, 〈보기〉 세 줄 등) texts에 모두 넣어 한 번만 부른다. 답에서는 「평가원 ○회(학평 ○회)」와 가장 비슷한 평가원 문장을 [기출:ref]와 함께 보여 준다.',
      inputSchema:obj({texts:{type:'array',minItems:1,maxItems:10,items:{type:'string'},description:'살펴볼 문장들(한 번에 모두)'},kind:{type:'string',enum:['발문','조건','보기','선지'],description:'문장 종류(섞였으면 생략)'},subject:S.str('과목(그 계열 평가원 문장에서 비슷한 예를 먼저 찾음) — Ⅰ·Ⅱ는 확실할 때만, 모르면 「화학」처럼 Ⅰ·Ⅱ 없이')},['texts']),
      run:async({texts,text,kind,subject})=>api.checkPhrases(texts||text,kind,subject)},
    find_material:{description:'선생님이 등록한 자료 폴더(교과서·학습지)에서 관련 쪽을 찾는다. 근거가 필요할 때 부른다. 자료 폴더가 없으면 빈 결과가 온다.',inputSchema:obj({query:S.str('찾을 말')},['query']),
      run:async({query},{turn}={})=>{
        const hits=await api.folderHits(String(query||''),4);
        const results=hits.map(h=>({ref:h.ref,kind:h.kind,title:h.title,page:h.page||null,quote:clip(h.quote,700)}));
        if(turn)for(const h of results)(turn.materials??=new Map()).set(h.ref,h);
        return {registered:!!work().sources?.folder,results};}},

    change_question:{description:'문항의 칸을 고친다. 권한이 「바로 고침」이고 선생님이 그 문항을 고치라고 분명히 시킨 경우에만 실제로 바뀌고, 그 밖에는 5E가 「제안」으로 낮춰 시험지 위에 띄운다(선생님이 받기를 누르면 반영). 결과의 applied를 보고 선생님께 사실대로 말한다. 부르기 전에 read_question으로 지금 글을 읽고, 글 칸은 before에 지금 글을 그대로 넣는다.',
      inputSchema:obj({no:S.int('문항 번호'),summary:S.str('무엇을 왜 바꾸는지 한 줄'),changes:{type:'array',minItems:1,maxItems:8,items:obj({
        path:{type:'string',enum:['ask','passage','choice','bogi','block','answer','points','explanation'],description:'ask 발문 · passage 지문 · choice 선지 · bogi 보기 줄 · block 자료 글 · answer 정답 · points 배점 · explanation 해설'},
        number:S.int('choice일 때 선지 번호 1~5'),line:S.str('bogi일 때 줄 이름(ㄱ·ㄴ·ㄷ)'),id:S.str('block일 때 자료 이름'),
        value:S.str('바꿀 글. answer는 정답 번호 1~5, points는 배점 숫자'),before:S.str('글 칸이면 꼭: read_question에서 읽은 지금 글 그대로')},['path','value'])}},['no','summary','changes']),
      run:async({no,summary,changes},{turn})=>{const w=work(),q=byNo(no);if(!q)return noSuch(no);
        let list;try{list=(Array.isArray(changes)?changes:[]).map(normalizeChange);}catch(e){return {error:e.message};}
        if(!list.length)return {error:'changes가 비었어요.'};
        const contract=list.map(({before,...c})=>c);
        const stale=list.map((c,i)=>{const cur=X.currentValue(q,contract[i]);const why=staleReason(c,cur);return why?{where:where(c),why,current:cur}:null;}).filter(Boolean);
        if(stale.length)return {error:`고치기 전 글이 지금과 달라요(${stale.map(s=>s.where+': '+s.why).join(' / ')}). read_question으로 다시 읽고 before를 맞춰 다시 부르세요.`,current:stale};
        const same=contract.filter(c=>String(X.currentValue(q,c)??'').trim()===String(c.value).trim());
        if(same.length===contract.length)return {applied:false,proposed:false,note:'이미 그렇게 쓰여 있어 바꿀 것이 없어요.'};
        // 11-30 시험: ㄷ만 바꾸고 해설은 옛 내용으로 남겼다 → 내용 칸을 바꾸면서 해설을 안 고치면 먼저 돌려보낸다(해설이 비어 있으면 그대로 둠).
        const content=contract.some(c=>['bogi','choice','block','passage','answer'].includes(c.path)),withExp=contract.some(c=>c.path==='explanation');
        if(content&&!withExp&&String(q.explanation||'').trim())return {error:'해설이 옛 내용 그대로 남아요. 바뀐 〈보기〉·선지·정답에 맞춘 해설을 explanation으로 함께 넣어 다시 부르세요(before에는 read_question의 지금 해설).',currentExplanation:clip(q.explanation,1500)};
        const dry=api.applyChanges(q,contract);if(dry.errors.length)return {error:'이 변경은 적용할 수 없어요: '+dry.errors.map(e=>e.message).join(' / ')};
        // 12-03: 고쳐서 글이 그 과목 수능 길이를 넘게 길어지면 받지 않는다(줄이는 고침은 늘 받음).
        {const code=subjectCode(w.meta?.subject?.value),after=dry.question||null,lc=after?lengthCheck({...after,blocks:after.blocks||[]},code,0):{};
          if(lc.error&&lc.len>textLength(q)&&/너무 길어요/.test(lc.error))return {error:'고치지 않았어요: '+lc.error+' 늘린 조건 대신 그림·표로 옮기거나 다른 문장을 줄여 다시 부르세요.'};}
        if(dry.question&&EXPLANATION_MEMO.test(String(dry.question.explanation||''))&&!EXPLANATION_MEMO.test(String(q.explanation||'')))return {error:'고치지 않았어요: 해설에 작업 메모(원문과 비교·바꾼 내용·단계 수)가 들어가요. 해설은 학생이 읽는 풀이만 쓰고, 바꾼 것·단계 수는 선생님께 하는 답에만 쓰세요.'};
        const check=api.checkAnswerStructure(dry.question),warnings=(check.problems||[]).map(p=>p.text).slice(0,4);
        const locked=contract.filter(c=>X.touchedLocks(q,c).length>0);
        const guard=checkDirect({permission:api.permission(),intent:turn.intent,number:q.number,openNumber:api.openNumber(),questionCount:w.questions.length,cells:contract.length,paths:contract.map(c=>c.path),lockedCells:locked.length,appliedThisTurn:turn.applied});
        const shown=contract.map(c=>({where:where(c),before:X.currentValue(q,c),after:c.value}));
        if(guard.direct)snapshot(turn);
        const pid=X.addProposal(w,{qid:q.id,changes:contract,before:contract.map(c=>X.currentValue(q,c)),summary:clip(summary||'AI 안',300),effects:{answer:contract.some(c=>c.path==='answer')}});
        turn.created.add(pid);
        if(!guard.direct){turn.proposed.push({no:q.number,proposalId:pid,why:guard.reasons.map(r=>r.text)});api.afterChange({tab:'sheet'});
          return {applied:false,proposed:true,proposalId:pid,no:q.number,changes:shown,why:guard.reasons.map(r=>r.text),warnings,note:'고치지 않았어요. 시험지 위에 제안으로 띄웠어요. 선생님이 시험지에서 받기를 누르거나 「반영해」라고 하면 반영돼요. 선생님께 그렇게 알리세요.'};}
        const keys=contract.flatMap(c=>X.changeKeys(q,c));
        const r=api.applyProposal(pid,`선생님 지시: ${clip(turn.text,60)}`);
        if(!r.ok){return {applied:false,proposed:true,proposalId:pid,no:q.number,error:'바로 고치지 못해 제안으로 남겼어요'+(r.errors.length?': '+r.errors.map(e=>e.message).join(' / '):''),changes:shown};}
        turn.applied+=contract.length;turn.changes.push({no:q.number,qid:q.id,cells:shown.map(s=>s.where),keys});api.markChanged(q.id,keys);api.afterChange({tab:'review'});
        return {applied:true,no:q.number,changes:shown,warnings,note:`고쳤어요. 판(${w.head||'v0.0'})에는 아직 안 넣었어요(판은 선생님이 「판 올려」라고 할 때 올림). 선생님은 이번에 고친 것을 한 번에 되돌릴 수 있어요.`};}},
    accept_proposals:{description:'시험지 위에 이미 떠 있는 제안을 받는다(반영). 선생님이 「반영해」「그 제안 받아」처럼 분명히 말했을 때만 부른다. 방금 이 차례에 만든 제안은 「제안 후 받기」 권한에서는 받을 수 없다.',
      inputSchema:obj({no:S.int('이 문항의 열린 제안 모두'),proposalIds:{type:'array',items:{type:'string'},description:'받을 제안 id들(read_exam의 openProposals)'}}),
      run:async({no,proposalIds},{turn})=>{const w=work();let list=api.openProposals();if(Array.isArray(proposalIds)&&proposalIds.length)list=list.filter(p=>proposalIds.includes(p.id));else if(no!=null){const q=byNo(no);if(!q)return noSuch(no);list=list.filter(p=>p.qid===q.id);}else return {error:'no나 proposalIds 중 하나가 필요해요.'};
        if(!list.length)return {accepted:[],note:'받을 제안이 없어요.'};
        const out=[];for(const p of list){const number=w.questions.find(q=>q.id===p.qid)?.number;const ok=checkAccept({number,paths:p.changes.map(c=>c.path),permission:api.permission(),intent:turn.intent,wantsApply:api.wantsApply(turn.text),createdThisTurn:turn.created.has(p.id)});
          if(!ok.ok){out.push({proposalId:p.id,no:number,accepted:false,why:ok.reason});continue;}
          if(p.touchesLock){out.push({proposalId:p.id,no:number,accepted:false,why:'선생님이 직접 고친 칸(잠김)을 건드리는 제안이라 시험지에서 직접 받아야 해요'});continue;}
          snapshot(turn);const q=w.questions.find(x=>x.id===p.qid),keys=p.changes.flatMap(c=>X.changeKeys(q,c));const r=api.applyProposal(p.id,`선생님 지시: ${clip(turn.text,60)}`);
          if(r.ok){turn.applied+=p.changes.length;turn.changes.push({no:number,qid:p.qid,cells:[clip(p.summary,40)],keys});api.markChanged(p.qid,keys);}
          out.push({proposalId:p.id,no:number,accepted:r.ok,...(r.ok?{}:{why:'반영하지 못했어요'+(r.skipped.length?'(잠긴 칸)':'')})});}
        api.afterChange({tab:'sheet'});return {accepted:out,note:'판에는 아직 안 넣었어요.'};}},
    update_comment:{description:'코멘트 대장의 상태를 바꾼다: talk(의논 중, 답을 달 때) · decided(선생님이 이렇게 하기로 정함) · dropped(안 하기로 함). 문항 글은 바뀌지 않는다. 선생님이 정한 것만 decided로.',
      inputSchema:obj({id:S.str('코멘트 id'),status:{type:'string',enum:['talk','decided','dropped']},answer:S.str('코멘트에 달 답(질문이면 근거로 답)'),decision:S.str('decided일 때: 정한 내용')},['id','status']),
      run:({id,status,answer,decision},{turn})=>{const w=work(),c=w.comments.find(x=>x.id===id);if(!c)return {error:'그 코멘트가 없어요. read_comments로 id를 확인하세요.'};
        if(['applied','dropped'].includes(c.status))return {error:`이미 ${c.status==='applied'?'반영된':'안 하기로 한'} 코멘트예요.`};
        if(status==='decided'&&(turn.intent.discuss||turn.intent.empty))return {error:'선생님이 정한 것이 아니에요(의논 중). talk로 두세요.'};
        X.updateComment(w,id,{status,...(answer?{answer:clip(answer,1200)}:{}),...(status==='decided'?{decision:clip(decision||turn.text,300)}:{})});api.afterChange({});return {ok:true,id,status};}},
    ask_teacher:{description:'일을 계속하려면 선생님이 꼭 정해야 하는 것을 묻는다(최대 3개). 보기를 주면 선생님이 눌러 고른다. 부른 뒤에는 더 일하지 말고 짧게 마무리해 답을 기다린다. 알아서 정해도 되는 것은 묻지 말고 정한 뒤 알린다.',
      inputSchema:obj({questions:{type:'array',minItems:1,maxItems:3,items:obj({ask:S.str('물음'),why:S.str('결정이 필요한 이유'),ref:S.str('확인한 출처 또는 성취기준 코드'),options:{type:'array',maxItems:6,items:{type:'string'},description:'눌러 고를 보기 2~5개(그대로 답이 되는 짧은 말)'}},['ask'])}},['questions']),
      run:({questions},{turn})=>{
        if(turn.confirmedDraft)return {refused:true,why:'출제 조건 확인이 끝났습니다. 선택 범위에서 구체화하고 put_question을 호출하세요. 필수 조건이 충돌하면 중단하고 설명하세요.'};
        const list=(Array.isArray(questions)?questions:[]).slice(0,3).map(x=>({ask:clip(x?.ask,300),...(x?.why?{why:clip(x.why,300)}:{}),...(x?.ref?{ref:clip(x.ref,400)}:{}),options:(Array.isArray(x?.options)?x.options:[]).slice(0,6).map(o=>clip(o,60)).filter(Boolean)})).filter(x=>x.ask);
        if(!list.length)return {error:'물음이 비었어요.'};
        // 12-03 변형 시험: 화학Ⅰ 기출을 붙여 넣었는데 「과목만 골라 주세요」에서 멈췄다 → 붙여 넣은 문항이 있으면 과목·범위·배점 물음은 받지 않는다.
        if(pastedQuestion(turn.text)){const keep=list.filter(x=>!/과목|범위|단원|배점|몇\s*점|난이도/.test(x.ask+' '+x.options.join(' ')));
          if(keep.length<list.length&&!keep.length)return {refused:true,why:'붙여 넣은 문항에서 과목·범위·배점을 정할 수 있어요',note:'묻지 말고 붙여 넣은 문항으로 정해 끝까지 하세요(알아서 정한 것으로 알림).'};list.splice(0,list.length,...keep);}
        turn.asks.push(...list);turn.asks.splice(3);return {asked:list.length,note:'화면에 물음 카드를 띄웠어요. 이제 짧게 마무리하고 답을 기다리세요.'};}},

    // ── 12-03 변형 시험: 붙여 넣은 문항·기출을 문항 카드로(변형이 대화 글로만 남던 것). ──
    import_kice:{description:'평가원 기출 하나의 원문(글·표·〈보기〉·선지·정답·원본 그림)을 받는다. 선생님이 기출을 붙여 넣었거나 기출 번호를 말하고 변형·검토·고치기를 시키면, find_kice로 ref를 찾은 뒤 바로 부른다(그림 칸이 「[그림]」으로만 붙은 기출도 이걸로 원본 그림을 본다). 결과에 원문 전문과 원본 그림이 온다. asCard:true면 원문을 그대로 문항 카드로도 넣는다(선생님이 원문 자체를 검토·고치라고 할 때). 변형이면 asCard 없이 받고 put_question으로 변형 카드를 쓴다.',
      inputSchema:obj({ref:S.str('기출 ref(예: c1_2026_11_07)'),asCard:{type:'boolean',description:'원문을 그대로 카드로도 넣기'}},['ref']),
      run:async({ref,asCard},{turn})=>{ref=String(ref||'').trim();if(!/^[pcbe][12]_\d{4}_\d{2}_\d{2}$/.test(ref))return {error:'ref 꼴이 아니에요(예: c1_2026_11_07). find_kice 결과의 ref를 쓰세요.'};
        const course=turn.teacherPick?.subject||work().meta?.subject?.value;
        if(/[ⅠⅡ]$/.test(course||'')&&subjectCode(course)!==ref.slice(0,2))return {error:course+' 과목과 일치하지 않아요.'};
        const v=await api.kiceOriginal(ref);if(!v)return {error:`${ref} 원문을 받지 못했어요(연결·자료 없음). 붙여 넣은 글로 일하고, 그림이 필요하면 선생님께 그림을 붙여 달라고 하세요.`};
        const q=v.q,figs=api.figureBlocks(q);let card=null;turn.kiceRef=ref;
        turn.kiceSource={kind:'past',ref,title:v.card?.title||ref,quote:String(q.ask||'').slice(0,1000)};turn.kiceLen=Math.max(turn.kiceLen||0,textLength(q));
        if(asCard){if(turn.intent.discuss)return {refused:true,why:'선생님이 의논만 하자고 했어요'};snapshot(turn);const c=api.addCard(structuredClone(q),{subject:v.card?.subject||null});card=c.number;turn.changes.push({no:c.number,qid:c.id,cells:['기출 카드 넣음'],keys:[]});api.afterChange({tab:'review'});}
        return {ref,title:v.card?.title||q.source,subject:v.card?.subject||null,points:q.points,answer:Number.isInteger(q.answer)?q.answer+1:null,
          question:{ask:q.ask,blocks:api.plainBlocks(q),choices:q.choices.map(c=>c.text),explanation:q.explanation||null},
          analysis:v.card?{keyIdea:v.card.keyIdea,trap:v.card.trap,skeleton:v.card.skeleton,diff:v.card.diff,statements:(v.card.statements||[]).map(s=>({label:s.label,truth:s.truth,why:s.why}))}:null,
          figures:figs.length,...(card?{card}:{}),
          note:`원문이에요(그림 ${figs.length}장은 이 결과에 그림으로 붙였어요). 변형하면 put_question으로 새 카드를 쓰세요. 원본 그림은 그대로 쓰지 말고(양식만 참고) 배치·모양·방향·개수·값을 바꾼 새 그림을 figure 칸 request에 적으세요. 선생님이 그림은 그대로 두라고 했을 때만 figureFrom:"${ref}".`,
          __images:figs.map(b=>b.figure.data).filter(d=>typeof d==='string'&&d.startsWith('data:image')&&d.length<4e6).slice(0,3)};}},
    put_question:{description:'새 문항 카드를 시험지에 넣는다(있던 카드는 바꾸지 않는다). 쓰는 때: (1) 선생님이 붙여 넣은 문항·기출을 바탕으로 변형본을 만들 때 (2) 붙여 넣은 문항을 카드로 받아 달라고 할 때 (3) 문항 하나 작업에서 한 문항을 바로 써 줄 때. 변형·문항을 답 글에 쓰지 말고 반드시 이 도구로 카드에 쓴다. 넣기 전에 스스로 끝까지 풀어 정답이 하나로 닫히는지, 모든 조건이 쓰이는지, 물리·화학적으로 말이 되는지 확인한다. 표는 table, 〈보기〉는 bogi, 그림은 figure(request로 새로 그릴 것 — 넣으면 5E가 바로 뒤에서 그린다. 기출 변형이면 원본 그림을 그대로 쓰지 않고 배치·모양을 바꾼 새 그림). 상황과 배치는 그림으로 보여 주고 단순 수치는 지문에 넣는다. 비교가 필요하거나 교사가 요청한 경우에 표를 쓴다.',
      inputSchema:obj({evidenceUsed:{type:'array',maxItems:24,description:'find_material에서 직접 읽고 실제로 사용한 원문만. 창작은 생략한다.',items:obj({ref:S.str('자료 ref'),target:S.str('문항, 발문, 지문, 그림 이름, ㄱ, ① 등'),quote:S.str('자료에서 그대로 가져온 문장'),claim:S.str('인용문이 이 칸을 어떻게 지지하는지')},['ref','target','quote','claim'])},standardRef:S.str('이번 차례 find_standard에서 실제로 선택한 기준의 ref. 해설과 평가 제한을 확인하고 그대로 넣는다. 검색하지 않았으면 생략한다.'),form:{type:'string',enum:['combo','single','essay'],description:'combo 〈보기〉 합답형 · single 일반 5지선다 · essay 서술형'},points:S.int('배점'),
        blocks:{type:'array',minItems:1,maxItems:12,description:'문항 순서대로: 상황과 조건을 모두 먼저 쓰고 그림 밑에는 발문·보기·선지만 둔다. 맨 앞 도입 지문(text, 단순 수치 포함), 그다음 필요할 때 상황 그림·그래프(figure), 비교 자료나 요청이 있으면 표(table), 마지막에 〈보기〉(bogi)',items:obj({kind:{type:'string',enum:['text','table','bogi','figure']},label:S.str('칸 이름(선택)'),text:S.str('text일 때 글. 물리량은 $v$처럼, 첨자·지수는 $F_0$·$X^{2+}$'),
          rows:{type:'array',items:{type:'array',items:{type:'string'}},description:'table일 때 칸 글(첫 줄이 머리글)'},headerRows:S.int('table 머리 줄 수(기본 1)'),merges:{type:'array',items:obj({r:S.int('행'),c:S.int('열'),rs:S.int('행 수'),cs:S.int('열 수')}),description:'table 칸 합치기'},
          lines:{type:'array',items:obj({label:S.str('ㄱ·ㄴ·ㄷ'),text:S.str('보기 글')}),description:'bogi일 때'},
          figureFrom:S.str('figure일 때 그림을 가져올 곳: 시험지 문항 번호(예: 1). 기출 ref는 선생님이 그림을 그대로 두라고 했을 때만'),figureIndex:S.int('그 문항의 몇째 그림(기본 1)'),request:S.str('figure를 새로 그려야 할 때 그릴 것(자세히: 물체·장치 배치, 이름표와 그 자리, 화살표, 그래프면 축 이름·단위·눈금·점·선). 그림 안 글자는 이름표·축·눈금·(가)(나)만 — 제목·설명 문장 금지, 풀이에 필요한 다른 정보는 글이나 표에'),figureKind:{type:'string',enum:['graph','figure'],description:'request일 때: graph 정량 그래프 · figure 상황·장치 그림'}},['kind'])},
        ask:S.str('자료 아래에 놓이는 발문만(예: "이에 대한 설명으로 옳은 것만을 <보기>에서 있는 대로 고른 것은?"). 도입 지문은 blocks 맨 앞 text 칸에 적는다'),choices:{type:'array',items:{type:'string'},description:'선지 5개(합답형은 「ㄱ」「ㄱ, ㄴ」처럼)'},answer:S.int('정답 번호 1~5'),explanation:S.str('해설: 풀이 단계와 〈보기〉·선지마다 참거짓 까닭'),modelAnswer:S.str('서술형 모범 답안'),
        source:S.str('바탕(예: 2026학년도 수능 화학Ⅰ 7번 변형)'),variation:{type:'string',enum:['idea','figure','numbers','part'],description:'기출·붙여 넣은 문항 변형의 정도(변형이면 반드시): idea 아이디어만 살리기(소재·상황·자료·그림 모두 새로) · figure 그림·자료 바꾸기(같은 개념·풀이 흐름, 자료 형식과 그림 배치·모양은 새로) · numbers 수치·조건만 바꾸기(상황 같고 값만, 그림은 새 값으로 다시 그림) · part 일부만 바꾸기(말한 부분만, 그림 그대로 가능)'},subject:S.str('과목(예: 화학Ⅰ)'),steps:S.int('풀이 단계 수(스스로 센 값)')},['blocks','ask','explanation']),
      run:async(a,{turn})=>{if(turn.intent.empty)return {refused:true,why:'선생님 말이 없는 차례예요'};
        if(!turn.confirmedDraft&&(turn.intent.discuss||turn.intent.question&&!/(만들|변형|바꿔|바꾸|써|넣어|받아|카드)/.test(turn.text)))return {refused:true,why:'선생님이 의논·질문만 했어요. 카드를 넣지 말고 안을 말로만 보이세요.'};
        // 12-03 선생님: 변형은 정도(아이디어만·그림·자료·수치·일부)를 정하고 해야 한다. 선생님 말에서 정도를 알 수 없으면 먼저 묻는다(ask_teacher).
        if(a?.blocks!=null&&!Array.isArray(a.blocks))
          return {error:'카드를 넣지 않았어요. blocks는 문자열이 아닌 칸 배열로 보내세요. 합답형은 마지막 칸에 {"kind":"bogi","lines":[{"label":"ㄱ","text":"보기 내용"}]} 형식으로 모든 보기를 넣으세요.'};
        const isVariant=!!turn.kiceRef||pastedQuestion(turn.text);const said=variationOf(turn.text);
        if(isVariant){if(!said&&!a?.variation)return {error:'카드를 넣지 않았어요: 변형 정도를 정해야 해요. 선생님 말에 정도가 없으면 ask_teacher로 한 번 물으세요 — 물음 「어느 정도로 바꿀까요?」, 보기 「아이디어만 살리기」 「그림·자료 바꾸기」 「수치·조건만 바꾸기」 「일부만 바꾸기」. 말했으면 variation에 넣어 다시 부르세요.'};
          if(said&&a?.variation&&a.variation!==said)a={...a,variation:said};else if(said&&!a?.variation)a={...a,variation:said};}
        // 변형에서 원본 기출 그림을 그대로 쓰면 변형이 아니다 → 기출 그림 재활용은 「일부만 바꾸기」나 선생님이 그림은 그대로 두라고 했을 때만.
        if((a?.blocks||[]).some(b=>b?.kind==='figure'&&/^[pcbe][12]_\d{4}_\d{2}_\d{2}$/.test(String(b.figureFrom||'').trim()))&&a?.variation!=='part'&&!/그림(은|을|도)?\s*(그대로|유지|원본|바꾸지)/.test(turn.text))
          return {error:`카드를 넣지 않았어요: 「${VARIATION[a?.variation]||'변형'}」에서는 원본 기출 그림을 그대로 쓰지 않아요. 원본은 양식만 참고하고 ${a?.variation==='numbers'?'새 값이 들어간 그림을':'배치·모양·방향·개수·값을 바꾼 새 그림을'} figure 칸 request(+figureKind)에 자세히 적고, 글·표·〈보기〉도 새 그림에 맞춰 다시 부르세요.`};
        if(isVariant&&a?.variation&&a.variation!=='part'&&!briefRules(turn.text).noPicture&&!(a.blocks||[]).some(b=>b?.kind==='figure'||b?.kind==='table'&&briefRules(turn.text).table&&b.rows?.length>=2)&&(api.kiceFigureCount?.(turn.kiceRef)||0)>0)
          return {error:`카드를 넣지 않았어요: 원문에 그림이 있는데 변형 카드에 그림 칸이 없어요. 「${VARIATION[a.variation]}」에 맞는 새 그림을 figure 칸 request로 적으세요(자료 형식을 표로 바꾼 경우만 빼고 — 그때는 표를 넣으세요).`};
        // 12-14 수동 출제: AI가 standardRef를 빠뜨려도 선생님이 고른 성취기준(이번 차례 장부에 실제 원문으로 들어 있음)을 잇는다. 과목이 어긋나면 잇지 않는다.
        {const pick=turn.teacherPick,ref=pick?.standard?.ref;
          if(ref&&a.standardRef&&a.standardRef!==ref)return {error:'교사가 선택한 성취기준 '+ref+'를 유지하세요.'};
          if(!a.standardRef&&ref&&turn.standards?.has(ref)&&pickMatches(pick,work().meta?.subject?.value||a.subject))a={...a,standardRef:ref};}
        const fixedSubject=work().meta?.subject?.value||turn.teacherPick?.subject;
        if(/[ⅠⅡ]$/.test(fixedSubject||'')&&a.subject&&!standardFitsSubject({course:a.subject},fixedSubject))return {error:fixedSubject+' 과목을 유지하세요.'};
        if(a.standardRef&&physicsCourseMismatch(work().meta?.subject?.value||a.subject,a.standardRef))
          return {error:'선택한 기준이 물리학 과목과 다릅니다. 2022 개정 물리학의 성취기준을 다시 확인하세요.'};
        const w=work(),subject=w.meta?.subject?.value||a.subject;
        const usePhysics=physicsSubject(subject);
        const planned=w.plan?.length===1&&!w.plan[0].qid?w.plan[0]:null;
        const brief=usePhysics?physicsBrief(w,turn,subject,planned?.physicsBrief):'';
        const {q,errors}=api.cardFromSpec(usePhysics?normalizeCardSpec(a):a||{});if(errors.length)return {error:'카드를 넣지 않았어요: '+errors.join(' / ')+'. 고쳐 다시 부르세요.'};
        if(usePhysics){
          const issues=briefIssues(q,brief||turn.text);
          if(issues.length){
            turn.physicsRejection=issues.join(' ');
            return {error:'카드를 넣지 않았어요. '+turn.physicsRejection};
          }
          ensureAuthoring(q);
          q.authoring.physicsDesign={method:'direct',goal:planned?.twist||brief,brief};
          const shortcut=directionShortcut(q,q.authoring.physicsDesign.goal);
          if(shortcut)return {error:shortcut};
        }
        if(!usePhysics&&!isVariant){
          const issue=tableIssue(q,turn.text);
          if(issue)return {error:issue};
        }
        if(!q.figureSpecs?.some(s=>s.kind!=='graph')&&!q.blocks.some(b=>b.kind==='figure'&&b.figure?.data&&!/그래프/.test(b.figure.name)))return {error:'풀이에 필요한 삽화의 request와 figureKind=figure를 넣어 주세요.'};
        if(!combo(q)&&w.questions.filter(combo).length<Math.ceil((w.questions.length+1)*7/10))return {error:'합답형 70%를 위해 ㄱ·ㄴ·ㄷ 진술과 조합 선지 5개로 출제하세요.'};
        if(a.standardRef){
          ensureAuthoring(q);
          // 앞 차례의 검증된 물리학 코드도 로컬 원문으로 다시 대조한다. 실제 없는 ref는 계속 거절한다.
          if(w.meta?.subject?.value==='물리학'&&!turn.standards?.has(a.standardRef)&&/^kr-2022:\[12물리\d{2}-\d{2}\]$/.test(a.standardRef)){
            const verified=await draftStandards({standards:[a.standardRef]},api);
            const found=verified.standards.get(a.standardRef);
            if(found)(turn.standards??=new Map()).set(a.standardRef,found);
          }
          if(!linkStandard(q,turn,a.standardRef))return {error:'이번 검색 결과에 있는 성취기준 ref를 확인하세요.'};
        }
        // 선생님이 고른 참고 기출은 실제 분석 카드가 있을 때만 근거로 잇는다(과목이 다른 카드는 잇지 않음).
        if(turn.teacherPick?.kice?.length){ensureAuthoring(q);await linkTeacherKice(q,turn.teacherPick,{cardById,subject:work().meta?.subject?.value||a.subject||null});}
        // 원문을 확인한 기출만 변형 출처로 기록한다. 새 조건과 정답의 증명으로 쓰지 않는다.
        if(turn.kiceSource&&a.variation&&turn.kiceSource.ref===turn.kiceRef){
          q.source=turn.kiceSource.title;
          const auth=ensureAuthoring(q);
          if(!auth.evidence.some(e=>e.source?.ref===turn.kiceRef))auth.evidence.push({
            id:crypto.randomUUID(),target:'meta',by:'ai',judgement:'conditional',reviewVersion:null,
            at:new Date().toISOString(),claim:'변형에 참고한 기출 원문',source:{...turn.kiceSource}});
        }else if(/수능|평가원|모의평가|학년도|[pcbe][12]_\d{4}_/.test(q.source||'')){
          q.source=q.authoring?.evidence?.find(e=>e.source?.kind==='past')?.source?.title||'';
        }
        if(turn.kiceRef&&['idea','figure'].includes(a?.variation))for(const sp of q.figureSpecs||[])sp.origRef=turn.kiceRef;
        if(a?.variation&&VARIATION[a.variation])q.source=`${(q.source||'').replace(/\s*변형(\(.*\))?$/,'')||'붙여 넣은 문항'} 변형(${VARIATION[a.variation]})`;
        const code=subjectCode(a.subject||api.work().meta?.subject?.value)||(turn.kiceRef?turn.kiceRef.slice(0,2):null),lc=lengthCheck(q,code,turn.kiceLen||0,briefRules(brief||turn.text).noPicture);if(lc.error)return {error:'카드를 넣지 않았어요: '+lc.error};
        const problems=draftProblems(q);if(problems.length)return {error:'카드를 넣지 않았어요: '+problems.join(' / ')+'. 고쳐 다시 부르세요.'};
        const warn=api.answerProblems(q);if(warn.length&&warn.some(t=>/같은 선지|정답이 비어/.test(t)))return {error:'카드를 넣지 않았어요: '+warn.join(' / ')};
        if(w.ui?.mode==='q'&&turn.addedCard)
          return {refused:true,why:'이번 요청에서 이미 한 문항을 등록했습니다. 추가 등록 대신 기존 카드를 확인하세요.'};
        snapshot(turn);const c=api.addCard(q,{subject:a.subject||null});
        if(Array.isArray(a.evidenceUsed)&&turn.materials?.size){
          const {used,sources}=verifiedMaterial(c,a.evidenceUsed,turn.materials);
          if(used.length)api.recordEvidence(c,used,sources);
        }
        turn.addedCard=c.id;
        if(usePhysics)turn.physicsCard=c.id;
        turn.changes.push({no:c.number,qid:c.id,cells:['새 카드'],keys:[]});api.markChanged(c.id,['ask']);api.afterChange({tab:'review'});
        const toDraw=(q.figureSpecs||[]).length;if(toDraw)api.drawCardFigures(c.id);else api.solveCard(c.id);
        return {added:true,no:c.number,length:lc.len?{chars:lc.len,suneungMedian:lc.median,cap:lc.cap}:null,figures:{reused:q.blocks.filter(b=>b.kind==='figure'&&b.figure).length,toDraw:(q.figureSpecs||[]).length},warnings:warn,
          variation:a?.variation?VARIATION[a.variation]:null,note:`${c.number}번 카드가 등록됐다. 같은 문항을 다시 등록하지 않는다. 교사에게 카드 등록과 핵심 조건만 짧게 알린다. 문항 전체를 반복하지 않는다. 정답은 독립 풀이 전 초안이며 판·최종본·검증 상태를 추정하지 않는다.${toDraw?(w.ui?.askSteps?' 그림 생성은 교사가 승인한 경우에만 시작한다. 생성 여부를 추정하지 않는다.':' 그림의 완성 여부를 추정하지 않는다.'):''}`};}},
    // ── 만드는 도구(11-27 저녁). 지금 엔진의 함수(absorb의 규칙·draftAll·drawFigure·bumpVersion·solveChanged·rebalanceAnswers·triageComments)를 감싼다. ──
    set_info:{description:'시험지 정보를 정한다. values의 칸: subject 과목 · grade 학년(학교급) · term 학기 · examName 시험 이름(예: 1학기 기말고사) · range 범위(단원) · itemCount 문항 수 · pointsTotal 총점 · pointKinds 배점 종류(예: [2,3]) · difficulty 난이도 분포(예: {"상":2,"중":4,"하":2}) · emphasis 수업 강조 · form 양식. by:"teacher"는 선생님이 이번 말에서 그 값을 실제로 말했을 때만, 네가 정한 기본값은 by:"ai". 선생님이 정했거나 본 칸은 ai 값으로 덮지 않는다(결과의 skipped). 막는 칸(과목·범위·문항 수·총점)이 비어 있으면 묻고, 나머지는 알아서 정한 뒤 알린다.',
      inputSchema:obj({values:obj({subject:S.str('과목(예: 통합과학1, 물리학Ⅰ)'),grade:S.str('학년(예: 고1, 중2)'),term:S.str('학기(예: 2026-1)'),examName:S.str('시험 이름(예: 1학기 기말고사)'),range:S.str('범위(단원 이름들)'),itemCount:S.int('문항 수'),pointsTotal:{type:'number',description:'총점'},
        pointKinds:{type:'array',items:{type:'number'},description:'배점 종류'},difficulty:{type:'object',additionalProperties:{type:'integer'},description:'난이도 분포(난이도 이름: 문항 수)'},emphasis:{type:'array',items:{type:'string'},description:'수업 강조(낱말들)'},form:S.str('양식(예: 수능형 5지선다)')}),
        by:{type:'string',enum:['teacher','ai'],description:'teacher 선생님이 말한 값 · ai 네가 정한 기본값'}},['values','by']),
      run:({values,by},{turn})=>{if(turn.intent.discuss)return {refused:true,why:'상의 중에는 시험 조건과 설계표를 유지해요.'};const w=work();if(!values||typeof values!=='object'||Array.isArray(values))return {error:'values는 {칸:값} 꼴이어야 해요.'};
        const set=[],skipped=[],ignored=[];
        for(const [k,raw] of Object.entries(values)){if(!X.META_KEYS.includes(k)){ignored.push({key:k,why:'모르는 칸'});continue;}if(isPlaceholder(raw)){ignored.push({key:k,why:'값이 비었거나 「미정」'});continue;}
          // 코드가 정한다: 선생님 말이 없는 차례이거나 그 값이 선생님 말에 없으면 ai로 낮춘다.
          let who=by==='teacher'?'teacher':'ai';const lowered=who==='teacher'&&(turn.intent.empty||!saidByTeacher(raw,turn.text));if(lowered)who='ai';
          const cur=w.meta[k];if(who==='ai'&&cur&&cur.value!=null&&cur.value!==''&&!X.canAiChange(cur)){skipped.push({key:k,current:cur.value,why:cur.by==='teacher'?'선생님이 정한 칸':'선생님이 이미 본 칸'});continue;}
          if(JSON.stringify(cur?.value??null)===JSON.stringify(raw)&&(cur?.by===who||who==='ai')){set.push({key:k,value:raw,by:cur?.by||who,same:true});continue;}
          if(X.setMeta(w,k,raw,who)){set.push({key:k,value:raw,by:who,...(lowered?{lowered:'선생님 말에 없는 값이라 AI가 정한 값으로 넣음'}:{})});turn.info.push({key:k,by:who});}
          else skipped.push({key:k,current:cur?.value??null,why:'바꿀 수 없는 칸'});}
        // absorb와 같은 자동 제목: 비었거나 자동으로 만든 제목이면 학기·시험·과목으로 다시 만든다.
        if(!w.meta.title||w.meta.title==='새 시험지'||w.meta.titleAuto){const t=[w.meta.term?.value,w.meta.examName?.value,w.meta.subject?.value].filter(Boolean).join(' · ');if(t){w.meta.title=t;w.meta.titleAuto=true;}}
        api.afterChange({});const missing=X.missingBlocking(w);
        return {set,skipped,...(ignored.length?{ignored}:{}),missing,title:w.meta.title||null,
          note:skipped.length?'skipped 칸은 바꾸지 않았어요(선생님이 정했거나 본 칸). 바꾸고 싶으면 「지금 → 바꿀 안」으로 말만 하세요.':missing.length?`막는 칸 ${missing.join('·')}이 비었어요. ask_teacher로 물어보세요.`:'정했어요. AI가 정한 값은 선생님께 짧게 알리세요.'};}},
    set_plan:{description:'설계표(문항별 계획)를 잡거나 바꾼다. 막는 칸(과목·범위·문항 수·총점)이 비면 받지 않는다. 선생님이 아직 안 본 행은 바로 바뀌고, 이미 본 행은 「설계표 안」으로 저장된다(선생님이 「설계표 반영해」라고 하면 apply_plan_proposals). 선생님이 이번 말로 설계표를 직접 바꾸라고 했으면 by:"teacher"(문항이 아직 없는 행만 바로 바뀜). 행 수는 문항 수와, 배점 합은 총점과 맞춘다.',
      inputSchema:obj({rows:{type:'array',minItems:1,maxItems:60,items:obj({no:S.int('문항 번호(1부터)'),unit:S.str('소단원'),standards:{type:'array',items:{type:'string'},description:'성취기준 코드(find_standard로 확인한 것만)'},difficulty:S.str('난이도(상·중·하 등)'),points:{type:'number',description:'배점'},
        form:{type:'string',enum:['combo','single','pair','talk','essay'],description:'combo 합답형 · single 객관식 · pair 짝 비교 · talk 대화형 · essay 서술형'},structure:{type:'string',enum:['two','big','small','condition','many','experiment','none'],description:'자료 구조: two 자료 둘 · big 큰 자료 하나 · small 작은 자료 · condition 조건 · many 여러 자료 · experiment 실험 · none 없음'},
        physicsPattern:{type:'string',enum:['position','direction','sensor'],description:'선택 사항. 두 수레의 일차원 충돌 수치형만. position=시간별 위치표로 질량비(객관식), direction=양쪽에서 접근 후 운동 방향 추론(합답형), sensor=한 센서가 두 실험 모두 2배 기록, 고장 센서와 두 번째 실험의 충돌 전 전체 운동량(객관식). 교사가 수치, 보기, 추가 조건이나 소재를 고정했거나 다른 설계이면 생략.'},
        twist:S.str('평가할 사고·꼬는 방식 한 줄'),figure:{type:'string',enum:['reuse','convert','new','code','none'],description:'그림: reuse 기출 그림 그대로 · convert 바꿔 그림 · new 새 그림 · code 그래프(코드로) · none 없음'},
        basis:{type:'array',items:obj({kind:{type:'string',enum:['textbook','worksheet','past']},title:S.str('자료 이름'),page:S.int('쪽')}),description:'근거 자료'},status:{type:'string',enum:['set','choosing','redesign','empty']}},['no'])},
        by:{type:'string',enum:['teacher','ai'],description:'teacher 선생님이 이번 말로 직접 시킨 변경 · ai 네가 짠 안'}},['rows','by']),
      run:({rows,by},{turn})=>{if(turn.intent.discuss)return {refused:true,why:'상의 중에는 시험 조건과 설계표를 유지해요.'};const w=work(),missing=X.missingBlocking(w);
        if(missing.length)return {refused:true,missing,note:'먼저 ask_teacher로 물어보세요. 막는 칸이 비어 설계표를 받지 않았어요.'};
        const list=(Array.isArray(rows)?rows:[]).filter(r=>r&&Number.isInteger(Number(r.no))&&Number(r.no)>=1).map(r=>({...r}));if(!list.length)return {error:'rows가 비었거나 번호(no)가 없어요.'};
        if(new Set(list.map(r=>Number(r.no))).size!==list.length)return {error:'같은 문항 번호가 두 번 이상 있습니다. 중복한 행을 고쳐 다시 부르세요.'};
        for(const row of list){
          if(physicsCourseMismatch(w.meta?.subject?.value,row.standards))
            return {refused:true,why:'설계표의 성취기준이 물리학 과목과 다릅니다. 2022 개정 물리학에서 다시 찾으세요.'};
          const prior=w.plan.find(r=>r.no===Number(row.no));
          if(list.length===1&&physicsSubject(w.meta.subject?.value)){
            const brief=physicsBrief(w,turn,w.meta.subject.value,prior?.physicsBrief);
            if(brief)row.physicsBrief=brief;
            if(!row.unit&&typeof w.meta.range?.value==='string')row.unit=w.meta.range.value;
          }
          const selected=planStandardRefs(row.standards,turn);
          if(Array.isArray(row.standards))row.standards=row.standards.map(c=>turn.standards?.get(c)?.code||c);
          row.standardRefs=selected.length?selected:
            JSON.stringify(prior?.standards)===JSON.stringify(row.standards)?prior?.standardRefs||[]:[];
        }
        const teacher=by==='teacher'&&!turn.intent.empty&&teacherPlanText(turn.text,{discuss:api.wantsDiscussOnly(turn.text)});
        const firstPlan=!w.plan.length,key=()=>JSON.stringify(w.plan.map(r=>[r.no,r.unit,r.difficulty,r.points,r.form,r.figure]));const before=key();
        const withQ=teacher?list.filter(x=>w.plan.find(p=>p.no===Number(x.no))?.qid).map(x=>Number(x.no)):[];
        let r;try{r=X.setPlanRows(w,teacher?list.filter(x=>!withQ.includes(Number(x.no))):list,teacher?'teacher':'ai');}catch(e){return {error:e.message};}
        planFigures(w,w.plan.filter(r=>!r.qid&&r.by==='ai'));
        // absorb와 같게: 본 행의 안은 바뀌는 칸만 저장해 두었다가 「설계표 반영해」면 바꾼다.
        const sum=api.summarizeRow,real=(r.proposals||[]).filter(p=>sum(p.before)!==sum(p.after)||(p.before?.twist||'')!==(p.after?.twist||''));
        w.planProposals=real.map(p=>({no:p.no,after:p.after,at:new Date().toISOString()}));for(const p of w.planProposals)turn.planNew.add(p);
        if(firstPlan&&w.plan.length)turn.planFirst=true;
        if(w.meta.stage==='design'&&w.plan.length)api.afterChange({tab:'plan'});else api.afterChange({});
        const n=Number(w.meta.itemCount?.value),total=Number(w.meta.pointsTotal?.value),pts=w.plan.reduce((a,x)=>a+(Number(x.points)||0),0),warnings=[];
        if(Number.isFinite(n)&&n>0&&w.plan.length!==n)warnings.push(`설계표 ${w.plan.length}행 · 문항 수 ${n}`);if(Number.isFinite(total)&&total>0&&pts&&pts!==total)warnings.push(`배점 합 ${pts}점 · 총점 ${total}점`);
        return {applied:r.applied,storedAsProposal:real.map(p=>({no:p.no,now:sum(p.before),proposed:sum(p.after)})),...(withQ.length?{notChanged:withQ.map(no=>({no,why:'이미 문항이 있는 행이라 바꾸지 않았어요'}))}:{}),changed:key()!==before,rows:w.plan.length,pointsSum:pts,warnings,
          note:real.length?`이미 보신 행 ${real.length}칸은 바꾸지 않고 안으로 저장했어요. 「설계표 반영해」라고 하면 바뀐다고 알리세요.`:r.applied.length?'설계표에 넣었어요. 선생님이 설계표를 보고 「초안 써 줘」라고 하면 write_questions를 부르세요. 지금 초안을 쓰지 마세요.':'바뀐 것이 없어요.'};}},
    apply_plan_proposals:{description:'저장해 둔 설계표 안(set_plan의 storedAsProposal)을 설계표에 넣는다. 선생님이 「설계표 반영해」「추천대로」「그 안대로」처럼 말했을 때만 된다. 이번 차례에 새로 만든 안은 선생님이 아직 못 봤으니 받지 않는다.',inputSchema:obj({}),
      run:(_,{turn})=>{const w=work(),shown=(w.planProposals||[]).filter(p=>!turn.planNew.has(p));
        if(!wantsPlanApply(turn.text)||api.wantsDiscussOnly(turn.text))return {refused:true,why:'선생님이 설계표 안을 반영하라고 하지 않았어요'};
        if(!shown.length)return {refused:true,why:(w.planProposals||[]).length?'방금 만든 안이라 선생님이 아직 못 봤어요':'저장된 설계표 안이 없어요'};
        const n=api.applyPlanProposals(shown);api.afterChange({tab:'plan'});return {applied:n,note:`설계표 ${n}칸을 안대로 바꿨어요(문항이 이미 있는 칸은 그대로).`};}},
    write_questions:{description:'설계표의 빈 행(문항이 없는 행)에 문항 초안을 뒤에서 쓰기 시작한다. 바로 돌아오고, 쓰는 대로 화면에 나오며, 다 쓰면 5E가 판 v0.1로 올리고 선생님께 알린다. 선생님이 「초안 써 줘」처럼 쓰라고 했을 때만 부른다. 부른 뒤 기다리지 말고 짧게 마무리한다. 문항 글을 답에 직접 쓰지 않는다.',inputSchema:obj({}),
      run:(_,{turn})=>{const w=work();
        if(api.drafting())return {refused:true,why:'이미 초안을 쓰는 중이에요',note:'쓰는 중이니 다 쓰면 5E가 알린다고 말하세요.'};
        const missing=X.missingBlocking(w);if(missing.length)return {refused:true,why:'막는 칸이 비었어요',missing,note:'먼저 ask_teacher로 물어보세요.'};
        const rows=w.plan.filter(r=>!r.qid&&(r.status!=='empty'||String(r.unit||'').trim()));if(!rows.length)return {refused:true,why:w.plan.length?'설계표의 모든 행에 이미 문항이 있어요':'설계표가 없어요',note:w.plan.length?'새 문항이 필요하면 설계표에 행을 더하세요.':'먼저 set_plan으로 설계표를 잡으세요.'};
        if(turn.intent.empty||turn.intent.discuss||!(api.mode()==='q'||api.wantsDraft(turn.text)))return {refused:true,why:'선생님이 초안을 쓰라고 하지 않았어요',note:'설계표를 보여 드리고 「초안 써 줘」라고 하시면 쓴다고 말하세요.'};
        api.startDraft();turn.started.push('draft');
        return {started:true,rows:rows.length,nos:rows.map(r=>r.no),note:'뒤에서 쓰는 중이에요. 쓰는 대로 화면에 나오고, 끝나면 5E가 선생님께 알려요. 기다리지 말고 짧게 마무리하세요.'};}},
    draw_figure:{description:'문항 그림을 추가·교체·삭제한다. operation: add(기본), replace, remove. 그림이 여러 장이면 read_question을 먼저 호출하고 대상 그림의 blockId를 그대로 쓴다. 번호나 이름을 id로 추측하지 않는다. 그림과 그래프가 한 장씩이면 kind로 구별하고 blockId를 생략할 수 있다. 생성은 뒤에서 진행되며 완료되면 알린다. 잠긴 그림은 바꾸지 않는다.',
      inputSchema:obj({no:S.int('문항 번호'),kind:{type:'string',enum:['graph','figure']},operation:{type:'string',enum:['add','replace','remove']},blockId:S.str('대상 그림 칸 id'),description:S.str('그릴 것(삭제면 생략)')},['no','kind']),
      run:async({no,kind,description,operation='add',blockId=null},{turn})=>{const q=byNo(no);if(!q)return noSuch(no);
        if(!['graph','figure'].includes(kind)||!['add','replace','remove'].includes(operation))return {error:'그림 종류나 작업이 올바르지 않아요.'};
        if(operation!=='remove'&&!String(description||'').trim())return {error:'description(그릴 것)이 비었어요.'};
        const scoped=turn.intent.discuss&&scopedFigureReplacement(turn.text,q,kind,operation,blockId);
        if(scoped)blockId=scoped;
        if(turn.intent.empty||(turn.intent.discuss&&!scoped)||!/그림|그래프|도식|그려|그리|삽화/.test(turn.text)||deferred(turn.text,/그림|그래프|도식|삽화/))return {refused:true,why:'선생님이 그림을 바꾸라고 하지 않았어요'};
        if(api.drawingQ(q.id))return {refused:true,why:`${q.number}번 그림을 이미 그리는 중이에요`};
        snapshot(turn);
        return api.drawInto(q.id,{kind,description:clip(description,2000),operation,blockId});}},
    bump_version:{description:'판을 올린다(지금까지 고친 것을 한 묶음으로 새 판 v0.x에 넣음). 선생님이 「판 올려」라고 했을 때만 된다. 두 모델 풀이는 따로(run_solve_check).',inputSchema:obj({why:S.str('이 판에 무엇이 들어가는지 한 줄')}),
      run:({why},{turn})=>{if(!api.wantsBump(turn.text))return {refused:true,why:'선생님이 판을 올리라고 하지 않았어요'};
        if(api.drafting())return {refused:true,why:'초안을 쓰는 중이에요',note:'다 쓰면 5E가 v0.1로 올린다고 말하세요.'};
        const w=work();if(!api.unversioned())return {bumped:false,version:w.head||'v0.0',note:`판에 안 들어간 고침이 없어 올리지 않았어요. 지금 판은 ${w.head||'v0.0'}이에요. 그렇게 말하세요.`};
        const list=w.pendingEdits||[],nos=[...new Set(list.map(x=>w.questions.find(q=>q.id===x.qid)?.number).filter(Boolean))];
        const v=api.bumpVersion(clip(why||'판 올리기',80));if(!v)return {bumped:false,version:w.head||'v0.0',note:'판을 올리지 못했어요.'};turn.bumped={label:v.label,stats:v.stats,nos};
        return {bumped:true,version:v.label,changedQuestions:nos,stats:{answers:(v.stats?.answers||[]).map(a=>a?CIRCLED[a-1]:'·').join(' '),pointsTotal:v.stats?.pointsTotal??null},note:`${v.label}로 올렸어요. 두 모델 풀이는 하지 않았어요(선생님이 「풀이 검사」라고 하면 run_solve_check).`};}},
    run_solve_check:{description:'두 모델 풀이 검사를 뒤에서 시작한다(정답·해설을 가린 문항을 서로 다른 두 모델이 따로 풂, 크레딧을 씀). 선생님이 「풀이 검사」「두 모델로 풀어 봐」라고 했을 때만 된다. 판에 안 들어간 고침이 있으면 이 도구가 알아서 먼저 판을 올리고 푼다 — 판을 올려도 되는지 선생님께 묻지 않는다(「풀이 검사 해 줘」가 곧 그 뜻). 바로 돌아오고, 끝나면 5E가 결과를 알린다.',inputSchema:obj({}),
      run:(_,{turn})=>{if(!api.wantsSolve(turn.text)||turn.intent.discuss||deferred(turn.text))return {refused:true,why:deferred(turn.text)?'선생님이 풀이 검사를 미루라고 했어요':'선생님이 풀이 검사를 하라고 하지 않았어요'};
        const w=work();if(!w.questions.length)return {refused:true,why:'아직 문항이 없어요'};if(api.drafting())return {refused:true,why:'초안을 쓰는 중이에요',note:'다 쓰면 5E가 판을 올리고 풀이 검사를 해요.'};
        let v=null,bumped=false;if(api.unversioned()){v=api.bumpVersion('풀이 검사 전 판 올리기');bumped=!!v;if(v)turn.bumped={label:v.label,stats:v.stats,nos:[]};}
        if(!v){const cur=w.versions.find(x=>x.label===w.head);v={label:w.head||'v0.0',changed:cur?.changed?.length?cur.changed.slice():w.items.slice()};}
        const target=turn.text.match(/(?:^|\s)(\d+)\s*번만/);
        const ids=w.items.filter(id=>w.questions.some(q=>q.id===id&&(!target||Number(q.number)===Number(target[1]))));v={...v,changed:ids};if(!ids.length)return {refused:true,why:'풀 객관식 문항이 없어요'};
        api.startSolve(v);turn.started.push('solve');
        return {started:true,version:v.label,bumpedFirst:bumped,questions:ids.map(id=>w.questions.find(q=>q.id===id)?.number),note:'뒤에서 두 모델이 푸는 중이에요. 끝나면 5E가 결과를 알려요. 기다리지 말고 짧게 마무리하세요.'};}},
    rebalance_answers:{description:'정답 번호 분포(①~⑤ 개수·같은 번호 연속)를 고르게 맞추는 「안」을 만든다. 문항은 바꾸지 않고 제안으로만 붙는다(선생님이 「정답 분포 안 그대로 반영해」라고 하면 반영). 선생님이 정답 분포를 맞추라고 했을 때만.',inputSchema:obj({}),
      run:async(_,{turn})=>{if(turn.intent.empty||turn.intent.discuss||!/정답|분포/.test(turn.text))return {refused:true,why:'선생님이 정답 분포를 맞추라고 하지 않았어요'};
        const w=work();if(!w.questions.length)return {refused:true,why:'아직 문항이 없어요'};if(api.drafting())return {refused:true,why:'초안을 쓰는 중이에요'};
        const before=new Set((w.proposals||[]).map(p=>p.id));const said=await api.rebalanceAnswers()||[];turn.carry.push(...said);
        const made=(w.proposals||[]).filter(p=>!before.has(p.id));for(const p of made)turn.created.add(p.id);
        // 5E의 말은 화면에 따로 띄우지 않는다(같은 말 두 번 방지) — 그 내용을 AI가 한 번만 전한다.
        return {proposals:made.map(p=>({proposalId:p.id,no:w.questions.find(q=>q.id===p.qid)?.number,summary:clip(p.summary,100)})),applied:false,result:said.map(x=>x.text).join('\n')||null,
          note:made.length?`문항은 바꾸지 않았어요. 실제로 시험지에 붙은 안은 proposals의 ${made.length}개(${made.map(p=>w.questions.find(q=>q.id===p.qid)?.number+'번').join('·')})뿐이에요 — result(5E 안내 글)는 안을 못 만든 문항까지 셀 수 있으니 개수·번호는 proposals를 따르세요. 그 안(어느 문항 정답을 몇 번으로)과 「정답 분포 안 그대로 반영해」라고 하면 반영된다는 것을 짧게 한 번 전하세요. 화면에는 5E의 말이 따로 뜨지 않아요.`:'바꿀 문항이 없거나 안을 만들지 못했어요. result를 그대로 짧게 전하세요.'};}},
    triage_comments:{description:'선생님이 시험지에 단 새 코멘트(new)를 문항마다 읽고 「지금 → 바꿀 안」을 제안으로 붙인다. 문항은 바꾸지 않는다. 선생님이 「코멘트 다 달았어」「코멘트 봐 줘」라고 할 때 부른다.',inputSchema:obj({}),
      run:async(_,{turn})=>{if(turn.intent.empty||turn.intent.discuss)return {refused:true,why:turn.intent.discuss?'고치지 말고 의논하자는 말이라 안을 만들지 않았어요':'선생님 말이 없는 차례예요'};
        const w=work(),fresh=w.comments.filter(c=>c.status==='new');if(!fresh.length)return {note:'새 코멘트가 없어요'};
        const before=new Set((w.proposals||[]).map(p=>p.id));const said=await api.triageComments()||[];turn.carry.push(...said);const made=(w.proposals||[]).filter(p=>!before.has(p.id));for(const p of made)turn.created.add(p.id);
        // 코멘트마다의 답은 코멘트 대장(talk)에 들어가 있다 — AI가 문항별 요지를 전할 수 있게 같이 돌려준다.
        const answers=fresh.map(c=>{const x=w.comments.find(y=>y.id===c.id)||c;return {no:w.questions.find(q=>q.id===c.qid)?.number,comment:clip(c.text,120),answer:clip(x.answer,300),proposal:!!(x.proposals||[]).length};});
        return {comments:fresh.length,questions:new Set(fresh.map(c=>c.qid)).size,proposals:made.length,applied:false,counts:X.commentCounts(w),answers,
          note:'아무것도 고치지 않았어요. 코멘트마다 요지와 답(answers)을 짧게 전하고, 안은 시험지 위 제안의 받기나 「반영해」로 반영된다고 한 번만 말하세요. 화면에는 5E의 따로 안내가 뜨지 않아요.'};}},
    save_rule:{description:'선생님이 이번 말에서 밝힌 출제 규칙(표현·표기·금지·자료 다루는 법처럼 다음 문항에도 쓸 것)을 「규칙으로 저장할까요?」 카드로 띄운다. 저장은 선생님이 카드를 눌러야 된다. 문항 수·배점 같은 시험 조건은 규칙이 아니라 set_info.',
      inputSchema:obj({text:S.str('규칙 한 문장'),layer:{type:'string',enum:['global','subject','exam'],description:'추천 층: global 모든 시험지 · subject 이 과목 · exam 이 시험지'}},['text']),
      run:({text,layer},{turn})=>{const t=clip(String(text||'').replace(/\s+/g,' ').trim(),300);if(!t)return {error:'규칙 글이 비었어요.'};if(turn.intent.empty)return {refused:true,why:'선생님 말이 없는 차례예요'};
        if(api.rules().some(r=>String(r.text).trim()===t)||turn.ruleCards.some(r=>r.text===t))return {queued:false,note:'이미 있는 규칙이에요.'};
        if(turn.ruleCards.length>=3)return {queued:false,note:'한 번에 세 개까지만 물어요.'};
        turn.ruleCards.push({text:t,id:crypto.randomUUID(),...(['global','subject','exam'].includes(layer)?{layer}:{})});
        return {queued:true,saved:false,note:'답 아래에 「이걸 규칙으로 저장할까요?」 카드를 띄워요. 선생님이 눌러야 저장돼요. 저장했다고 말하지 마세요.'};}},
  };
  return tools;
}
// 이번 차례에 바로 고친 것을 한 묶음으로 되돌린다(선생님이 누를 때). api.work()의 상태를 사본으로 되돌리고, 이번에 만든 제안은 닫는다.
export function undoTurn(api,turn){const w=api.work();if(!turn?.undo)return false;const u=turn.undo;
  // AI가 만든 제안에 붙인 임시 코멘트만 제거한다. 그 뒤 선생님이 단 코멘트는 남긴다.
  const questions=JSON.parse(u.questions),comments=JSON.parse(u.comments);
  const previous=new Set(comments.map(c=>c.id));
  const added=w.comments.filter(c=>!previous.has(c.id)&&!(c.proposals||[]).some(id=>turn.created.has(id)));
  if(added.some(c=>c.qid&&!questions.some(q=>q.id===c.qid)))return false;
  w.questions=questions;w.comments=[...comments,...added];w.pendingEdits=JSON.parse(u.pendingEdits);w.pendingApplied=JSON.parse(u.pendingApplied);
  const states=new Map(JSON.parse(u.proposals));for(const p of w.proposals||[]){if(states.has(p.id))p.state=states.get(p.id);else if(turn.created.has(p.id))p.state='rejected';}
  w.ui={...(w.ui||{}),aiMarks:JSON.parse(u.marks)};if(u.items)w.items=JSON.parse(u.items);if(u.plan)w.plan=JSON.parse(u.plan);w.dirty=true;turn.undo=null;turn.undone=true;return true;}

// 검색 응답 안의 원문만 인용한다. 모델이 보낸 제목·쪽수·판정은 사용하지 않는다.
export function verifiedMaterial(q,rows,materials){
  const used=[],sources=new Map();
  for(const row of rows.slice(0,24)){
    const hit=materials.get(row?.ref);
    if(!hit||typeof row.quote!=='string'||typeof row.claim!=='string'||!row.claim.trim())continue;
    const quote=row.quote.trim();
    if(quote.length<8||!hit.quote?.includes(quote)||!resolveTarget(q,row.target))continue;
    const kind=hit.kind==='worksheet'?'document':evidenceSourceKind(hit);
    if(!['document','textbook'].includes(kind))continue;
    const ref=hit.ref+'#'+used.length;
    sources.set(ref,{...hit,kind,quote});
    used.push({ref,target:row.target,claim:row.claim.slice(0,500)+' · 「'+quote+'」',judgement:'conditional'});
  }
  return {used,sources};
}
