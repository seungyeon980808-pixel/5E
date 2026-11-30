// 한글 엔진이 그린 SVG를 화면(innerHTML)에 넣기 전에 거치는 소독(12-01 점검 A).
// 한글 파일의 하이퍼링크는 엔진이 <a href="…">로 그릴 수 있고, 파일은 밖에서 온다(학교 양식·기출). 지금 엔진은 쪽 SVG에 링크를 넣지 않지만
// (확인: 주소를 javascript:로 바꾼 hwpx를 읽혀도 <a>가 없음) 엔진이 바뀌어도 화면에서 코드가 돌지 않게 여기 한 곳에서 막는다.
// 글·그림·도형은 건드리지 않는다 — 바뀌는 것은 실행되는 것뿐이다:
//   · <script>·<foreignObject>·<iframe>·<object>·<embed>와 움직임 요소(<set>·<animate…> — href를 바꿔치기할 수 있다)는 통째로 뺀다.
//   · on… 속성(onclick·onload 등)은 뺀다.
//   · <a>의 href는 http(s) 주소만 남긴다. 그 밖의 요소(<image>·<use>·<pattern> 등)의 href는 문서 안 가리킴(#…)·그림 data URL·http(s)만 남긴다.
// 엔진 SVG는 속성 값을 따옴표로 싸고 글을 &lt;로 바꿔 쓰는 XML이라, 꼬리표(<…>) 단위로 읽는다.
const DROP='script|foreignObject|iframe|object|embed|set|animate|animateTransform|animateMotion';
const DROP_PAIR=new RegExp(`<(${DROP})\\b(?:[^>"']|"[^"]*"|'[^']*')*>[\\s\\S]*?<\\/\\1\\s*>`,'gi');
const DROP_LONE=new RegExp(`<\\/?(?:${DROP})\\b(?:[^>"']|"[^"]*"|'[^']*')*>`,'gi');
// 손볼 것이 있을 때만 꼬리표를 하나씩 읽는다 — 쪽 SVG는 그림(base64)이 들어 수 MB라, 깨끗한 SVG는 훑기만 하고 그대로 돌려준다.
const SUSPECT=new RegExp(`<\\/?(?:${DROP}|a)\\b|[\\s"'/]on[a-z]+\\s*=|href\\s*=\\s*["']?(?!#|data:image\\/)`,'i');
const TAG=/<([A-Za-z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ATTR=/([^\s"'<>\/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;
const HTTP=/^\s*https?:\/\//i,INSIDE=/^\s*#/,PICTURE=/^\s*data:image\/(?:png|jpe?g|gif|bmp|webp|svg\+xml)[;,]/i;
const bare=v=>v==null?'':/^["']/.test(v)?v.slice(1,-1):v;

function hrefAllowed(tag,value){
  const t=tag.toLowerCase();
  if(t==='a')return HTTP.test(value);
  if(t==='use')return INSIDE.test(value);
  return INSIDE.test(value)||PICTURE.test(value)||HTTP.test(value);
}

export function safeSvg(svg){
  if(typeof svg!=='string'||!SUSPECT.test(svg))return svg;
  // 겹쳐 쓴 꼬리표(<scr<script></script>ipt>)가 빼고 나서 다시 생기지 않을 때까지 뺀다.
  let out=svg;for(let i=0;i<8;i++){const next=out.replace(DROP_PAIR,'').replace(DROP_LONE,'');if(next===out)break;out=next;}
  return out.replace(TAG,(whole,tag,attrs)=>{
    if(!attrs||!/on[a-z]|href/i.test(attrs))return whole;
    let changed=false;
    const kept=attrs.replace(ATTR,(m,name,value)=>{
      const n=name.toLowerCase();
      if(n.startsWith('on')){changed=true;return '';}
      if((n==='href'||n.endsWith(':href'))&&!hrefAllowed(tag,bare(value))){changed=true;return '';}
      return m;});
    return changed?`<${tag}${kept}>`:whole;});
}
