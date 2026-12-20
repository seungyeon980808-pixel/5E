import {draftGuidance,requiresTable,draftReview,draftSolveIssues,needsMeaningReview} from './draft.js';
import {physicsGuidance,physicsChecks,collisionSeed,selectPhysics,directionShortcut} from './physics.js';
import {briefPrompt,briefIssues} from './physics-brief.js';
import {subjectCode,lengthCheck,SUNEUNG_LEN,EXPLANATION_MEMO,explanationAnswers,explanationAnswerIssue,missingMaterial,draftProblems} from '../tools.js';

// 설계표 한 행으로 초안을 요청하고, 저장 직전에 검사하는 규칙. 화면·저장은 app.js의 draftRow가 맡는다.
// 요청 글은 바이트 단위로 예전과 같아야 한다(test-harness-draft-request.mjs).
export const FORM_TYPE={combo:'합답형',single:'객관식',pair:'객관식',talk:'객관식',essay:'서술형'};
export const CIRCLED='①②③④⑤';

import {needsFigure,pairedFigures} from './exam-policy.js';
export {needsFigure,pairedFigures};
export const figureSlot=row=>row.figure==='code'?'그래프':'그림';

// 재작성 때 원인을 돌려주는 오류(draftAll이 e.draftIssue로 한 번 더 쓴다).
export function draftError(issues){
  const message=issues.join(' / ').slice(0,600);
  return Object.assign(Error(message),{draftIssue:message});
}

// 11-30 시험: 3점을 시켰는데 하~중이 나왔다 → 배점별 난도 기준 + 같은 배점 평가원 기출의 출제 틀을 수준 기준으로 넘긴다.
// api: {findKice, cardById, note}. 조회 실패는 수준 글 없이 진행한다.
export async function draftLevel(row,{subject,physics,numeric,brief},api){
  let level='',references=[];
  if(physics){
    const query=[row.unit,row.twist||brief].filter(Boolean).join(' ');
    try{
      const k=await api.findKice({subject,query,limit:10});
      const cards=await Promise.all((k.results||[]).map(c=>api.cardById(c.ref)));
      references=selectPhysics(cards,row);
    }catch(e){api.note('physics-reference-unavailable',{no:row.no,error:e.message});}
    if(!numeric)level='\n'+physicsGuidance(row,references)+'\n'+collisionSeed(query);
  }else try{const pts=Number(row.points)||0;const k=await api.findKice({query:`${row.unit||''} ${row.twist||''}`,subject,limit:10});const same=(k.results||[]).filter(c=>!pts||Number(c.points)===pts).slice(0,3);
    level=`\n난도 기준(평가원): ${pts>=3?'3점 = 자료 해석과 계산·추론을 2단계 이상 이어야 풀리고, 〈보기〉 가운데 적어도 하나는 중간 결론(값·대소)을 먼저 구해야 판단된다. 개념 확인만으로 풀리면 안 된다.':'2점 = 개념 확인이나 자료 한 단계 읽기로 풀린다.'}${row.difficulty?` 설계표 난이도 「${row.difficulty}」를 지킨다.`:''}${same.length?`\n같은 배점 평가원 기출의 출제 틀(이 수준으로, 소재·자료는 새로): ${same.map(c=>`${c.title} 「${c.template}」${c.trap?` 함정: ${c.trap}`:''}`).join(' / ')}`:''}`;}catch{}
  return {level,references};
}

