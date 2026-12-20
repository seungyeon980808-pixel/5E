// 일반 생성 PNG의 인쇄 품질을 로컬에서 추정한다. 원본 이미지와 편집 객체는 변경하지 않는다.
import { printWidthMm } from './prompt.js';

export function pixelsOf(rgba, threshold=160) {
  const ink = new Uint8Array(rgba.length / 4);
  for (let i=0; i<ink.length; i++) {
    const j=i*4;
    const gray = .299*rgba[j]+.587*rgba[j+1]+.114*rgba[j+2];
    ink[i] = (255-gray)*rgba[j+3] > (255-threshold)*255 ? 1 : 0;
  }
  return ink;
}

// 도형과 가는 지시선을 OCR에서 제외한다. 실제 높이는 남은 획에서 다시 잰다.
export function textMask(ink, w, h) {
  const seen = new Uint8Array(ink.length), queue = new Int32Array(ink.length);
  const mask = new Uint8Array(ink.length);
  for (let i=0;i<ink.length;i++) {
    if (seen[i] || !ink[i]) continue;
    let l=w,r=0,t=h,b=0,n=1;
    seen[i]=1; queue[0]=i;
    for (let k=0;k<n;k++) {
      const p=queue[k], x=p%w,y=Math.floor(p/w);
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
        const q=p+dy*w+dx;
        if(x+dx>=0 && x+dx<w && ink[q] && !seen[q]) {seen[q]=1;queue[n++]=q;}
      }
    }
    const a=r-l+1,d=b-t+1;
    if (a>w*.091 || d>w*.085 || n<3 || n<.075*a*d || Math.max(a,d)>28*Math.min(a,d)) continue;
    for(let k=0;k<n;k++) mask[queue[k]]=1;
  }
  return mask;
}

async function locate(canvas,signal,request) {
  const base = new URL('../../vendor/ocr/', import.meta.url);
  const mod = await import(new URL('tesseract.esm.min.js',base).href);
  if(signal.aborted) return [];
  const worker = await (mod.default || mod).createWorker(['kor','eng'],1,{
    workerPath:new URL('worker.min.js',base).href,
    corePath:new URL('tesseract-core-simd-lstm.wasm.js',base).href,
    langPath:new URL('lang/',base).href, gzip:true,cacheMethod:'none'
  });
  const stop=()=>worker.terminate();
  signal.addEventListener('abort',stop,{once:true});
  try {
    if(signal.aborted) return [];
    const extract=async mode=>{
      await worker.setParameters({tessedit_pageseg_mode:mode});
      const {data}=await worker.recognize(canvas,{}, {blocks:true,text:true});
      return (data.blocks||[]).flatMap(b=>b.paragraphs).flatMap(p=>p.lines).flatMap(l=>l.words);
    };
    const sparse=await extract('11');
    // 흩어진 문자 모드가 단독 글자를 놓칠 때만 같은 로컬 워커로 한 번 더 읽는다.
    if (!signal.aborted && !sparse.some(v=>normalizeWord(v.text,v.confidence,request))) {
      const block=await extract('6');
      return block;
    }
    return sparse;
  } finally { signal.removeEventListener('abort',stop); if(!signal.aborted) await worker.terminate(); }
}

// 인쇄 높이 기준과 실험 허용차. 글꼴 포인트가 아닌 실제 잉크 높이이다.
const targets = {한글:2.56, 영문:2.29, 숫자:2.16};
const tolerance = .15;

function normalizeWord(raw, confidence, request) {
  const text=raw.trim().replace(/[“°”]+$/u,'');
  // 아래첨자가 OCR에서 구두점으로 읽혀도 요청한 화학식의 대문자만 잰다.
  if(/^CO/u.test(text) && /CO[₂2]/u.test(request)) return {text:'CO',kind:'영문',base:true};
  if(!Number.isFinite(confidence) || confidence<60) return null;
  if(/^[가-힣]+$/u.test(text) && request.includes(text)) return {text,kind:'한글'};
  if(/^\d+(?:\.\d+)?$/u.test(text) && (request.match(/\d+(?:\.\d+)?/gu)||[]).includes(text)) return {text,kind:'숫자'};
  if(/^[A-Z]+$/u.test(text) && !(/^[XY]$/u.test(text) && /염색체/u.test(request)) && request.includes(text)) return {text,kind:'영문'};
  return null;
}

