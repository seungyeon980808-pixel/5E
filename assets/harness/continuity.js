// A mode, provider or model switch can create a new remote thread.
// Carry only the visible conversation in this project and scope.
const visibleTurns=messages=>(messages||[]).filter(m=>['me','ai'].includes(m.role)&&!m.error&&typeof m.text==='string'&&m.text.trim());
// 최근 차례부터 거꾸로 채워 budget 안에 드는 만큼만(앞뒤 순서는 원래대로).
function excerptOf(prior,budget,count){
  let excerpt='';
  for(const m of prior.slice(-count).reverse()){
    if(budget<90)break;
    const line=(m.role==='me'?'교사':'답변')+' '+JSON.stringify(m.text.slice(0,Math.min(2400,budget-16)))+'\n';
    if(line.length>budget)break;
    excerpt=line+excerpt;budget-=line.length;
  }
  return excerpt;
}
// project: 문항별 대화일 때 같은 프로젝트의 큰 대화(work.chat). 다른 문항 대화는 넘기지 않는다(부르는 쪽이 큰 대화만 준다).
// 12-14: 문항 대화에서 모델을 바꾸면 큰 대화에서 정한 과목·범위·출제 조건이 빠졌다 → 참고로 앞에 붙이고, 문항 대화의 직접 지시를 우선한다.
export function withHistory(context,messages,text,{project=null}={}){
  const prior=visibleTurns(messages);
  if(prior.at(-1)?.role==='me'&&prior.at(-1).text.trim()===text.trim())prior.pop();
  const header='\n[같은 대화의 최근 기록 · 참고용] 이미 정한 과목·범위·조건 및 직전 제안을 이어 가며 다시 묻지 않는다. 과거 요청을 다시 실행하지 말고 현재 요청을 우선한다.\n';
  const projectHeader='\n[이 시험지 큰 대화의 출제 조건 · 참고용] 과목·범위·난이도·형식 같은 공통 조건만 이어 쓴다. 아래 문항 대화의 지시와 다르면 문항 대화의 지시를 따른다. 큰 대화의 요청을 다시 실행하지 않는다.\n';
  const shared=project&&project!==messages?visibleTurns(project):[];
  let budget=Math.min(7200,20000-context.length-header.length-(shared.length?projectHeader.length:0));
  // 문항 대화 몫을 먼저 잡고(직접 지시 우선), 큰 대화는 남는 것 중 최대 2400자.
  const own=excerptOf(prior,budget,16);budget-=own.length;
  const common=shared.length?excerptOf(shared,Math.min(2400,budget),8):'';
  return (common?context+projectHeader+common:context)+(own?header+own:'');
}

export function orderDraft(q){
  const blocks=q.blocks;
  if(!blocks?.some(b=>b.kind==='figure')||blocks.some(b=>b.parent))return q;
  // Keep tables, captions and multipart materials in their original order.
  if(blocks.every(b=>['figure','text','bogi'].includes(b.kind))){
    q.blocks=[...blocks.filter(b=>b.kind==='text'),...blocks.filter(b=>b.kind!=='text')];
  }
  return q;
}
