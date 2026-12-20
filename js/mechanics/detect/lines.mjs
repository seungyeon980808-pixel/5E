// Scan in axis coordinates (u along the line, v across it).
export function detect(a, w, h) {
  if (!a || !Number.isSafeInteger(w) || !Number.isSafeInteger(h) ||
      w <= 0 || h <= 0 || a.length !== w*h) return []
  const result = []
  const scale = Math.max(0.55, Math.min(3, Math.sqrt(w*h)/360))
  const minimum = Math.max(14, Math.round(Math.max(34*scale, Math.min(33, .12*Math.min(w,h)))))
  const radius = Math.ceil(4*scale)
  for (const vertical of [false,true]) {
    const n = vertical ? h : w, m = vertical ? w : h
    const du = vertical ? w : 1, dv = vertical ? 1 : w
    const dark = (u,v) => v>=0 && v<m && a[u*du+v*dv]<190
    const candidates = []
    for (let v=0; v<m; v++) {
      const starts=[], ends=[]
      for (let u=0; u<n;) {
        if (!dark(u,v)) { u++; continue }
        starts.push(u++)
        while (u<n && dark(u,v)) u++
        ends.push(u-1)
      }
      // Allow an isolated pale pixel in a solid stroke.
      for (let i=0; i<starts.length; i++) {
        const l=starts[i]
        while (starts[i+1]===ends[i]+2 && ends[i]-l>=3 && ends[i+1]>starts[i+1]) i++
        const r=ends[i]
        if (r-l+1>=minimum) candidates.push({l,r,v,dashed:false})
      }
      // Repeated marks need both a stable pitch and a stable ink length.
      for (let i=0; i+3<starts.length; i++) {
        const l=starts[i], size=ends[i]-l+1, pitch=starts[i+1]-l
        if (pitch<3 || pitch>30*scale || size>pitch*.85 || size<pitch*.16) continue
        let j=i+1
        while (j<starts.length && Math.abs(starts[j]-starts[j-1]-pitch)<=Math.max(1,pitch*.2)
          && Math.abs(ends[j]-starts[j]+1-size)<=Math.max(1,size*.35)) j++
        if (j-i>=4 && ends[j-1]-l>=minimum) {
          candidates.push({l,r:ends[j-1],v,dashed:true})
          i=j-1
        }
      }
    }
    candidates.sort((a,b)=>(b.r-b.l)-(a.r-a.l))
    const accepted=[]
    const centers=new Uint32Array(4*radius+5)
    for (const {l,r,v,dashed} of candidates) {
      const len=r-l+1
      if (accepted.some(s=>Math.abs(s.c-v)<=s.pad && Math.min(s.r,r)-Math.max(s.l,l)+1>.72*len)) continue
      // Locate the center from the two stroke edges, ignoring junctions.
      centers.fill(0)
      let count=0, thin=0, offset=0, width=0, contrast=0
      for (let u=l; u<=r; u++) {
        if (!dark(u,v)) continue
        count++
        let lo=v, hi=v
        while (v-lo<=radius && dark(u,lo-1)) lo--
        while (hi-v<=radius && dark(u,hi+1)) hi++
        if (hi-lo>radius) continue
        thin++
        centers[hi+lo-2*v+2*radius+2]++
        offset+=(hi+lo)/2-v
        width+=hi-lo+1
        contrast+=255-a[u*du+Math.round((hi+lo)/2)*dv]
      }
      if (!count || thin<count*(len < minimum*1.5 ? .69 : .45) || (!dashed && count<len*.92)) continue
      // Tangents to arcs also generate long runs. Require a stable
      // midpoint across the stroke, allowing half-pixel rasterization.
      let stable=0, center=offset/thin
      for (let k=1; k<centers.length-1; k++) {
        const hits=centers[k-1]+centers[k]+centers[k+1]
        const delta=(k-2*radius-2)/2
        if (hits>stable || (hits===stable && Math.abs(delta-offset/thin)<Math.abs(center-offset/thin))) {
          stable=hits
          center=delta
        }
      }
      if (stable<thin*.86) continue
      const thickness=width/thin
      let c=v
      if (len<thickness*10 || contrast/thin<80) continue
      let aligned=0
      for (let row=Math.floor(v+center); row<=Math.ceil(v+center); row++) {
        let support=0
        for (let u=l; u<=r; u++) if (dark(u,row)) support++
        if (support>aligned) {
          aligned=support
          c=row
        }
      }
      if (aligned<count*.91) continue

      // A filled arrowhead widens symmetrically behind the point. A
      // perpendicular attachment instead has an abrupt, narrow crossing.
      function arrow(tip,dir) {
        const span=Math.min(Math.floor(len*.46),Math.ceil(32*scale))
        const edge=Math.ceil(thickness/2)
        let run=0, peak=0, start=0
        for (let i=0; i<span; i++) {
          const u=tip+dir*i
          let d=0
          while (d<=radius*2 && dark(u,c-d) && dark(u,c+d)) d++
          if (d<=edge || d>radius*2) {run=peak=0;continue}
          if (!run) start=d
          run++
          peak=Math.max(peak,d)
          if (run>=Math.max(4,Math.ceil(5*scale)) && peak>=edge+2 && peak>start) return true
        }
        return false
      }
      if (!dashed && (arrow(l,1)||arrow(r,-1))) continue
      accepted.push({l,r,c,pad:Math.max(1,Math.ceil(thickness*.6))})
      const confidence=Math.min(.99,.2+.34*thin/count+.24*Math.min(1,len/(minimum*2.5))
        +.22*Math.min(1,contrast/thin/180))
      result.push({type:'line',x1:vertical?c:l,y1:vertical?l:c,
        x2:vertical?c:r,y2:vertical?r:c,dashed,confidence})
    }
  }
  return result
}