export function measureWords(mask,w,h,boxes,mm,request) {
  const words=[];
  for(const {bbox,text,confidence} of boxes) {
    const word=normalizeWord(text,confidence,request);
    if(!word) continue;
    const {x0,x1}=bbox;
    // OCR 상자가 받침이나 윗획을 자른 경우를 대비해 위아래에 작은 탐색 범위를 둔다.
    const pad=word.kind==='한글' ? Math.ceil((bbox.y1-bbox.y0)*.14) : 0;
    const y0=Math.max(0,bbox.y0-pad),y1=Math.min(h,bbox.y1+pad);
    let top=h,bottom=-1,right=x1;
    // 글자의 빈 열을 기준으로 위첨자·아래첨자를 제외한다.
    let columns=0,prev=false;
    for(let x=x0;x<x1;x++) {
      let a=h,b=-1;
      for(let y=y0;y<y1;y++) if(mask[y*w+x]) {a=Math.min(a,y);b=y;}
      const present=b>=a;
      if(present && !prev) columns++;
      prev=present;
      if(word.base && columns>2) {right=x;break;}
      top=Math.min(top,a);bottom=Math.max(bottom,b);
    }
    // 눈금·해칭·선 조각이 OCR 상자에 섞인 경우 잉크가 가장 많은 가로 띠를 사용한다.
    if(bottom<top) continue;
    let start=top,last=top,mass=0,maxMass=0,lo=top,hi=bottom;
    const gap=Math.max(3,Math.round((bottom-top+1)*(word.kind==='한글' ? .26 : .16)));
    for(let y=top;y<=bottom;y++) {
      let count=0;
      for(let x=x0;x<right;x++) count+=mask[y*w+x];
      if(!count) continue;
      if(y-last>gap) {start=y;mass=0;}
      last=y;mass+=count;
      if(mass>maxMass) {maxMass=mass;lo=start;hi=y;}
    }
    top=lo;bottom=hi;
    const px=bottom-top+1;
    if(px<5 || px>w*.09 || px>(right-x0)*(word.kind==='한글'?1.65:3.5) || (word.base && columns<2)) continue;
    const height=px*mm/w, target=targets[word.kind], delta=height/target-1;
    if(words.some(v=>v.box[0]<=x0 && v.box[2]>=right-2 && Math.abs(v.box[1]-top)<px*.2)) continue;
    words.push({text:word.text,kind:word.kind,px,mm:height,target,box:[x0,top,right,bottom+1],
      status:delta < -tolerance?'small':delta>tolerance?'large':'ok'});
  }
  // OCR이 조사나 한 글자의 일부만 읽었을 때 생기는 작은 조각은 제외한다.
  const heights=words.filter(v=>v.kind==='한글').map(v=>v.px).sort((a,b)=>a-b);
  const middle=heights[Math.floor(heights.length/2)];
  return words.filter(v=>v.kind!=='한글' || heights.length<3 || v.px>=middle*.7 || (v.box[2]-v.box[0])<=v.px*v.text.length*1.35 && v.text.length>1);
}

export async function inspectFigure(src, request) {
  const start=performance.now(), img=new Image();
  img.src=src;await img.decode();
  const w=img.naturalWidth,h=img.naturalHeight;
  if (!w || !h || w*h>6000000) throw new Error('검사 해상도 범위 밖');
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(img,0,0);
  const frame=ctx.getImageData(0,0,w,h);
  const ink=pixelsOf(frame.data), mask=textMask(ink,w,h);
  const width=printWidthMm(request);
  const result={w,h,width,words:[],angle:measureAngle(ink,w,h,request)};
  // 광택으로 산소 중심이 비면 결합각 검출에만 별도의 밝기 임계값을 사용한다.
  if(result.angle?.kind==='결합각' && result.angle.status==='unavailable') {
    result.angle=measureAngle(pixelsOf(frame.data,200),w,h,request);
  }
  for(let i=0;i<mask.length;i++) {
    const j=i*4;
    frame.data[j]=frame.data[j+1]=frame.data[j+2]=mask[i]?0:255;
    frame.data[j+3]=255;
  }
  ctx.putImageData(frame,0,0);
  const controller=new AbortController();
  let timer;
  try {
    const limit=new Promise((_,reject)=>{
      timer=setTimeout(()=>{controller.abort();reject(new Error('OCR 시간 초과'));},5000);
    });
    const boxes=await Promise.race([locate(canvas,controller.signal,request),limit]);
    result.words=measureWords(mask,w,h,boxes,width,request);
  } catch { result.ocrUnavailable=true; }
  finally {clearTimeout(timer);}
  result.ms=Math.round(performance.now()-start);
  return result;
}

