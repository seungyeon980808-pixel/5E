// 글 속 수식 조각 나누기($…$, $$…$$, \(…\), {{수식:…}}).
// 12-14: handoff.js가 이 함수 하나 때문에 typeset-model.js를 가져와 handoff → typeset-model → live-patch → handoff 정적 순환이 생겼다.
// 아무것도 가져오지 않는 잎 모듈로 떼어 둔다(typeset-model.js는 같은 이름으로 다시 내보낸다).
export const mathParts=value=>String(value).split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\{\{수식:[\s\S]+?\}\})/g).filter(Boolean).map(text=>{
  const math=text.startsWith('$')||text.startsWith('\\(')||text.startsWith('{{수식:');
  return {math,text:math?text.startsWith('$$')?text.slice(2,-2):text.startsWith('$')?text.slice(1,-1):text.startsWith('\\(')?text.slice(2,-2):text.slice(5,-2):text};
});
