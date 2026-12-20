// A helix encloses a row of narrow white loops. Measure their major axes
// from second moments so that no rotated copies of the raster are needed.
function loops(a,w,h,threshold,seen,queue){
  const cells=[]
  seen.fill(0)
  for(let i=0;i<a.length;i++){
    if(seen[i] || a[i]<threshold) continue
    let n=1,sx=0,sy=0,xx=0,xy=0,yy=0,edge=false
    queue[0]=i
    seen[i]=1
    for(let j=0;j<n;j++){
      const p=queue[j],x=p%w,y=(p/w)|0
      if(!x||!y||x===w-1||y===h-1) edge=true
      sx+=x;sy+=y;xx+=x*x;xy+=x*y;yy+=y*y
      for(let k=0;k<4;k++){
        const q=p+(k===0?1:k===1?-1:k===2?w:-w)
        if(!seen[q] && a[q]>=threshold){seen[q]=1;queue[n++]=q}
      }
    }
    if(edge||n<3) continue
    const x=sx/n,y=sy/n
    xx=xx/n-x*x;xy=xy/n-x*y;yy=yy/n-y*y
    const d=Math.hypot(xx-yy,2*xy)
    const len=Math.sqrt(8*(xx+yy+d)+1),width=Math.sqrt(Math.max(1,8*(xx+yy-d)+1))
    if(len>=4 && len>1.15*width) cells.push({x,y,len,width,angle:Math.atan2(-2*xy,yy-xx)/2})
  }
  return cells
}
function rows(cells){
  const found=[]
  for(const a of cells) for(const b of cells){
    let u=b.x-a.x,v=b.y-a.y
    if(Math.abs(u)>Math.abs(v)?u<=0:v<=0) continue
    let step=Math.hypot(u,v)
    if(step<2 || step>a.len*1.35 || step<a.width*.93 || Math.abs(a.len-b.len)>.33*a.len) continue
    u/=step;v/=step
    if(Math.abs(v*Math.cos(a.angle)-u*Math.sin(a.angle))>.31) continue
    const points=[a,b]
    let error=0
    for(let i=2;i<60;i++){
      let next,best=1
      for(const c of cells){
        const dx=c.x-a.x,dy=c.y-a.y
        const along=dx*u+dy*v-step*i, across=dx*v-dy*u
        const cost=(along/(.32*step+.3))**2+(across/(1+.09*step))**2+
          ((c.len-a.len)/(.41*a.len))**2+((c.width-a.width)/(1+.48*a.width))**2
        if(cost<best){next=c;best=cost}
      }
      if(!next) break
      points.push(next)
      error+=best
      u=next.x-a.x;v=next.y-a.y
      step=Math.hypot(u,v)/i
      u/=step*i;v/=step*i
    }
    if(points.length>=3) found.push({points,step,u,v,error})
  }
  return found
}
export function detect(a,w,h){
  const seen=new Uint8Array(a.length),queue=new Int32Array(a.length),res=[]
  const candidates=[165,110,210,65,145].flatMap(t=>rows(loops(a,w,h,t,seen,queue)))
  candidates.sort((a,b)=>b.points.length-a.points.length+a.error*.1-b.error*.1)
  for(const row of candidates){
    const {points,step,u,v}=row,n=points.length
    const x=points.reduce((s,p)=>s+p.x,0)/n,y=points.reduce((s,p)=>s+p.y,0)/n
    const len=points.reduce((s,p)=>s+p.len,0)/n
    if(n===3 && (step>len*.85 || len>step*3)) continue
    // Refine the axis with all centers to suppress pixel quantization.
    let dx=0,dy=0
    points.forEach((p,i)=>{dx+=(p.x-x)*(i-(n-1)/2);dy+=(p.y-y)*(i-(n-1)/2)})
    const norm=Math.hypot(dx,dy)
    let U=dx/norm,V=dy/norm
    if(Math.abs(U)<.032){U=0;V=1}
    if(Math.abs(V)<.032){V=0;U=1}
    function ink(t,r){
      const i=Math.round(x+t*U-r*V),j=Math.round(y+t*V+r*U)
      return i>=0&&i<w&&j>=0&&j<h&&a[i+j*w]<205
    }
    // Find both outer envelopes, including the asymmetric return stroke.
    const span=n*step, half=Math.floor(span*.4)
    function extent(sign){
      for(let r=Math.floor(len*.28);r<=len*2;r++){
        let count=0
        for(let t=-half;t<=half;t++) if(ink(t,r*sign)) count++
        if(count<=half*.12) return r-1
      }
      return Infinity
    }
    const lo=extent(-1),hi=extent(1),center=(hi-lo)/2,radius=(hi+lo)/2
    if(radius<len*.41||radius>len*1.85||radius<step*.53||span<radius*.9)continue
    // Follow the coil until only the central wire remains, then stop at
    // the first transverse support or gap in that wire.
    function end(sign){
      let t=Math.floor(span/2),limit=t+step*1.15+radius*.32
      for(;t<limit;t++){
        let side=false
        for(let r=Math.ceil(radius*.32);r<radius*.95;r++)
          if(ink(t*sign,center+r)||ink(t*sign,center-r)){side=true;break}
        if(!side) break
      }
      const base=t
      for(;t<base+radius*1.55;t++){
        let wire=false
        for(let r=-2;r<=2;r++)if(ink(t*sign,center+r))wire=true
        if(!wire||ink(t*sign,center+radius*.55)||ink(t*sign,center-radius*.55))break
      }
      return {t,lead:t-base}
    }
    const left=end(-1),right=end(1)
    const leadLength=(left.lead+right.lead)/2
    if(n===3 && (leadLength<1 || radius>len || radius>step*2))continue
    if(n===4 && (leadLength<.5 || radius>step*3))continue
    if(res.some(q=>Math.hypot(x-(q.x1+q.x2)/2,y-(q.y1+q.y2)/2)<Math.hypot(q.x2-q.x1,q.y2-q.y1)/2+q.radius))continue
    res.push({type:'spring',x1:x-left.t*U-center*V,y1:y-left.t*V+center*U,
      x2:x+right.t*U-center*V,y2:y+right.t*V+center*U,turns:n,radius,leadLength,
      confidence:Math.min(.98,.42+.055*n+.12*(leadLength>=1)-.25*row.error/n)})
  }
  return res
}
