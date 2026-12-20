// Local, conservative detector for upright load diagrams. No filename, plan or exam metadata.
export function recognize(a,w,h){
 if(a.length!==w*h||Math.min(w,h)<50)return null;
 const {min,max,abs,round,floor}=Math,unit=min(w,h),tol=max(1,round(unit*.005))
 const ink=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&a[y*w+x]<190
 const runs=[]
 for(let y=0;y<h;y++){
  for(let x=0;x<w;){
   if(!ink(x,y)){x++;continue}
   const l=x;while(ink(x,y))x++
   if(x-l>=unit*.115)runs.push({l,r:x-1,y,width:x-l})
  }
 }
 const rows=runs.filter((v,i)=>!runs.slice(max(0,i-8),i).some(p=>v.y-p.y<=1&&abs(v.l-p.l)+abs(v.r-p.r)<=tol*4))
 const has=(x,y,vertical)=>{for(let i=-tol;i<=tol;i++)if(ink(x+(vertical?i:0),y+(vertical?0:i)))return true;return false}
 function coverage(x,y,end,vert=true){
  let n=0,count=0
  for(let i=vert?y:x;i<=end;i++){n++;if(has(vert?x:i,vert?i:y,vert))count++}
  return count/max(n,1)
 }
 const boxes=[]
 for(const {l,r,y,width} of rows){
  if(width>unit*.53)continue
  for(const q of rows){
   const d=q.y-y
   if(d<width*.42||d>width*1.7||q.l>l+tol||q.r<r-tol)continue
   if(coverage(l,y,q.y)<.95||coverage(r,y,q.y)<.95)continue
   const cx=round((l+r)/2)
   if(!boxes.some(b=>abs(b.cx-cx)<tol*3&&abs(b.y-y)<tol*3))boxes.push({l,r,cx,y,b:q.y,width})
   break
  }
 }
 if(boxes.length<2||boxes.length>4)return null
 const bars=rows.filter(r=>r.width>w*.54)
 const top=bars.find(r=>r.y<boxes[0].y-unit*.13)
 const lower=bars.filter(r=>r.y>=boxes.at(-1).b-tol*2).at(-1)
 const path=[],evidence=[]
 const scale=min(138/w,74/h),X=x=>(x-w/2)*scale,Y=y=>(y-h/2)*scale
 const thick=max(.14,min(.52,unit*.005*scale))
 function add(type,name,param){path.push({type,name,id:'obj_'+path.length,order:path.length,layerId:1,locked:false,positionLocked:false,strokeWidth:thick,strokeLevel:42,rotation:0,...param})}
 const segment=(name,x,y,r,b,dashed=false)=>add('line',name,{p1:{x:X(x),y:Y(y)},p2:{x:X(r),y:Y(b)},lineMode:dashed?'dashed':'solid',lineStyle:dashed?'dashed':'solid',arrowHead:'none',dashLength:dashed?1:0,dashGap:dashed?.7:0})
 const rect=(name,x,y,r,b,tone=255)=>add('rect',name,{x:X(x),y:Y(y),w:(r-x)*scale,h:(b-y)*scale,fillLevel:tone,fillNone:false,fillStyle:'solid'})
 function ground(){
  if(!lower)return
  let end=lower.y,shade=0
  for(let y=lower.y+tol;y<h;y++){
   let v=0,n=0
   for(let x=lower.l;x<lower.r;x+=3){if(a[y*w+x]>205&&a[y*w+x]<250)v++;n++}
   if(v/n>.38){end=y;shade=a[y*w+round(lower.l+lower.width*.1)]}
   else if(end>lower.y)break
  }
  if(end-lower.y>tol*3){rect('바닥 면',lower.l,lower.y,lower.r,end,max(214,min(244,shade)));Object.assign(path.at(-1),{strokeWidth:.01,strokeLevel:230})}
  segment('수평면',lower.l,lower.y,lower.r,lower.y)
 }
 const sorted=[...boxes].sort((a,b)=>a.cx-b.cx)
 const left=sorted[0],right=sorted.at(-1)
 const aligned=abs(left.cx-right.cx)<unit*.025
 if(!aligned&&top){
  const A=boxes.find(b=>abs(b.cx-left.cx)<tol*3)
  const B=boxes.find(b=>abs(b.cx-right.cx)<tol*3)
  const r=(B.cx-A.cx)/2,cx=(B.cx+A.cx)/2
  if(r<unit*.055||r>unit*.24||boxes.some(b=>min(abs(b.cx-A.cx),abs(b.cx-B.cx))>3*tol))return null
  let best=0,cy=0
  for(let y=round(top.y+r);y<top.y+1.85*r;y++){
   let score=0
   for(let i=0;i<72;i++){
    const t=i*Math.PI/36
    for(const ratio of [1,.765]){
     for(let j=-tol*2;j<=tol*2;j++){
      if(ink(round(cx+(r*ratio+j)*Math.cos(t)),round(y+(r*ratio+j)*Math.sin(t)))){score++;break}
     }
    }
   }
   if(score>best){cy=y;best=score}
  }
  if(best<110||[A,B].some(b=>b.y<=cy||coverage(b.cx,cy,b.y)<.88))return null
  evidence.push('동심원 일치 '+round(best/144*100)+'% · 반지름 '+r.toFixed(1)+' px')
  const roof=min(top.y,cy-1.03*r)
  segment('천장',top.l,roof,top.r,roof)
  add('apparatus','실 내장 도르래',{kind:'pulley',variant:'ropeCeiling',x:X(cx-r),y:Y(cy-r),w:2*r*scale,h:2*r*scale,lockAspect:true,rope:{pin:{x:0,y:(roof-cy)/r},left:{x:-1,y:(A.y-cy)/r},right:{x:1,y:(B.y-cy)/r}}})
  for(const c of boxes.filter(b=>b!==A&&b!==B)){
   const b=abs(A.cx-c.cx)<abs(B.cx-c.cx)?A:B
   const span=c.y-b.b
   if(span<unit*.12)return null
   const lines=[]
   for(let y=b.b+tol*2;y<c.y-tol*2;y++){
    let lo=w,hi=0
    for(let x=round(b.cx-b.width*.28);x<=b.cx+b.width*.28;x++)if(ink(x,y)){lo=min(lo,x);hi=max(hi,x)}
    if(lo<b.cx-b.width*.14&&hi>b.cx+b.width*.16)lines.push({y,width:hi-lo})
   }
   if(lines.length<span*.10)return null
   const start=lines[0].y,end=lines.at(-1).y
   const radius=lines.map(q=>q.width).sort((a,b)=>a-b)[floor(lines.length*.85)]/2
   const peaks=[]
   for(let x=round(b.cx+radius*.61);x<=b.cx+radius;x++){
    let count=0,on=false
    for(let y=start;y<=end;y++){
     const dark=ink(x,y)
     if(dark&&!on)count++
     on=dark
    }
    peaks.push(count)
   }
   const turns=peaks.sort((a,b)=>a-b)[floor(peaks.length*.5)]
   if(!(turns>=2&&turns<=40))return null
   evidence.push('코일 구간 '+(end-start)+' px · 감은 수 '+turns+'회 추정')
   add('spring','용수철',{p1:{x:X(b.cx),y:Y(b.b)},p2:{x:X(c.cx),y:Y(c.y)},turns,radius:radius*scale,leadLength:(span-end+start)*scale/2,springStyle:'helix',labelShow:false})
  }
 }else if(aligned&&boxes.length===2&&!top&&lower&&abs(lower.y-boxes[1].b)<3*tol){
  const [a,b]=boxes
  if(a.y>h*.48||abs(a.width-b.width)>a.width*.32)return null
  if(b.y>a.b+tol*2){
   const fraction=coverage(a.cx,a.b,b.y)
   if(fraction<.2)return null
   segment('연결선',a.cx,a.b,b.cx,b.y,fraction<.92)
  }
 }else return null
 ground()
 for(const b of boxes)rect('물체',b.l,b.y,b.r,b.b)
 evidence.push('닫힌 사각형 '+boxes.length+'개')
 return {objects:path,evidence,boxes}
}
