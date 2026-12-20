// 등간격 이중 슬릿 무늬에서 중앙 밝은 무늬로부터 x₀의 정수배인 위치만 판정한다.
// 어두운 지점 n은 n·x₀/Δx가 반정수다. 따라서 어두운 위치는 모두 같은 횟수만큼
// 2로 나누어떨어지며 밝은 위치는 그보다 한 번 이상 더 나누어떨어져야 한다.
const position=v=>{
  const s=String(v).replace(/[\s$*{}]/g,'').replace(/^x=/,'');
  if(s==='0'||s==='O'||s==='0(O)')return 0;
  const m=s.match(/^(\d{0,4})x(?:_?[01]|[₀₁])$/i);
  return m?Number(m[1]||1):null;
};
function twos(n){
  let k=0;
  while(n>0&&n%2===0){n/=2;k++;}
  return k;
}
const plain=x=>String(x).replace(/[\s*$]/g,'');
function extrema(s,legend){
  s=plain(s);
  if(/^(밝음|밝은무늬|보강간섭|극대)$/.test(s))return 1;
  if(/^(어두움|어두운무늬|상쇄간섭|극소)$/.test(s))return -1;
  return Object.hasOwn(legend,s)?legend[s]:0;
}
function mismatch(series){
  const dark=series.find(([n,v])=>n>0&&v===-1);
  if(series.some(([n,v])=>n===0&&v===-1))return true;
  if(!dark)return false;
  const k=twos(dark[0]);
  return series.some(([n,v])=>n>0&&(v===-1?twos(n)!==k:v===1&&twos(n)<=k));
}
export function fringeIssue(text,rows){
  if(!/이중\s*슬릿|간섭무늬/.test(text)||!/중앙|중심/.test(text)||!/밝|보강/.test(text)||!/어두|상쇄/.test(text))return '';
  if(!rows?.length||rows.length<2||/중앙.{0,5}어두|두\s*파원/.test(text))return '';
  const legend={};
  for(const m of text.matchAll(/(밝은\s*무늬|어두운\s*무늬|밝음|어두움)\s*[(（:]\s*([○●])/g))legend[m[2]]=m[1].startsWith('밝')?1:-1;
  for(const m of text.matchAll(/([○●])(?:은|는|:|=)?\s*(밝은\s*무늬|어두운\s*무늬|밝음|어두움)/g))legend[m[1]]=m[2].startsWith('밝')?1:-1;
  for(const grid of [rows,rows[0].map((_,i)=>rows.map(r=>r[i]))]){
    const axis=grid[0].slice(1).map(position);
    if(axis.filter(n=>n>0).length<2)continue;
    const headers=grid[0].slice(1).map(v=>plain(v).replace(/^x=/,'')).join(' ');
    if(/x(?:_?0|₀)/.test(headers)&&/x(?:_?1|₁)/.test(headers))continue;
    for(const r of grid.slice(1)){
      const name=plain(r[0]).replace(/의무늬$/,'');
      if(!/^(?:단색광|빛|광원)?[AB가나()]([가나)]{0,2})?(?:의무늬)?$/.test(name))continue;
      const series=axis.map((n,i)=>[n,extrema(r[i+1],legend)]);
      if(mismatch(series))return name+'의 명암 배치가 등간격 간섭무늬와 맞지 않습니다. 중앙에서 밝은 무늬 간격의 정수배인 곳은 밝고 반정수배인 곳은 어둡습니다. 그 외의 지점은 중간 밝기입니다.';
    }
  }
  return '';
}

export function fringeDiscussion(text){
  const tables=String(text||'').match(/(?:^[ \t]*\|.*\|[ \t]*(?:\n|$)){2,}/gm)||[];
  for(const t of tables){
    const rows=t.trim().split('\n').filter(l=>!(/^[\s|:-]+$/.test(l))).map(l=>l.trim().slice(1,-1).split('|'));
    const issue=fringeIssue(text,rows);
    if(issue)return '표 검토 결과 · '+issue+'\n\n예를 들어 A와 B의 밝은 무늬 간격을 각각 2x₀, 3x₀로 정하면 다음 자료를 쓸 수 있습니다. 중앙은 밝고 무늬 간격은 일정하다고 가정합니다.\n\n|중앙에서 거리|x₀|2x₀|3x₀|4x₀|5x₀|6x₀|\n|---|---|---|---|---|---|---|\n|A|어두움|밝음|어두움|밝음|어두움|밝음|\n|B|중간|중간|밝음|중간|중간|밝음|\n\n간격이 드러나지 않게 하려면 한 구간에 있는 밝은 무늬의 개수를 함께 제시해 중간에 다른 밝은 무늬가 없음을 알 수 있게 합니다. ㄱ에서는 파장비, ㄴ에서는 처음으로 두 빛이 모두 밝아지는 위치, ㄷ에서는 파장을 바꾼 뒤 같은 위치의 밝기를 물을 수 있습니다.';
  }
  return '';
}
