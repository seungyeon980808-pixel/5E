// Enclosed light regions survive shared edges, attached strings and interior labels.
// Fit the ink around each region independently at several contrast levels.
export function detect(a,w,h) {
  const n=w*h, seen=new Uint8Array(n), queue=new Int32Array(n), hits=[]
  const min=Math.max(8,Math.min(18,Math.max(w,h)*.065),Math.max(w,h)*.029)
  const pixel=(x,y)=>x<0||x>=w||y<0||y>=h?255:a[y*w+x]
  function fit(x,y,X,Y,level) {
    const W=X-x+1,H=Y-y+1,m=Math.min(W,H),ratio=W/H
    if(m<min-3||ratio<.44||ratio>4.6)return
    const pad=Math.max(2,Math.round(m*.1))
    // Estimate the centerline from the darkest continuous row or column.
    function edge(u,v,len,vertical,dir){
      let best=256,pos=u,coverage=0
      for(let j=-1;j<=pad;j++){
        const b=u+j*dir
        let sum=0,count=0
        for(let t=1;t<len-1;t++){
          const z=vertical?pixel(b,v+t):pixel(v+t,b)
          sum+=z
          if(z<level+6)count++
        }
        if(sum/(len-2)<best){
          best=sum/(len-2);pos=b;coverage=count/(len-2)
        }
      }
      return [pos,best,coverage]
    }
    const sides=[edge(x,y,H,true,-1),edge(X,y,H,true,1),edge(y,x,W,false,-1),edge(Y,x,W,false,1)]
    const [l,r,t,b]=sides.map(e=>e[0])
    const cx=(x+X)/2,cy=(y+Y)/2
    const hist=new Uint32Array(256)
    let total=0
    for(let j=y+1;j<Y;j++)for(let i=x+1;i<X;i++){
      if(((i-cx)/W)**2+((j-cy)/H)**2<.215){hist[a[j*w+i]]++;total++}
    }
    let fill=0,k=total*.66
    while(fill<255&&(k-=hist[fill])>0)fill++
    const coverage=sides.reduce((s,e)=>s+e[2],0)/4
    const boxMin=Math.max(min,Math.min(21,Math.max(w,h)*.08))
    if(coverage>.91&&sides.every(e=>e[1]<fill-22&&e[2]>.76)){
      if(r-l<boxMin||b-t<boxMin)return
      let clean=0,count=0
      for(let i=0;i<24;i++){
        const u=Math.round(l+(r-l)*(i+.5)/24),v=Math.round(t+(b-t)*(i+.5)/24)
        for(const z of [pixel(u,t-pad),pixel(u,b+pad),pixel(l-pad,v),pixel(r+pad,v)]){
          if(z>175)clean++
          count++
        }
      }
      // A gap between a string and the floor often has both horizontal
      // edges continuing past its corners. A block resting on a floor has one.
      let extensions=0
      for(const s of [-1,1]){
        for(const yy of [t,b]){
          let ink=0
          for(let d=2;d<=pad+3;d++)if(pixel((s<0?l:r)+s*d,yy)<185)ink++
          if(ink>=pad)extensions++
        }
        for(const xx of [l,r]){
          let ink=0
          for(let d=2;d<=pad+3;d++)if(pixel(xx,(s<0?t:b)+s*d)<185)ink++
          if(ink>=pad)extensions++
        }
      }
      if(fill>248&&(ratio>2.35||ratio<.48)&&(extensions>=3||hist[255]>.92*total))return
      if(clean/count>.62&&extensions<6){
        hits.push({type:'rect',x:l,y:t,w:r-l,h:b-t,angle:0,fill,confidence:.6*coverage+.38*clean/count-.09*Math.max(0,extensions-2)})
      }
      return
    }
    if(ratio<.82||ratio>1.22||m+2<min)return
    const radius=(W+H)/4
    let best=Infinity,R=0,support=0,outer=0
    for(let d=-1;d<=pad;d+=.5){
      let sum=0,good=0,clear=0
      for(let i=0;i<64;i++){
        const u=Math.cos(i*Math.PI/32),v=Math.sin(i*Math.PI/32)
        const sample=s=>pixel(Math.round(cx+u*s),Math.round(cy+v*s))
        const z=sample(radius+d)
        sum+=z
        if(z<fill-28)good++
        if(sample(radius+d+pad+1)>180)clear++
      }
      if(sum<best){best=sum;R=radius+d;support=good/64;outer=clear/64}
    }
    // Concentric inner rims and hubs are typical of pulley wheels.
    let inner=0,dark=0
    for(let v=y;v<=Y;v++)for(let u=x;u<=X;u++){
      if((u-cx)**2+(v-cy)**2<.7*R*R){
        inner++
        if(a[v*w+u]<fill-70)dark++
      }
    }
    if(fill>240&&(dark>.14*inner||R<Math.min(9,Math.max(w,h)*.045)))return
    if(support>.78&&outer>.69&&best/64<fill-42){
      hits.push({type:'circle',cx,cy,r:R,fill,confidence:.6*support+.38*outer})
    }
  }
  for(const level of [210,166,112,235]){
    seen.fill(0)
    for(let p=0;p<n;p++){
      if(seen[p]||a[p]<level)continue
      let x=w,y=h,X=0,Y=0,end=1
      queue[0]=p;seen[p]=1
      for(let j=0;j<end;j++){
        const q=queue[j],u=q%w,v=(q/w)|0
        if(u<x)x=u
        if(u>X)X=u
        if(v<y)y=v
        if(v>Y)Y=v
        if(v>0&&!seen[q-w]&&a[q-w]>=level){seen[q-w]=1;queue[end++]=q-w}
        if(v<h-1&&!seen[q+w]&&a[q+w]>=level){seen[q+w]=1;queue[end++]=q+w}
        if(u>0&&!seen[q-1]&&a[q-1]>=level){seen[q-1]=1;queue[end++]=q-1}
        if(u<w-1&&!seen[q+1]&&a[q+1]>=level){seen[q+1]=1;queue[end++]=q+1}
      }
      if(x&&y&&X<w-1&&Y<h-1&&end>.4*(X-x+1)*(Y-y+1))fit(x,y,X,Y,level)
    }
  }
  const out=[]
  const bounds=o=>o.type==='rect'?[o.x,o.y,o.w,o.h]:[o.cx-o.r,o.cy-o.r,2*o.r,2*o.r]
  for(const hit of hits.sort((a,b)=>b.confidence-a.confidence)){
    const [x,y,W,H]=bounds(hit)
    if(!out.some(o=>{
      const [u,v,U,V]=bounds(o)
      return Math.abs(x+W/2-u-U/2)<.25*W&&Math.abs(y+H/2-v-V/2)<.25*H&&Math.abs(U-W)<.45*W&&Math.abs(V-H)<.45*H
    }))out.push(hit)
  }
  return out
}
