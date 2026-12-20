// 풀이 일치와 출제 적합성을 분리한다. 교과 범위와 근거는 정답 번호로 검증할 수 없다.
// 물리 검수 응답의 명시적인 마지막 결론만 대조한다. 번호를 추측하거나 답을 자동 교체하지 않는다.
function inconsistentSolution(r){
  if(!r?.physics||!Number.isInteger(r.answer)||r.multiple?.length)return false;
  const conclusion=String(r.note||'').trim().match(/(?:정답은|옳은 것은|따라서)\s*(?:[ㄱㄴㄷ](?:\s*[,·]\s*[ㄱㄴㄷ])*\s*)?[(（]?([①②③④⑤])[)）]?\s*(?:이다|입니다|다)?[.!]?$/u);
  return !!conclusion&&'①②③④⑤'.indexOf(conclusion[1])+1!==r.answer;
}
export function solveVerdict(answer,runs=[]){
  if(runs.some(inconsistentSolution))return 'doubt';
  if(runs.some(r=>r?.multiple?.length))return 'doubt';
  // 응답 실패와 실제 풀이에서 정답이 없다고 판단한 경우를 구분한다.
  if(Number.isInteger(answer)&&runs.some(r=>r?.answer===null&&!r.failed&&r.judge==='고치면'))return 'doubt';
  const got=runs.filter(r=>Number.isInteger(r?.answer)&&r.answer>=1&&r.answer<=5);
  if(!got.length)return 'skipped';
  if(got.length===1)return 'single';
  if(got[0].model&&got.every(r=>r.model===got[0].model))return 'single';
  if(!Number.isInteger(answer))return 'doubt';
  if(got.every(r=>r.answer!==answer))return 'fail';
  if(got.some(r=>r.answer!==got[0].answer))return 'doubt';
  return 'pass';
}

export function parseFigureReview(text){
  const match=String(text??'').match(/\{[\s\S]*\}/);
  if(!match)throw Error('그림 검사 응답이 비었습니다.');
  const v=JSON.parse(match[0]);
  if(typeof v.ok!=='boolean'||!Array.isArray(v.problems)||!v.problems.every(p=>typeof p==='string'&&p.trim())
    ||v.ok===Boolean(v.problems.length))throw Error('그림 검사의 판정과 문제 목록을 확인하지 못했습니다.');
  return v.ok?null:{problems:v.problems.slice(0,6),redraw:String(v.redraw||'').trim().slice(0,2000)};
}

// 변경 감지 전용. 원본 그림 문자열을 근거·검사 행마다 다시 저장하지 않는다.
const images=new WeakMap();
function digest(s){
  let a=0x811c9dc5,b=0x9e3779b9;
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,0x5bd1e995);}
  return [s.length,a>>>0,b>>>0].join('.');
}
function semanticField(key,value){
  if(key==='figure'&&value?.data){
    const old=images.get(value);
    if(old?.data===value.data)return old.key;
    const id=digest(value.data);images.set(value,{data:value.data,key:id});return id;
  }
  return value;
}
export function contentKey(q){
  return digest(JSON.stringify([q.type,q.form,q.style,q.ask,q.points,q.blocks,q.choices,q.choiceTable,q.answer,
    q.explanation,q.modelAnswer,q.standardCode,q.intent],semanticField));
}
// 그림 검수에는 해당 한 장과 문항 글이 제공된다. 다른 빈 칸에 그림이 들어와도 이 판정은 유지한다.
export function figureReviewKey(q,data){
  const text=q.blocks.map(b=>b.kind==='figure'?[b.id,b.label]:b);
  return digest(JSON.stringify([text,q.ask,q.explanation,q.choices,digest(data)],semanticField));
}
export function scopeKey(work,q){
  const m=work.meta||{},row=work.plan?.find(r=>r.qid===q.id);
  return digest(JSON.stringify([m.subject?.value,m.grade?.value,m.range?.value,row?.unit,row?.twist]));
}
// 비동기 응답은 요청 당시의 문항·출제 범위에만 적용한다. 복원된 판은 같은 id라도 다른 객체다.
export function questionGuard(work,q){
  const hash=contentKey(q),scope=scopeKey(work,q);
  return ()=>work.questions.includes(q)&&contentKey(q)===hash&&scopeKey(work,q)===scope;
}
export function currentCheck(work,q){
  const c=work.checks.findLast(k=>k.qid===q.id);
  return c&&c.contentHash===contentKey(q)&&c.scope===scopeKey(work,q)?c:null;
}
export function currentEvidence(q){
  const list=q.authoring?.evidence||[];
  const key=list.some(e=>e.questionKey)?contentKey(q):null;
  // 출제 목표를 선택한 이력은 그림이 채워져도 유효하다. 선지와 풀이의 근거는 내용에 묶는다.
  return list.filter(e=>(!e.selectedStandard||e.selectedStandard===q.standardCode)
    &&(!e.reviewVersion||e.reviewVersion===q.authoring.contentHash)
    &&(!e.questionKey||e.questionKey===key));
}
export function reviewStatus(q,check,{missing=false,conflict=false,issue=false}={}){
  const runs=check?.runs||[],essay=q.type==='서술형';
  const figures=q.blocks.filter(b=>b.kind==='figure').map(b=>{
    const c=q.figureSpecs?.find(s=>s.done&&s.blockId===b.id)?.checked;
    return b.figure?.data&&c?.key===figureReviewKey(q,b.figure.data)?c:null;
  });
  if(conflict||issue||figures.some(c=>c?.problems?.length)
    ||runs.some(r=>r.physics==='오류'||r.multiple?.length||r.judge==='고치면'||r.level==='넘음'||r.curriculum==='어긋남')
    ||(check?.verdict==='fail'||(check?.verdict==='doubt'&&!runs.some(inconsistentSolution))))return '고치면';
  if(essay||missing||runs.some(inconsistentSolution)||!check||check.verdict!=='pass'||runs.length<2||!check.curriculumRefs?.length
    ||runs.some(r=>r.physics==='미확인'||r.level!=='안'||r.curriculum!=='맞음'||r.judge!=='그대로')
    ||figures.some(c=>c?.ok!==true))return '확인 필요';
  return '그대로';
}

