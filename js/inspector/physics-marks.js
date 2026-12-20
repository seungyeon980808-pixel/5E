import { markFontPicker } from '../mark-typography.js?v=1.7.0-four-session-integration';
/** 물리 표시 속성: 선택은 읽기 전용, 사용자 확정은 단일 undo 작업. */
export const isPhysicsVector = o => o?.type === 'line' && ['arrow','middleArrow','midInward','wavyArrow'].includes(o.lineMode || (o.lineStyle === 'arrow' ? 'arrow' : ''));
const clone = o => JSON.parse(JSON.stringify(o));
const isArc = o => o?.type === 'anglearc';
export function buildPhysicsMarksInspector(state, angles = {}) {
  const el = document.createElement('section');
  el.className = 'insp-section'; el.dataset.physicsInspector = '2'; el.dataset.liteSection = 'line';
  const title = document.createElement('strong');
  title.style.cssText='display:block;margin:8px 0;font-size:13px';
  el.append(title);
  const controls = [];
  let currentId = null;
  const defaults = o => isArc(o) ? {arcVersion:2,arcMode:'normal',arcCount:1,arcGap:1,arcLabelPos:'outside',arcLabelX:0,arcLabelY:0,arcLeaderBend:2,arcHeads:'none',arcMeasure:false,labelSize:3.4,markFont:o.arcVersion === 2 ? 'hwp' : 'legacy'} : {vectorVersion:2,vectorLabelPos:'above',vectorLabelX:0,vectorLabelY:0,vectorSymbol:false,vectorDot:false,labelSize:3.4};
  function commit(apply, geometry = false) {
    const s = state.get(), o = s.objects.find(v => v.id === currentId);
    if (s.selectedIds?.length !== 1 || s.selectedIds[0] !== currentId || !o || o.locked || (geometry && o.positionLocked) || !(isArc(o)||isPhysicsVector(o))) return;
    const next = clone(o);
    for (const [key,value] of Object.entries(defaults(o))) if (next[key] === undefined) next[key] = value;
    next[isArc(o)?'arcVersion':'vectorVersion'] = 2;
    apply(next);
    if (JSON.stringify(o) === JSON.stringify(next)) return;
    const snap = clone(s.objects);
    state.update(d => { const target = d.objects.find(v=>v.id===o.id); if(!target || target.locked)return; Object.assign(target,next); d.undoStack.push(snap);d.redoStack=[]; });
  }
  function bind(input, key, read, write, applies, geometry, min, max) {
    input.dataset.physicsField = key;
    input.addEventListener('change', e => {
      e.stopImmediatePropagation();
      let value = input.type === 'checkbox' ? input.checked : input.value;
      if(input.type === 'number') { if(value.trim()==='' || !Number.isFinite(Number(value)))return; value=Number(value); if(min!=null&&value<min || max!=null&&value>max)return; }
      commit(o=>{if(applies(o))write(o,value);},geometry);
    }, true);
    controls.push({input,read,applies,geometry});
  }
  function field(key,label,{values,type='number',fallback='',read=o=>o[key]??fallback,write=(o,v)=>{o[key]=v;},applies=()=>true,geometry=false,min,max}={}) {
    const row=document.createElement('label');row.className='insp-row';row.dataset.liteControl='dimension';
    const caption=document.createElement('span');caption.className='insp-field-label';caption.textContent=label;
    const input=document.createElement(values?'select':'input'); input.className='insp-input';
    if(values)for(const [v,t] of values)input.add(new Option(t,v)); else {input.type=type;if(type==='number'){input.step='0.1';if(min!=null)input.min=min;if(max!=null)input.max=max;}}
    row.style.cssText='display:grid;grid-template-columns:105px minmax(0,1fr);align-items:center;gap:4px;margin:4px 0';
    input.style.cssText=type==='checkbox' ? 'width:15px;height:15px;justify-self:start' : 'width:100%;min-width:0;box-sizing:border-box';
    bind(input,key,read,write,applies,geometry,min,max);row.append(caption,input);el.append(row);
    controls[controls.length-1].row=row;
  }
  function button(key,label,apply,applies,geometry=true) {
    const input=document.createElement('button');input.type='button';input.textContent=label;input.dataset.physicsField=key;input.dataset.liteControl='dimension';
    input.style.cssText='border:1px solid var(--border);border-radius:6px;padding:5px 9px;margin:3px 5px 5px 0;background:var(--bg-input);color:inherit;cursor:pointer;font-size:12px';
    input.addEventListener('click',()=>commit(o=>{if(applies(o))apply(o);},geometry));el.append(input);controls.push({input,applies,geometry,row:input});
  }
  const choices = a=>a.map(s=>s.split(':'));
  const detach=o=>{o.dimAnchor1=null;o.dimAnchor2=null;};
  const length=o=>Math.hypot(o.p2.x-o.p1.x,o.p2.y-o.p1.y);
  const reversed=o=>o.arrowVariant==='left'||(!o.arrowVariant&&o.arrowHead==='start');
  const tail=o=>reversed(o)?o.p2:o.p1;
  const angle=o=>{
    const a=tail(o), b=reversed(o)?o.p1:o.p2;
    return Math.atan2(a.y-b.y,b.x-a.x)*180/Math.PI;
  };
  const geometry=(o,l,a)=>{
    const r=a*Math.PI/180, start=tail(o), n=reversed(o)?1:2;
    o['p'+n]={...o['p'+n],x:start.x+l*Math.cos(r),y:start.y-l*Math.sin(r)};
    o['dimAnchor'+n]=null;
  };
  field('lineMode','화살표 종류',{values:choices(['arrow:끝 화살표','middleArrow:가운데 화살표','midInward:마주 보는 화살표','wavyArrow:물결 화살표']),applies:isPhysicsVector});
  field('arrowVariant','화살촉 위치',{applies:o=>isPhysicsVector(o)&&!['middleArrow','midInward'].includes(o.lineMode),
    values:choices(['right:끝점','left:시작점','both:양쪽']),
    read:o=>o.arrowVariant ?? ({start:'left',both:'both'}[o.arrowHead] || 'right'),
    write(o,v){o.arrowVariant=v;o.arrowHead={left:'start',right:'end',both:'both'}[v];}});
  field('length','길이 (mm)',{applies:isPhysicsVector,read:length,write:(o,v)=>geometry(o,v,angle(o)),geometry:true,min:0});
  field('angle','각도 (°)',{applies:isPhysicsVector,read:angle,write:(o,v)=>geometry(o,length(o),v),geometry:true});
  for(const axis of ['x','y'])field('p1.'+axis,'작용점 '+axis+' (mm)',{applies:isPhysicsVector,geometry:true,read:o=>axis==='y'?-tail(o).y:tail(o).x,write(o,v){const value=axis==='y'?-v:v;const delta=value-tail(o)[axis];o.p1={...o.p1,[axis]:o.p1[axis]+delta};o.p2={...o.p2,[axis]:o.p2[axis]+delta};detach(o);}});
  button('vectorReverse','방향 반전',o=>{
    [o.p1,o.p2]=[o.p2,o.p1];
    [o.dimAnchor1,o.dimAnchor2]=[o.dimAnchor2??null,o.dimAnchor1??null];
  },isPhysicsVector);
  button('detachAnchors','앵커 해제',detach,isPhysicsVector);
  field('vectorLabelPos','문자 위치',{applies:isPhysicsVector,values:choices(['above:위','below:아래','left:왼쪽','right:오른쪽','start:시작점','end:끝점','free:자유'])});
  for(const key of ['vectorLabelX','vectorLabelY'])field(key,'문자 추가 '+key.slice(-1)+' (mm)',{applies:isPhysicsVector});
  for(const [key,label] of [['labelShow','문자 표시'],['vectorSymbol','벡터 기호'],['vectorDot','작용점 표시']])field(key,label,{applies:isPhysicsVector,type:'checkbox'});
  field('arcMode','각도 종류',{applies:isArc,values:choices(['normal:일반각','small:작은 각','rotation:회전각','equal:등각']),write(o,v){o.arcMode=v;o.arcCount=v==='equal'?2:1;o.arcLabelPos=v==='small'?'leader':'outside';o.arcHeads=v==='rotation'?'end':'none';}});
  field('arcCount','호 개수',{applies:isArc,values:choices(['1:1','2:2','3:3']),write:(o,v)=>{o.arcCount=Number(v);}});
  field('arcGap','호 간격 (mm)',{applies:isArc,min:0});
  button('arcExterior','외각 / 내각',o=>{const s=o.sweepAngle??0;o.sweepAngle=(s<0?1:-1)*(360-Math.min(360,Math.abs(s)));},isArc);
  button('arcReverse','방향 반전',o=>{o.startAngle=((o.startAngle??0)+(o.sweepAngle??0))%360;o.sweepAngle=-(o.sweepAngle??0);},isArc);
  field('arcLabelPos','문자 위치',{applies:isArc,values:choices(['inside:호 안쪽','outside:호 바깥','leader:지시선'])});
  for(const key of ['arcLabelX','arcLabelY'])field(key,'문자 추가 '+key.slice(-1)+' (mm)',{applies:isArc});
  field('arcLeaderBend','지시선 휨 (mm)',{applies:isArc});
  field('arcHeads','화살촉',{applies:isArc,values:choices(['start:시작','end:끝','both:양끝','none:없음'])});
  field('showLabel','문자 표시',{applies:isArc,type:'checkbox',read:o=>o.showLabel!==false});
  field('arcMeasure','실제 각도 (°)',{applies:isArc,type:'checkbox'});
  field('label','문자 내용',{type:'text',write(o,v){o.label=v;if(isPhysicsVector(o))o.labelShow=true;}});
  field('labelSize','문자 크기 (mm)',{min:.1});
  field('markFont','문자 글꼴',{applies:isArc,values:choices(['hwp:한글 수식','legacy:기존 글꼴'])});
  const picker=markFontPicker(()=>state.update(()=>{}));
  el.append(picker.row);
  for(const [key,input] of Object.entries(angles))if(input){
    bind(input,key,o=>o[key]??0,(o,v)=>{o[key]=key==='sweepAngle'?Math.max(-360,Math.min(360,v)):v;},isArc,true);
    // 기존 geometry 패널의 blur 저장을 대체하여 버전 전환과 undo를 한 번만 한다.
    input.addEventListener('blur',e=>e.stopImmediatePropagation(),true);
  }
  return {el,sync(o){
    currentId=o?.id??null;const visible=isArc(o)||isPhysicsVector(o);el.style.display=visible?'':'none';if(!visible)return;
    title.textContent=isArc(o)?'각도 표시':'방향과 작용점';
    const values={...defaults(o),...o};
    picker.sync(isArc(o) && values.markFont==='hwp');
    for(const c of controls){const show=c.applies(o);if(c.row)c.row.style.display=show?'':'none';if(!show)continue;c.input.disabled=!!(o.locked || c.geometry&&o.positionLocked);if(c.read && document.activeElement!==c.input){const v=c.read(values);if(c.input.type==='checkbox')c.input.checked=!!v;else c.input.value=typeof v==='number'?String(Math.round(v*10000)/10000):v;}}
  }};
}