// 초안 요청 본문. rules는 「- 규칙」 줄을 이은 글, feedback은 이전 초안의 오류(재작성일 때).
export function draftPrompt(row,{meta:m,rules='',standards,feedback='',level=''}){
  const retry=feedback?'\n이전 초안의 오류를 해소해 처음부터 다시 작성한다. '+feedback:'';
  const needFigure=needsFigure(row);
  return `새 문항 초안을 써 줘. 시험: ${[m.subject?.value,m.grade?.value,m.examName?.value].filter(Boolean).join(' ')} · 범위: ${[].concat(m.range?.value||[]).join(', ')}.
설계표 ${row.no}번: 소단원 ${row.unit||''} · 난이도 ${row.difficulty||''} · 배점 ${row.points||''}점 · 유형 ${row.form||''} · 자료 구조 ${row.structure||''} · 평가할 사고 ${row.twist||''} · 그림 ${row.figure||''}.
${rules?`출제 규칙:\n${rules}\n`:''}${draftGuidance(row,standards)}${retry}${level}\n${pairedFigures(row)?'그림과 그래프를 함께 읽어야 풀리게 쓴다. figures는 slot=그림 kind=image와 slot=그래프 kind=graph 각각 한 개씩 작성한다. 조판에서 왼쪽 그림 아래에 (가), 오른쪽 그래프 아래에 (나)가 자동으로 붙는다. 두 칸의 이름은 그림 안에 쓰지 않는다. 각 칸 내부의 실험군·기구·계열은 A, B, C 등으로 구별하고 지문·발문·선지·해설에서도 같은 기호를 쓴다.':needFigure?`, 이 문항은 그림이 있는 문항이니 빈 「${row.figure==='code'?'그래프':'그림'}」 칸의 제작 명세를 figures에 꼭 1개 이상 써 줘(slot은 그 칸 이름, ${row.figure==='convert'?'기출 그림을 바탕으로 바꿔 그리는 명세':row.figure==='code'?'kind=graph, 축·단위·값을 정확히':'kind=image'}). 장치·상황 모식도와 그래프가 함께 필요하면 명세를 둘로 나눠(kind=image 모식도 하나, kind=graph 그래프 하나) 한 명세에 섞지 마`:''}. ${row.answerTarget?`정답은 ${CIRCLED[row.answerTarget-1]}이 되게 써 줘(시험지 전체 정답 분포를 고르게 맞춘 것). 합답형이면 옳은 보기 조합이 ${CIRCLED[row.answerTarget-1]} 자리 선지가 되게.`:''}`;
}

// 과목 수능 길이 기준 줄(과목 코드가 없으면 빈 글).
export function lengthLine(meta,needFigure){
  const LEN=SUNEUNG_LEN[subjectCode(meta.subject?.value)];
  return LEN?`\n글 길이(수능 ${meta.subject.value} 기준): 지문·조건·〈보기〉·발문을 합쳐 공백·수식 기호 빼고 ${LEN[0]}자 안팎, ${LEN[1]}자를 넘지 않게. ${needFigure?'상황·배치·운동·장치·그래프는 글로 길게 풀지 말고 그림 칸 명세(figures)로 준다.':''}`:'';
}

// 밤샘 규칙 시험(rule3): 발문·글·선지가 모두 빈 문항은 넣지 않는다.
export function isBlankDraft(q){
  return !String(q.ask||'').trim()&&!q.blocks.some(b=>String(b.text||'').trim()||(b.lines||[]).some(l=>String(l.text||'').trim()))&&!q.choices.some(c=>String(c.text||'').trim());
}