// 검색한 판본의 실제 본문만 연결한다. 기준을 고른 기록은 선지의 참·거짓 증명이 아니다.
export function rememberStandards(turn,edition,rows){
  if(!turn)return;
  turn.standards??=new Map();
  for(const row of rows){
    if(!row.code||!row.text)continue;
    const ref=row.ref||'kr-2015:'+row.code;
    const quote=[row.text,...(row.commentary||[]),...(row.limits||[])].join('\n').slice(0,6000);
    turn.standards.set(ref,{code:row.code,source:{kind:'curriculum',ref,quote,
      title:row.label||[edition,row.course,row.code].filter(Boolean).join(' ')}});
  }
}
export function linkStandard(q,turn,ref){
  const hit=turn.standards?.get(ref);
  if(!hit)return false;
  q.standardCode=hit.code;
  q.authoring.evidence.push({id:crypto.randomUUID(),target:'meta',by:'ai',judgement:'conditional',
    claim:hit.code+' 성취기준을 출제 목표로 선택',condition:'평가 범위와 실제 풀이의 일치는 별도 검토',
    selectedStandard:hit.code,reviewVersion:null,at:new Date().toISOString(),source:structuredClone(hit.source)});
  return true;
}

// 페이지 검색은 교육과정 PDF, 기출 원문도 textbook으로 반환한다. 파일명이 확실한 경우만 구분한다.
export function evidenceSourceKind(source){
  if(source?.kind!=='textbook')return source?.kind;
  const title=String(source.title||'').trim();
  if(/^ncic-science-(2015|2022)-\d+\.pdf(?:\s+\d+쪽)?$/i.test(title))return 'curriculum';
  if(/^[pcbe][12]_(?:19|20)\d{2}_(?:06|09|11|12)\.pdf(?:\s+\d+쪽)?$/i.test(title))return 'past';
  return source.kind;
}
export function bindReviewEvidence(e,key){
  e.questionKey=key;
  if(!e.source)return;
  const kind=evidenceSourceKind(e.source);
  if(kind===e.source.kind)return;
  e.source={...e.source,kind};
  if(kind==='curriculum'&&e.target!=='meta'&&['direct','conditional','derived'].includes(e.judgement))e.judgement='missing';
}

// 모델 전환은 프로필에서 처리한다. 같은 요청을 그대로 보내도 해결되지 않는 실패는 다시 보내지 않는다.
export function stopFigureRetry(error){
  return !!(error?.cancelled || error?.noRetry || error?.need ||
    /abort|cancel|interrupted|refusal|safety|not_logged_in|login|auth|quota|rate.?limit|profile_unavailable|\b(?:401|403|429)\b|로그인|한도|취소|중단|거절|안전|생성 금지/i.test([error?.code,error?.name,error?.message].join(' ')));
}

export function physicsWarning(c){
  const runs=c?.runs||[];
  if(runs.some(r=>r.physics==='오류'))return '물리 조건 오류';
  if(runs.some(inconsistentSolution))return '검수 모델의 답 번호와 풀이 결론 불일치';
  return runs.some(r=>r.physics==='미확인')?'물리 검토 필요':'';
}

// 정답 합의는 유지하되 출제 범위가 확인되지 않은 항목을 통과로 요약하지 않는다.
export function solveWarning(check){
  const warning=physicsWarning(check);
  if(warning||!['pass','doubt'].includes(check?.verdict))return warning;
  const runs=(check.runs||[]).filter(r=>!r.failed);
  if(check.verdict==='doubt'){
    if(runs.some(r=>r.multiple?.length))return '복수 정답 가능성';
    if(new Set(runs.map(r=>r.answer)).size>1)return '풀이 답이 갈림';
    if(runs.some(r=>r.proofIssue))return '보기별 근거 확인 필요';
    if(runs.some(r=>r.curriculum==='어긋남'))return '교육과정 불일치';
    if(runs.some(r=>r.judge==='고치면'))return '문항 수정 필요';
    return '정답과 해설 확인 필요';
  }
  if(runs.some(r=>r.curriculum==='어긋남'))return '교육과정 불일치';
  if(runs.some(r=>r.level==='넘음'))return '수준 초과';
  if(runs.some(r=>r.judge==='고치면'))return '문항 수정 필요';
  if(!check.curriculumRefs?.length||runs.some(r=>r.curriculum!=='맞음'))return '교육과정 확인 필요';
  if(runs.some(r=>r.level!=='안'))return '수준 확인 필요';
  return '';
}
