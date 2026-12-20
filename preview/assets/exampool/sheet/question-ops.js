// 문항 추가·삭제·복제·되살리기의 데이터 규칙(app.js에서 분리, 12-14).
// 화면(카드·시트·시험지 칸)은 이 함수들을 mutate 안에서 부르기만 한다. 그래서 어느 길로 지우거나 복제해도
// 정답·배점·해설은 그대로 따라가고, 시험지 번호는 실제로 바뀐 시험지만 다시 매긴다.
import {duplicateQuestion} from './model.js';
import {examById,examOf,addToExam,removeFromExam,renumberExam,freeLibraryNumber,libraryQuestions} from './exams.js';

export const QUESTION_LIMIT=500;
const stamp=()=>new Date().toISOString();

// 작업대에 둘 복제본: ID는 모두 새로(근거·묶음 연결도 새 ID로), 내용·정답·배점·해설은 그대로.
// 단계는 완성이면 완성, 아니면 초안(review도 초안으로) · 만든 날은 지금 · 기출에서 온 표시(origin)는 떼어 낸다.
// workflow를 주면 그 단계로(시험지에서 꺼낸 복제본은 늘 초안).
export function workbenchCopy(q,{workflow,now=stamp()}={}){
  const c=duplicateQuestion(q);c.workflow=workflow||(q.workflow==='complete'?'complete':'draft');
  c.createdAt=c.updatedAt=now;delete c.origin;return c;
}

// 문항을 데이터에서 빼고, 들어 있던 시험지만 다시 번호를 매긴다. 예전에는 모든 시험지를 다시 매겨,
// 다른 시험지에서 손으로 고친 번호(「서답형 1」 등)까지 1, 2, 3…으로 덮어썼다. 바뀐 시험지 id 묶음을 돌려준다.
function detach(data,gone){
  const touched=new Set();
  for(const e of data.exams)if(e.items.some(id=>gone.has(id)))touched.add(e.id);
  data.questions=data.questions.filter(q=>!gone.has(q.id));
  for(const id of gone)removeFromExam(data,id);
  for(const id of touched)renumberExam(data,id);
  return touched;
}

// 휴지통으로: 시험지에 있던 문항은 그 시험지와 자리(pos)·시험지 순서(order)을 함께 적어 둔다 — 되살릴 때 같은 자리로.
// examId를 주면(시험지 통째 지우기) 그 시험지를 기록한다. 지운 문항 id 묶음과 바뀐 시험지를 돌려준다.
export function trashQuestions(data,ids,{examId=null,at=stamp()}={}){
  const gone=new Set([].concat(ids).filter(id=>data.questions.some(q=>q.id===id)));
  if(!gone.size)return {gone,touched:new Set()};
  for(const id of gone){const q=data.questions.find(x=>x.id===id),ex=examOf(data,id);
    const entry={q,at,examId:examId||ex?.id||null};
    if(ex){entry.pos=ex.items.indexOf(id);entry.order=ex.items.slice();}
    data.trash.questions.unshift(entry);}
  return {gone,touched:detach(data,gone)};
}

// 휴지통을 거치지 않고 버리기(아무것도 쓰지 않은 빈 카드).
export function dropQuestion(data,id){return detach(data,new Set([id]));}

// 되살릴 자리: 지울 때의 시험지 순서(order)에서 이 문항보다 뒤였던 문항 중 지금 가장 앞의 것 바로 앞.
// 여러 문항을 함께 지웠다가 어떤 차례로 되살려도 원래 순서가 된다. 순서 기록이 없는 옛 항목은 pos, 그것도 없으면 맨 뒤.
function restoreAt(items,t){
  if(Array.isArray(t.order)){const rank=new Map(t.order.map((id,i)=>[id,i])),mine=rank.get(t.q.id);
    if(mine!==undefined){const i=items.findIndex(id=>rank.has(id)&&rank.get(id)>mine);return i<0?items.length:i;}}
  return Number.isInteger(t.pos)?Math.min(t.pos,items.length):items.length;
}
// 휴지통에서 되살리기. 같은 ID의 문항이 이미 있으면(같은 파일을 다시 불러온 경우 등) 저장 전체가 막히던 것 →
// 새 ID의 사본으로 되살린다. 시험지가 남아 있으면 지운 자리로, 없으면 보관함 번호가 겹치지 않게.
export function restoreQuestion(data,index){
  const t=data.trash.questions[index];if(!t)throw Error('되살릴 문항을 찾지 못했습니다.');
  if(data.questions.length>=QUESTION_LIMIT)throw Error(`문항은 ${QUESTION_LIMIT}개까지 둘 수 있습니다.`);
  const copied=data.questions.some(q=>q.id===t.q.id),q=copied?duplicateQuestion(t.q):t.q;
  data.trash.questions.splice(index,1);data.questions.push(q);
  const ex=t.examId&&examById(data,t.examId);
  if(ex&&!examOf(data,q.id)){
    addToExam(data,ex.id,q.id,restoreAt(ex.items,t));renumberExam(data,ex.id);
  }else freeLibraryNumber(data,q);
  return {q,copied,examId:ex?ex.id:null};
}


// 같은 시험지 순서를 표와 검색에 쓴다. 보관함은 시험지에 배정하지 않은 문항만 보여 준다.
export function sheetQuestions(data,examId){
  const exam=examId&&examById(data,examId);
  if(!exam)return libraryQuestions(data);
  const byId=new Map(data.questions.map(q=>[q.id,q]));
  return exam.items.map(id=>byId.get(id)).filter(Boolean);
}

export function trashGroup(data,exam,ids){
  // 문항을 분리하면 원래 시험지의 items도 비워지므로 먼저 복구용 목록을 남긴다.
  const saved=exam&&{...exam,items:exam.items.slice()};
  const at=stamp(),selected=new Set(ids);
  const {gone}=trashQuestions(data,data.questions.filter(q=>selected.has(q.id)).map(q=>q.id),{at});
  if(saved){
    data.trash.exams.unshift({e:saved,at});
    data.exams=data.exams.filter(e=>e.id!==saved.id);
  }
  return gone;
}

export function restoreExam(data,index){
  const {e}=data.trash.exams[index];
  const free=new Set(libraryQuestions(data).map(q=>q.id));
  e.items=e.items.filter(id=>free.has(id));
  data.trash.exams.splice(index,1);
  data.exams.push(e);
  return e;
}
