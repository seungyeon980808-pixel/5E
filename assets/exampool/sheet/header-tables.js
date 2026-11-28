// 11-28: 한글 엔진의 쪽 글 배치(getPageTextLayout)는 머리말·꼬리말 안 표의 글도 본문처럼 「문단 n · 칸 경로(개체 k)」로 준다.
// 그 번호는 머리말 안 번호라, 본문에서 같은 번호로 표를 찾으면 엔진이 「표가 아닙니다」를 던져 학교 원안지로 시험지를 묶지 못했다.
// 개체 배치의 headerFooter 표시는 쪽마다·중첩 표마다 들쭉날쭉해 믿을 수 없어, 그 번호가 본문 표인지 엔진에 직접 물어본다.
// 돌려주는 함수: 글 조각(run)의 칸 경로 맨 바깥 개체가 본문 표가 아니면 참(머리말 표 등 — 칸 재기를 건너뛴다).
export function notBodyTable(document){
  const cache=new Map();
  return run=>{
    if(typeof document.getTableProperties!=='function')return false;
    const sec=run.secIdx??0,para=run.parentParaIdx,ci=run.cellPath?.[0]?.controlIndex,key=`${sec}|${para}|${ci}`;
    if(!cache.has(key)){let body=true;try{document.getTableProperties(sec,para,ci);}catch{body=false;}cache.set(key,!body);}
    return cache.get(key);
  };
}
