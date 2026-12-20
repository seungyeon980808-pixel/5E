// Pixel centres are sampled in a frame tangent to each candidate support.
// Positive normal distance points down the page.
export function detect(a,w,h) {
  const size=Math.max(w,h), min=Math.max(25,size*.078), short=Math.max(14,min*.54)
  const xs=[],ys=[], lines=[],boxes=[]
  for(let y=0,p=0;y<h;y++) for(let x=0;x<w;x++,p++){
    if(a[p]<170 && (x===0||y===0||x===w-1||y===h-1||
      a[p-1]>175||a[p+1]>175||a[p-w]>175||a[p+w]>175)){
      xs.push(x);ys.push(y)
    }
  }
  const span=Math.ceil(Math.hypot(w,h))+3
  const hist=new Int32Array(2*span+2), peaks=[]
  for(let k=-170;k<=170;k++){
    if(Math.abs(k)<10) continue
    const t=k*Math.PI/360,c=Math.cos(t),s=Math.sin(t)
    hist.fill(0)
    for(let j=0;j<xs.length;j++) hist[(span+.5+c*ys[j]-s*xs[j])|0]++
    for(let i=1;i<hist.length-1;i++){
      const n=hist[i]
      if(n>=short*.55 && n>=hist[i-1] && n>hist[i+1])
        peaks.push({t,r:i-span,n})
    }
  }
  peaks.sort((a,b)=>b.n-a.n)
  const tried=[]
  function pixel(x,y){
    return x>=0&&x<w&&y>=0&&y<h?a[(y|0)*w+(x|0)]:255
  }
  for(const peak of peaks){
    const {t,r}=peak,c=Math.cos(t),s=Math.sin(t)
    const mid=r-w*(-s)*.5-h*c*.5
    if(tried.some(q=>Math.abs(q.t-t)<.019&&Math.abs(q.mid-mid)<2.8)) continue
    tried.push({t,mid})
    if(tried.length>100) break
    let start,last,count,U,V,UU,UV
    const end=Math.ceil(w*c+Math.max(0,h*s))+3
    for(let u=Math.floor(Math.min(0,h*s));u<=end;u++){
      const x=c*u-s*r+.5,y=s*u+c*r+.5
      let mass=0,v=0
      for(let j=-2;j<=2;j++){
        const weight=Math.max(0,215-pixel(x-s*j,y+c*j))
        mass+=weight;v+=weight*j
      }
      if(mass>65 && (pixel(x-4*s,y+4*c)>175||pixel(x+4*s,y-4*c)>175)){
        if(start===undefined){start=u;count=U=V=UU=UV=0}
        last=u;count++;U+=u;V+=v/mass;UU+=u*u;UV+=u*v/mass
      }
      if(start===undefined || (u-last<4&&u<end)) continue
      const len=last-start
      if(len>=short && count>.89*len){
        const slope=(UV-U*V/count)/(UU-U*U/count)
        const angle=t+Math.atan(slope),b=r+V/count-slope*U/count
        const x1=c*start-s*(b+slope*start),y1=s*start+c*(b+slope*start)
        const x2=c*last-s*(b+slope*last),y2=s*last+c*(b+slope*last)
        if(Math.abs(Math.sin(2*angle))>.14 && Math.abs(slope)<.035){
          // Require ink on the fitted centreline, not just somewhere in the search band.
          let hits=0
          for(let j=0;j<=len;j++){
            const x=x1+j*(x2-x1)/len+.5,y=y1+j*(y2-y1)/len+.5
            if(pixel(x,y)<198) hits++
          }
          if(hits>.76*len) lines.push({x1,y1,x2,y2,angle,len})
        }
      }
      start=undefined
    }
  }
  const unique=[]
  for(const l of lines.sort((a,b)=>b.len-a.len)){
    const c=Math.cos(l.angle),s=Math.sin(l.angle)
    if(unique.some(q=>{
      const dx=q.x1-l.x1,dy=q.y1-l.y1,u=dx*c+dy*s
      return Math.abs(q.angle-l.angle)<.095 && u<l.len*.3&&u+q.len>l.len*.7 &&
        Math.abs(dy*c-dx*s+(l.len*.5-u)*Math.sin(q.angle-l.angle))<4
    })) continue
    unique.push(l)
  }
  for(const l of unique){
    if(l.len<min*1.55) continue
    const {x1,y1,angle,len}=l,c=Math.cos(angle),s=Math.sin(angle)
    function sample(u,v){
      return pixel(x1+c*u+s*v+.5,y1+s*u-c*v+.5)
    }
    const sides=[]
    for(let u=-2;u<=len+2;u++){
      let top=0,n=0,score=0
      for(let v=3;v<Math.min(size*.35,len*.95);v++){
        const ink=Math.min(sample(u,v),sample(u-1,v),sample(u+1,v))
        if(ink<204){
          top=v;n++;score+=255-sample(u,v)
        }else if(v-Math.max(2,top)>=3) break
      }
      if(top<Math.max(10,size*.018)||n<top*.79) continue
      const prev=sides.at(-1)
      if(prev&&u-prev.end<=2){
        prev.end=u
        if(score>prev.score) Object.assign(prev,{u,top,score})
      }else sides.push({u,end:u,top,score})
    }
    for(let i=0;i<sides.length;i++) for(let j=i+1;j<sides.length;j++){
      const left=sides[i],right=sides[j],width=right.u-left.u
      const height=Math.min(left.top,right.top)
      if(Math.min(width,height)<Math.max(15,size*.034)||width<height*.57||width>height*2.45||Math.abs(left.top-right.top)>height*.22+3) continue
      let best=0,H=0
      for(let v=height-3;v<=height+2;v++){
        let score=0
        for(let u=left.u+2;u<=right.u-2;u++)
          if(sample(u,v)<204 && sample(u,v+4)>155)score++
        if(score>best){best=score;H=v}
      }
      if(best<(width-3)*.72||H<12)continue
      const u=(left.u+right.u)/2,cx=x1+c*u+s*H/2,cy=y1+s*u-c*H/2
      if(boxes.some(b=>Math.hypot(b.x+b.w/2-cx,b.y+b.h/2-cy)<.4*width))continue
      const fills=[]
      for(let x=left.u+3;x<right.u-2;x+=2)
        for(let y=3;y<H-2;y+=2)fills.push(sample(x,y))
      fills.sort((a,b)=>a-b)
      boxes.push({type:'rect',x:cx-width/2,y:cy-H/2,w:width,h:H,angle:angle*180/Math.PI,
        fill:fills[Math.floor(fills.length*.65)]??255,confidence:.82+.15*best/(width-3)})
      l.support=true
      break
    }
  }
  const out=[...boxes]
  for(const l of unique){
    const {x1,y1,x2,y2,len,angle}=l
    // A detected block already draws its outline. Keep strings that meet a
    // side, but discard short strokes contained inside the rotated footprint.
    if(!l.support && boxes.some(b=>{
      const t=b.angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t)
      const x=(x1+x2-b.w)/2-b.x,y=(y1+y2-b.h)/2-b.y
      return Math.abs(x*c+y*s)<b.w/2+3 && Math.abs(y*c-x*s)<b.h/2+3 &&
        len<Math.max(b.w,b.h)*1.25
    })) continue
    // A short string should touch a side of a block near mid-height.
    const parallel=boxes.some(b=>{
      const t=b.angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t)
      if(Math.abs(t-angle)>.065) return false
      const dx=x1-b.x-b.w/2,dy=y1-b.y-b.h/2
      const along=dx*c+dy*s
      return Math.abs(dy*c-dx*s)<b.h*.2 &&
        Math.min(Math.abs(along-b.w/2),Math.abs(along+len+b.w/2))<Math.max(5,b.w*.13)
    })
    if(!l.support&&!parallel&&len<min*2.25) continue
    const clampX=x=>Math.max(0,Math.min(w-1,x))
    const clampY=y=>Math.max(0,Math.min(h-1,y))
    out.push({type:'line',x1:clampX(x1),y1:clampY(y1),x2:clampX(x2),y2:clampY(y2),dashed:false,confidence:l.support ? .98 : parallel ? .86 : Math.min(.91,.59+len/size*.5)})
  }
  return out
}
