// Work in raster coordinates throughout. A hub is a small isolated ink
// component, often hollow. Compare its concentric rim to both adjacent bands.
export function detect(a,w,h) {
  const ink=(x,y)=>{
    x=Math.round(x); y=Math.round(y)
    return x>=0&&x<w&&y>=0&&y<h ? 255-a[y*w+x] : 0
  }
  const angles=Array.from({length:48},(_,i)=>[Math.cos(i*Math.PI/24),Math.sin(i*Math.PI/24)])
  function ring(x,y,r,step){
    let sum=0,hits=0
    for(let i=0;i<48;i+=step){
      const [u,v]=angles[i]
      const sample=d=>ink(x+u*d,y+v*d)
      const peak=Math.max(sample(r),sample(r-.7),sample(r+.7))
      const bg=sample(r+Math.max(2.5,.19*r))
      const mid=sample(.6*r)
      if(peak>65&&peak-bg>35)hits++
      sum+=Math.min(180,peak)-.65*bg-.35*mid
    }
    return (sum/180*.6+hits*.4)*step/48
  }
  const candidates=[],seen=new Uint8Array(w*h),q=new Int32Array(w*h)
  for(let p=0;p<w*h;p++){
    if(seen[p]||a[p]>174)continue
    let l=p%w,t=(p/w)|0,b=t,r=l,n=1
    q[0]=p;seen[p]=1
    for(let j=0;j<n;j++){
      const k=q[j],x=k%w,y=(k/w)|0
      l=Math.min(x,l);r=Math.max(x,r);b=Math.max(y,b)
      for(let s=0;s<4;s++){
        const m=k+(s===0?-w:s===1?w:s===2?-1:1)
        if((s===2&&!x)||(s===3&&x===w-1)||seen[m]||!(a[m]<=174))continue
        q[n++]=m;seen[m]=1
      }
    }
    const d=(r-l+b-t+2)/2
    if(d<2||d>48||Math.abs(r-l-b+t)>.52*d||n<.23*d*d)continue
    const x=(l+r)/2,y=(t+b)/2
    let best=.39,rad=0
    for(let k=Math.max(6,Math.floor(d*1.25));k<=Math.min(4*d+4,w/4,h/4);k++){
      const score=ring(x,y,k,3)
      if(score>best){best=score;rad=k}
    }
    if(!rad)continue
    let fit
    best=.41
    for(let u=x-1;u<=x+1;u+=.5)for(let v=y-1;v<=y+1;v+=.5)
      for(let k=rad-1;k<=rad+1;k+=.5){
        const score=ring(u,v,k,1)
        if(score>best){best=score;fit={cx:u,cy:v,r:k,confidence:score}}
      }
    if(fit)candidates.push(fit)
  }
  // Merged hub and support strokes may defeat component segmentation.
  // Vote for diameters using opposing rim pixels and a central axle.
  const votes=new Map(),strong=candidates.filter(o=>o.confidence>.71)
  for(let y=6;y<h-6;y++)for(let x=1;x<w-12;x++){
    const i=y*w+x
    if(a[i]>202||a[i-1]<=a[i])continue
    const limit=Math.min(y+1,h-y,(w-x-1)/2,Math.min(w,h)/4)
    for(let r=8;r<=limit;r++){
      const j=i+r
      if(a[j]>240||(a[j+r]>178&&a[j+r-1]>155))continue
      const u=j-r*w,v=j+r*w
      if(!(a[u]<201||a[u+w]<201||a[u-w]<201)||
         !(a[v]<201||a[v+w]<201||a[v-w]<201))continue
      const cx=x+r
      if(strong.some(o=>Math.abs(o.cx-cx)<r*.55&&Math.abs(o.cy-y)<r*.55))continue
      const strength=ring(cx,y,r,3)
      if(strength<.53)continue
      const key=Math.floor(y/5)*w+Math.floor(cx/5)
      if(!votes.has(key)||votes.get(key).strength<strength)votes.set(key,{cx,y,r,strength})
    }
  }
  for(const {cx,y,r} of votes.values()){
      let best=.60,fit
      for(let dx=-1;dx<=1;dx++)for(let dy=-2;dy<=2;dy++)
        for(let k=r-1.5;k<=r+.5;k+=.5){
          const score=ring(cx+dx,y+dy,k,1)
          if(score>best){best=score;fit={cx:cx+dx,cy:y+dy,r:k,confidence:score}}
        }
      if(fit)candidates.push(fit)
  }
  // For outgoing unit vector (u,v), radius (s*v,-s*u) has cross
  // product s with it. Search small offsets for antialiased thin ropes.
  function rope({cx,cy,r},s,pin){
    let best=0,end=null
    const gap=Math.max(2.5,r*.17)
    for(let i=0;i<720;i++){
      const u=Math.cos(i*Math.PI/360),v=Math.sin(i*Math.PI/360)
      if(pin){
        const dx=pin.x-cx,dy=pin.y-cy
        if(s*(v*dx-u*dy)>.85*Math.hypot(dx,dy))continue
      }
      for(let off=-2;off<=2;off++){
        const x=cx+s*v*(r+off),y=cy-s*u*(r+off)
        let misses=0,score=0,last=0,wide=0
        for(let t=Math.max(3,r*.55);t<w+h;t++){
          const X=x+t*u,Y=y+t*v
          const center=ink(X,Y)
          const strength=Math.max(center,.75*ink(X+.85*v,Y-.85*u),.75*ink(X-.85*v,Y+.85*u))
          if(strength<48){
            if(++misses>=3)break
            continue
          }
          misses=0
          const side=Math.min(ink(X+gap*v,Y-gap*u),ink(X-gap*v,Y+gap*u))
          if(t>r*.95&&side>70){
            if(++wide>=2||side>130)break
          }else wide=0
          score+=Math.min(1,strength/135)-Math.min(.8,side/180)
          last=t
        }
        score-=Math.abs(off)*1.5
        if(last>1.55*r&&score>Math.max(5,r*.58,best)){
          best=score;end={x:x+last*u,y:y+last*v}
        }
      }
    }
    return end
  }
  // Locate the support by its parallel contours and light interior.
  function mount({cx,cy,r}){
    let best=.48,pin=null
    for(let i=0;i<180;i++){
      const u=Math.cos(i*Math.PI/90),v=Math.sin(i*Math.PI/90)
      for(let d=Math.max(2,r*.16);d<=r*.43;d+=.75){
        let score=0,n=0,last=0,gaps=0
        for(let t=.47*r;t<4*r;t++){
          const X=cx+t*u,Y=cy+t*v
          const edge=k=>Math.max(ink(X+k*v,Y-k*u),ink(X+(k+.6)*v,Y-(k+.6)*u),ink(X+(k-.6)*v,Y-(k-.6)*u))
          const pair=Math.min(edge(d),edge(-d)),mid=ink(X,Y)
          if(t>r*1.08&&(mid>95||pair<43)){
            if(mid>95||++gaps>1)break
          }else gaps=0
          score+=Math.min(1,pair/145)-Math.min(1,mid/120)
          n++;last=t
        }
        const quality=score/n*Math.min(1,n/r)
        if(last>r*1.09&&quality>best){
          best=quality
          let t=last+1
          // A round fastener extends beyond its first dark edge.
          if(ink(cx+t*u+v*d*1.45,cy+t*v-u*d*1.45)<65||
             ink(cx+t*u-v*d*1.45,cy+t*v+u*d*1.45)<65)t+=d*.55
          pin={x:cx+t*u,y:cy+t*v}
        }
      }
    }
    if(pin){
      pin.x=Math.max(0,Math.min(w-1,pin.x))
      pin.y=Math.max(0,Math.min(h-1,pin.y))
    }
    return pin
  }
  const result=[]
  for(const o of candidates.sort((a,b)=>b.confidence-a.confidence)){
    if(o.confidence<.64||result.some(p=>Math.hypot(p.cx-o.cx,p.cy-o.cy)<Math.max(p.r,o.r)))continue
    if(o.r<8)continue
    let hub=0
    for(const [u,v] of angles)hub+=ink(o.cx+u*o.r*.18,o.cy+v*o.r*.18)
    if(hub<48*30)continue
    const pin=mount(o)
    if(!pin&&o.confidence<.8)continue
    const left=rope(o,-1,pin),right=rope(o,1,pin)
    if(!left&&!right)continue
    const length=p=>p?Math.hypot(p.x-o.cx,p.y-o.cy):0
    if(Math.max(length(left),length(right))<(o.confidence<.7?3.6:2.5)*o.r)continue
    if(!pin&&Math.min(length(left),length(right))<2.35*o.r)continue
    if(left&&right){
      const span=Math.hypot(left.x-right.x,left.y-right.y)
      if(span<o.r)continue
      // A wheel rolling on a straight baseline has no wrapped string.
      const distance=Math.abs((left.x-o.cx)*(right.y-o.cy)-(left.y-o.cy)*(right.x-o.cx))/span
      if(Math.abs(distance-o.r)<.105*o.r&&span>Math.max(length(left),length(right)))continue
    }
    result.push({type:'pulley',...o,left,right,pin,mounted:!!pin})
  }
  return result
}
