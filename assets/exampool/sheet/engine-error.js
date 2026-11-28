// 11-28: 한글 엔진(rhwp)은 오류를 Error가 아니라 글자(「렌더링 오류: …」)로 던질 때가 있다.
// 그대로 두면 받는 쪽의 e.message가 undefined라 화면이 오류를 못 보여 주고 「묶는 중」에 멈춘 채 조용히 실패했다.
// 조판기 밖으로 나가는 오류는 모두 Error로 바꿔 글이 늘 따라가게 한다.
export function asError(error){
  if(error instanceof Error)return error;
  const text=String(error?.message??error??'').replace(/^렌더링 오류:\s*/,'').trim();
  return Object.assign(new Error(text?`한글 엔진 오류: ${text}`:'한글 엔진이 알 수 없는 오류를 냈습니다.'),{cause:error});
}

// 오류를 받아 화면에 쓸 글: 무엇이 던져졌든 빈 글이 되지 않는다.
export const errorText=error=>asError(error).message;

// 객체의 함수들을 감싸 동기·비동기 오류 모두 Error로 바꾼다. 읽기 속성(get)은 그대로 둔다.
export function guardErrors(api){
  const out={};
  for(const [name,desc] of Object.entries(Object.getOwnPropertyDescriptors(api))){
    if(typeof desc.value!=='function'){Object.defineProperty(out,name,desc);continue;}
    const fn=desc.value;
    out[name]=function(...args){
      let result;
      try{result=fn.apply(this,args);}catch(error){throw asError(error);}
      return result&&typeof result.then==='function'?result.then(v=>v,error=>{throw asError(error);}):result;
    };
  }
  return out;
}