const deg = 180/Math.PI;
const round1 = x => Math.round(x*10)/10;

// 빗면은 화면 수평선에 대한 긴 직선의 예각이다. 단순히 목표 각도 근처만 찾지 않는다.
function slope(ink,w,h) {
  const step = Math.max(1,Math.floor(w/650));
  const edges=[];
  for(let x=0;x<w;x+=step) for(let y=1;y<h;y++) {
    const p=y*w+x;
    if (ink[p] && !ink[p-w]) edges.push([x,y]);
    if(edges.length>20000) return null;
  }
  const scale=Math.max(2,w/500);
  const bins=new Int32Array(Math.ceil((2*w+h)/scale)+3);
  let best=0,angle=null;
  for(let d=-80;d<=80;d+=.25) {
    if(Math.abs(d)<5) continue;
    bins.fill(0);
    const sn=Math.sin(d/deg),cs=Math.cos(d/deg);
    for(const [x,y] of edges) bins[Math.floor((w+x*sn+y*cs)/scale)]++;
    let i=0;
    for(let k=1;k<bins.length;k++) if(bins[k]>bins[i]) i=k;
    if(bins[i]*step<.18*w) continue;
    let start=-1,last=-1;
    for(const [x,y] of edges) {
      if(Math.abs((w+x*sn+y*cs)/scale-i-.5)>.8) continue;
      if(start<0 || x-last>w*.012) start=x;
      last=x;
      if(x-start>best) {best=x-start;angle=d;}
    }
  }
  return best>w*.28 ? {value:Math.abs(angle),direction:angle>0?'오른쪽 위':'왼쪽 위'} : null;
}

// 흰 수소 원 내부의 닫힌 영역만 후보로 삼는다.
function roundHoles(ink,w,h) {
  const seen=ink.slice(), q=new Int32Array(ink.length),holes=[];
  for(let i=0;i<seen.length;i++) {
    if(seen[i]) continue;
    let n=1,l=w,r=0,t=h,b=0;
    seen[i]=1;q[0]=i;
    for(let j=0;j<n;j++) {
      const p=q[j], x=p%w,y=Math.floor(p/w);
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      for(const k of [p-w,p+w,x?p-1:-1,x+1<w?p+1:-1]) {
        if(seen[k]===0) {seen[k]=1;q[n++]=k;}
      }
    }
    const a=r-l+1,d=b-t+1;
    if(a>w*.024 && a<w*.18 && Math.abs(a/d-1)<.12 && Math.abs(n/(a*d)-Math.PI/4)<.06)
      holes.push({x:(l+r)/2,y:(t+b)/2,r:(a+d)/4});
  }
  return holes;
}