// 12-03: 초안을 넣기 전에 한 번 다듬을 것 — 수능 길이 초과·해설 정답 불일치·작업 메모·정답 문장 없음·빠진 자료·정오표·물리 조건.
// 기록용 값(long·mis·memo·miss·lc)도 함께 돌려준다.
export function polishAsks(q,{row,meta:m,resp,solve,physics,brief}){
  const code=subjectCode(m.subject?.value);
  const lc=lengthCheck({...q,blocks:q.blocks},code,0),long=lc.error&&/너무 길어요/.test(lc.error),mis=explanationAnswerIssue(q),memo=EXPLANATION_MEMO.test(String(q.explanation||'')),miss=missingMaterial({...q,figureSpecs:resp.figures||[]});
  const asks=[long?`글(지문·조건·〈보기〉·발문)이 ${lc.len}자로 수능 ${m.subject.value} 문항보다 길어. ${lc.cap}자 이하로 줄여(같은 말 되풀이·쓰이지 않는 조건·그림에 이미 있는 정보를 글에서 뺌).`:'',mis?mis+' 정답 칸과 해설이 같은 답을 가리키게 맞춰(어느 쪽이 맞는지 다시 풀어서).':'',memo?'해설에 원문 비교·단계 수 같은 작업 메모가 있어. 해설은 학생이 읽는 풀이만 남겨.':'',(!explanationAnswers(q).length&&q.type!=='서술형')?'해설 끝에 「따라서 정답은 ○이다.」 문장을 넣어.':'',miss.length?miss.join(' / ')+'. 글이 말하는 자료를 칸으로 넣어(표는 표 칸에 행·열 값을 모두).':''].filter(Boolean);
  asks.push(...draftSolveIssues(q,solve),...(physics?briefIssues(q,brief):[]));
  const shortcut=physics&&directionShortcut(q,row.unit+' '+row.twist);
  if(shortcut)asks.push(shortcut);
  if(resp.review?.axes?.answer?.status==='issue')asks.push('초안 검토에서 제기된 정답 문제를 먼저 해결한다. '+(resp.review.axes.answer.note||''));
  return {asks,long,mis,memo,miss,lc,code};
}

// 수치형(계산으로 만든 초안)은 교정하지 않는다. 그 밖에는 고칠 것이 있거나 뜻 검토·3점·합답형이면 교정한다.
export const needsCorrection=(q,{row,numeric,asks})=>!numeric&&!!(asks.length||needsMeaningReview(q)||Number(row.points)>=3||row.form==='combo');

export function correctionPrompt(row,specs,{physics,brief,asks}){
  return [draftReview(row,specs),...(physics?[
    briefPrompt(brief),physicsChecks(row.unit+' '+row.twist),
    '교사의 발상과 평가 목표를 원래대로 지킨다. 학생이 표 없이도 답을 고를 수 있는지 확인하고, 해설의 계산을 믿지 말고 에너지와 운동 방향도 다시 대조한다. 불가능한 수치나 복수 해가 있으면 조건·표·정답·해설까지 함께 고친다. 교정 불가 시 review.axes.answer.status=issue.'
  ]:[]),...asks].join('\n');
}

// 교정이 아무것도 바꾸지 않았는데 정답 문제가 남았으면 그 사유를, 아니면 null.
export function unresolvedAnswer(resp,correction,changed){
  if(changed)return null;
  const after=correction?.review?.axes?.answer?.status;
  if(after==='issue'||resp.review?.axes?.answer?.status==='issue'&&after!=='pass')
    return ['정답 검토에서 문제가 남음',correction?.review?.axes?.answer?.note||resp.review?.axes?.answer?.note||''];
  return null;
}

// 저장 직전 검사: 교정 결과도 통과해야 한다. q.figureSpecs가 정해진 뒤 부른다.
export function finalProblems(q,{row,solve,physics,brief}){
  const problems=draftProblems(q);
  if(!problems.length)problems.push(...draftSolveIssues(q,solve));
  problems.push(...(physics?briefIssues(q,brief):[]));
  if(requiresTable(row)&&!q.blocks.some(b=>b.kind==='table'))problems.push('설계한 자료표가 없음');
  if(row.form&&FORM_TYPE[row.form]!==q.type)problems.push('설계표 문항 유형과 다름');
  const requiredKind=row.figure==='code'?'graph':'image';
  if(needsFigure(row)&&(!q.blocks.some(b=>b.kind==='figure')||!q.figureSpecs.some(f=>f.description?.trim()&&f.kind===requiredKind)))
    problems.push('설계한 그림이나 그래프의 제작 명세가 없음');
  if(pairedFigures(row)&&!['image','graph'].every(kind=>q.figureSpecs.some(f=>f.kind===kind&&f.description?.trim())))
    problems.push('그림과 그래프를 함께 쓰는 문항은 두 종류의 명세가 각각 필요함');
  if(row.figure==='none'&&q.figureSpecs.length)problems.push('그림 없는 문항으로 설계했는데 그림을 요구함');
  return problems;
}
