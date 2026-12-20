// 두 동심원만 있는 도식에서 긴 수평·수직 현의 중점 중앙값으로 공통 중심을 추정한다.
// 글자나 치수선은 일부 각도에만 걸치므로 여러 방향에서 반복되는 반경만 센다.
export function concentricRatio({width:w,height:h,data}) {
  const size=Math.min(w,h);
  if(size<96)return null;
  const ink=(x,y)=>{const i=4*(y*w+x);return data[i+3]>128&&data[i]+data[i+1]+data[i+2]<525;};
  function center(horizontal){
    const a=horizontal?w:h,b=horizontal?h:w,mid=[];
    for(let j=0;j<b;j++){
      const dark=i=>horizontal?ink(i,j):ink(j,i);
      let l=0,r=a-1;
      while(l<r&&!dark(l))l++;
      while(r>l&&!dark(r))r--;
      if(r-l>size*.54)mid.push((r+l)/2);
    }
    if(mid.length<size*.25)return null;
    return mid.sort((a,b)=>a-b)[Math.floor(mid.length/2)];
  }
  const x=center(true),y=center(false);
  if(x==null||y==null)return null;
  const votes=new Uint16Array(size),gap=Math.max(2,Math.round(size*.012));
  for(let i=0;i<180;i++){
    const a=i*Math.PI/90,dx=Math.cos(a),dy=Math.sin(a);
    let last=-1;
    for(let r=1;r<size*.6;r++){
      const u=Math.round(x+r*dx),v=Math.round(y+r*dy);
      if(u<0||v<0||u>=w||v>=h)break;
      if(!ink(u,v))continue;
      for(let k=Math.max(r-gap,last+1);k<=r+gap;k++)votes[k]++;
      last=r+gap;
    }
  }
  const peaks=[];
  for(let i=Math.ceil(size*.07);i<votes.length;i++){
    if(votes[i]<88)continue;
    let end=i;
    while(votes[end+1]>=88)end++;
    peaks.push((i+end)/2);
    i=end;
  }
  if(peaks.length!==2||peaks[1]<size*.33)return null;
  return peaks[1]/peaks[0];
}

// 반지름의 비가 명시된 두 동심원에만 적용한다. 질량·주기 등의 배수는 읽지 않는다.
export function radiusRatio(text){
  if(!/동심원/.test(text)||/축척.{0,10}(무관|아님|않)|동심원\s*(세|3|네|4)\s*개/.test(text))return null;
  const pair=text.match(/반지름\s*(?:의\s*)?비(?:율)?(?:는|가|를|이)?\s*(?:정확히\s*)?(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)/);
  const times=text.match(/(?:바깥|외부)[쪽\s]*원(?:의)?\s*반지름(?:이|은|을)?\s*안쪽\s*원(?:의)?\s*(?:반지름(?:의)?)?\s*(?:정확히\s*)?(\d+(?:\.\d+)?)\s*배/);
  const ratio=pair?Math.max(+pair[1],+pair[2])/Math.min(+pair[1],+pair[2]):Number(times?.[1]);
  return ratio>=1.5&&ratio<=5?ratio:null;
}
export function dimensionHint(text){
  const ratio=radiusRatio(text);
  return ratio?'\n작도 기준(글자로 넣지 않음): 바깥 원 지름을 100으로 잡고 안쪽 원 지름은 '+Number((100/ratio).toFixed(2))+'로 그린다. 두 원의 중심은 같다.':'';
}
export async function checkGeometry(description,data){
  const radius=radiusRatio(description);
  const expected=radius??forceRatio(description);
  if(!expected||!data.startsWith('data:image/'))return null;
  const img=new Image();
  img.src=data;
  await img.decode();
  const scale=Math.min(1,640/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(img.naturalWidth*scale);
  canvas.height=Math.round(img.naturalHeight*scale);
  const ctx=canvas.getContext('2d');
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const measured=(radius?concentricRatio:arrowRatio)(ctx.getImageData(0,0,canvas.width,canvas.height));
  // 인쇄 선폭·스캔 오차를 고려해 10%를 넘는 차이만 자동으로 지적한다.
  if(!measured||Math.abs(measured/expected-1)<=.1)return null;
  if(!radius)return '물체 양쪽의 힘 화살표 길이 비가 약 1:'+measured.toFixed(2)+'입니다. 각 면부터 화살촉 끝까지 실제 길이를 힘에 비례하도록 1:'+Number(expected.toFixed(2))+' 비율로 맞추세요.';
  return '동심원 반지름 비가 약 1:'+measured.toFixed(2)+'입니다. 중심을 유지하고 실제 반지름 비를 1:'+expected+' 비율로 맞추세요.';
}

export const layoutInstruction='그림 요청에는 물체 개수, 연결·접촉, 방향, 이름표의 정확한 자리와 작도에 필요한 상대 위치를 명시한다. 길이·힘·간격이 핵심이면 풀이와 일치하는 비를 계산해 명시하고, 두 점 사이의 위치는 어느 쪽에서 전체의 몇 분의 몇인지 적는다. 이 작도 정보는 그림 안에 추가 표기하지 않으며 정답·해설은 쓰지 않는다. 축척을 생략하라는 요청은 그대로 따른다.';
// 직사각형 한 개의 양쪽 면에서 수평으로 뻗은 화살표 두 개만 잰다.
// 물체를 이루는 긴 세로선 두 개가 분명하지 않으면 추정하지 않는다.
export function arrowRatio({data,width:w,height:h}){
  const ink=(x,y)=>{const i=4*(y*w+x);return data[i+3]>128&&data[i]+data[i+1]+data[i+2]<465;};
  const edges=[];
  for(let x=0;x<w;x++){
    let len=0;
    for(let y=0;y<h;y++){
      len=ink(x,y)?len+1:0;
      if(len<h*.24)continue;
      if(!edges.length||x-edges.at(-1).end>w*.01)edges.push({start:x,end:x});
      edges.at(-1).end=x;
      break;
    }
  }
  if(edges.length!==2)return null;
  const l=edges[0].start,r=edges[1].end;
  if(r-l<w*.06)return null;
  const lines=[];
  for(let y=0;y<h;y++){
    let a=l,b=r;
    while(a>0&&ink(a-1,y))a--;
    while(b<w-1&&ink(b+1,y))b++;
    if(l-a>w*.03&&b-r>w*.03&&ink(l,y)&&ink(r,y)&&!ink(Math.round((l+r)/2),y))lines.push([l-a,b-r]);
  }
  if(!lines.length||lines.length>h*.08)return null;
  const [a,b]=lines.sort((x,y)=>y[0]+y[1]-x[0]-x[1])[0];
  return Math.max(a,b)/Math.min(a,b);
}

export function forceRatio(text){
  if(!/화살표/.test(text)||!/(?:정사각형|직사각형|상자|블록)/.test(text)
    ||!/(?:왼쪽|왼편|좌측)/.test(text)||!/(?:오른쪽|오른편|우측)/.test(text)
    ||/비례하지|무관|축척|생략/.test(text)||!/(?:비례|길이.{0,35}(?:배|[:：/]))/.test(text))return null;
  const values=Array.from(text.replace(/\\(?:mathrm|text)|[\\{},$]/g,'').matchAll(/(\d+(?:\.\d+)?)\s*N(?![a-zA-Z])/g),m=>Number(m[1]));
  if(values.length!==2||Math.min(...values)<=0)return null;
  return Math.max(...values)/Math.min(...values);
}