// 좌우 대칭인 H–O–H 모형. H 중심 사이의 수직 이등분선에서 어두운 산소 원을 찾는다.
function bond(ink,w,h) {
  const holes=roundHoles(ink,w,h);
  if (holes.length>20) return null;
  const found=[];
  for(const a of holes) for(const b of holes) {
    const dx=b.x-a.x, x=Math.round((a.x+b.x)/2), base=(a.y+b.y)/2;
    if(dx<a.r*3 || dx>a.r*18 || Math.abs(a.r/b.r-1)>.18 || Math.abs(a.y-b.y)>dx*.06) continue;
    for(let y=0;y<h;y++) {
      if(!ink[y*w+x]) continue;
      const top=y;
      while(y<h && ink[y*w+x]) y++;
      const radius=(y-top)/2,cy=Math.round((top+y-1)/2);
      if(radius<a.r*1.12 || radius>a.r*3.6 || Math.abs(cy-base)<radius) continue;
      let left=x,right=x;
      while(left>0 && ink[cy*w+left-1]) left--;
      while(right<w-1 && ink[cy*w+right+1]) right++;
      if(Math.abs(right-left+1-2*radius)>radius*.23 || Math.abs((left+right)/2-x)>radius*.2) continue;
      const cx=(left+right)/2;
      let good=0;
      for(let i=0;i<24;i++) {
        const rad=i*Math.PI/12;
        const at=f=>ink[Math.round(cy+f*radius*Math.sin(rad))*w+Math.round(cx+f*radius*Math.cos(rad))];
        if(at(.83) && !at(1.13)) good++;
      }
      if(good<18) continue;
      // 두 결합선이 실제로 이 원들을 잇는지 검사한다.
      if (![a,b].every(atom=>{
        const x=atom.x-cx,y=atom.y-cy,d=Math.hypot(x,y);
        let count=0;
        for(let i=1;i<=8;i++) {
          const f=(radius+(d-radius-atom.r)*i/9)/d;
          // 두 윤곽선으로 그려진 막대는 중심이 흰색일 수 있다.
          const span=Math.ceil(atom.r*.36);
          for(let offset=-span;offset<=span;offset++) {
            const row=Math.round(cy+y*f+x*offset/d);
            const col=Math.round(cx+x*f-y*offset/d);
            if(ink[row*w+col]) {count++; break;}
          }
        }
        return count>=5;
      })) continue;
      const angle=Math.abs(Math.atan2(a.y-cy,a.x-cx)-Math.atan2(b.y-cy,b.x-cx))*deg;
      found.push({value:Math.min(angle,360-angle),centers:[[a.x,a.y],[cx,cy],[b.x,b.y]]});
    }
  }
  return found.length===1 ? found[0] : null;
}

export function measureAngle(ink,w,h,request) {
  const targets=[...new Set([...request.matchAll(/(\d+(?:\.\d+)?)\s*°(?!\s*[CF])/gu)].map(m=>Number(m[1])))];
  if(!targets.length) return null;
  const kind=/경사면|빗면/u.test(request)?'빗면':/물 분자|물의 공|H₂O|H2O/u.test(request)?'결합각':null;
  const target=targets.length===1?targets[0]:null;
  const measured=target && kind ? (kind==='빗면'?slope:bond)(ink,w,h) : null;
  if(!measured) return {kind,target,status:'unavailable'};
  const error=round1(measured.value-target);
  return {...measured,kind,target,value:round1(measured.value),error,status:Math.abs(error)>3?'warn':'ok'};
}

// 실측 가능한 항목만 요약한다. 품질 검사가 생성 결과를 지우거나 재생성을 유발하지 않는다.
export function qualitySummary(report) {
  if(!report) return '그림 실측 불가';
  const {words,angle,width}=report;
  const parts=[];
  if(!words.length) parts.push('글자 높이 측정 불가');
  else {
    for(const kind of Object.keys(targets)) {
      const labels=words.filter(v=>v.kind===kind).sort((a,b)=>a.mm-b.mm);
      if(!labels.length) continue;
      const a=labels[0], b=labels.at(-1);
      const range=a.mm.toFixed(2)+(b.mm-a.mm>=.01?'~'+b.mm.toFixed(2):'')+' mm';
      const warnings=[];
      if(a.status==='small') warnings.push(a.text+' 작음');
      if(b.status==='large') warnings.push(b.text+' 큼');
      parts.push(kind+' '+range+(warnings.length?' ('+warnings.join('·')+')':''));
    }
  }
  if(angle) parts.push(angle.status==='unavailable'?'각도 측정 불가':
    angle.kind+' '+angle.value+'° (요청 '+angle.target+'°'+(angle.status==='warn'?', 오차 주의':'')+')');
  return '그림 실측 추정 · 폭 '+width+' mm 기준 · '+parts.join(' · ');
}
