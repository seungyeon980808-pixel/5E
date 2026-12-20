export const needsFigure=row=>!!(row.figure&&row.figure!=='none');
export function pairedFigures(row){
  if(!needsFigure(row))return false;
  if(row.twist?.endsWith('[그림 + 그래프]'))return true;
  const text=[row.structure,row.twist].join(' ');
  if(/(?:그래프|그림|모식도|삽화)\s*(?:는|를|은|을)?\s*(?:금지|제외|없이|없음|쓰지|사용하지)/.test(text))return false;
  if(/kind=image/.test(text)&&/kind=graph/.test(text))return true;
  return /(?:그림|모식도|삽화)\s*(?:\+|과|와)\s*그래프|그래프\s*(?:\+|와)\s*(?:그림|모식도|삽화)/.test(text);
}


export const rules='신규 출제는 전체의 70% 이상 합답형(combo, ㄱ·ㄴ·ㄷ 진술 세 개와 조합 선지 다섯 개). 모든 문항에 풀이에 필요한 실제 삽화가 필수다. 표와 그래프만으로 대체하지 않는다. 여러 문항이면 최소 20%는 그림 + 그래프를 나란히 둔다. 표는 최소화한다. 단독 그림은 넓은 장면이면 big, 단일 물체나 세로 장치면 small로 지정한다.';
export function illustration(small){
  return '수능 과학탐구 기출처럼 흰 바탕의 정밀한 흑백 선화. 기준면과 물체의 접점을 맞추고 물체 윤곽은 실선, 보조 경로는 가는 점선, 구간은 옅은 회색으로 구별한다. 기호와 수치는 선 밖에 크게 두고 짧은 지시선을 쓴다. 제목과 장식은 생략한다. '+
    (small?'본문 옆 폭 35~40 mm 세로형(가로:세로 2:3). 상하로 구성하고 라벨은 축소 후에도 본문 크기로 읽히게 한다.':'한 단 너비 가로형(가로:세로 약 2:1). 장면을 좌우로 전개하고 위아래 여백을 줄인다.');
}
export const combo=q=>q.type==='합답형'&&q.blocks.some(b=>b.kind==='bogi'&&['ㄱ','ㄴ','ㄷ'].every((l,i)=>b.lines?.[i]?.label?.replace(/[.\s]/g,'')===l&&b.lines[i].text?.trim()))&&q.choices?.length===5&&q.choices.every(c=>/[ㄱㄴㄷ]/.test(c.text));
const has=(q,graph)=>q.blocks.some(b=>{
  if(b.kind!=='figure'||!/^data:image\/[^,]+,.+/.test(b.figure?.data||''))return false;
  const isGraph=Boolean(b.figure.graph||/그래프|graph/i.test(b.figure.name||b.label));
  return isGraph===graph;
});
const count=(n,p)=>Math.ceil(n*p/100);
function fill(rows,need,predicate,apply){
  const candidates=rows.filter(r=>!predicate(r));
  const missing=Math.min(candidates.length,need-(rows.length-candidates.length));
  for(let i=0;i<missing;i++)apply(candidates[Math.floor((i+.5)*candidates.length/missing)]);
}
export function planFigures(w,rows){
  if(!rows.length)return;
  const n=w.questions.length+rows.length;
  w.meta.visualPolicy=true;
  for(const r of rows){
    if(r.figure==='code'&&!pairedFigures(r))r.twist=(r.twist||'')+' [그림 + 그래프]';
    r.figure='new';
  }
  fill(rows,count(n,70)-w.questions.filter(combo).length,r=>r.form==='combo',r=>r.form='combo');
  if(n>1)fill(rows,count(n,20)-w.questions.filter(q=>has(q,true)&&has(q,false)).length,pairedFigures,r=>r.twist=(r.twist||'')+' [그림 + 그래프]');
  rows.forEach(r=>{
    if(pairedFigures(r))r.structure='two';
    else if(!['small','big'].includes(r.structure))r.structure=/현미경|세로|단일 물체|도르래|식물체/.test(r.twist)?'small':'big';
  });
}
export function incomplete(w){
  if(!w.meta.visualPolicy)return '';
  const qs=w.questions,n=qs.length,missing=qs.filter(q=>!has(q,false));
  if(w.plan.some(r=>!r.qid&&r.unit?.trim()))return '설계표에 아직 작성하지 않은 문항이 있어요.';
  if(missing.length)return '그림이 필요한 문항은 '+missing.map(q=>q.number+'번').join(', ')+'입니다.';
  if(qs.filter(combo).length<count(n,70))return 'ㄱ·ㄴ·ㄷ 합답형이 최소 '+count(n,70)+'문항 필요해요.';
  if(n>1&&qs.filter(q=>has(q,true)).length<count(n,20))return '그림과 그래프가 함께 있는 문항이 최소 '+count(n,20)+'개 필요해요.';
  return '';
}
