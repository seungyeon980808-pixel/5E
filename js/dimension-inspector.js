import { markFontPicker } from "./mark-typography.js?v=1.7.0-four-session-integration";
import { MARK_HEADS, MARK_STROKE_STYLES } from './mark-stroke.js?v=1.7.0-four-session-integration';
import { dimensionDefaults } from './dimension-defaults.js?v=1.7.0-four-session-integration';

export const isDimensionV2 = o => o?.type === 'line' && o.lineMode === 'lengthArrow' && o.dimVersion === 2;
const clone = value => JSON.parse(JSON.stringify(value));
// 생성 기본값에서 생략된 계약값도 패널에는 실제 렌더 기본값으로 표시한다.
function valuesFor(o) {
  const bar = { style: o.dimKind === 'tiny' ? 'dash' : 'solid', before: 2.2, after: 2.2, angle: 0, width: .15, dash: 1, gap: .6 };
  return { dimDash: 1, dimDashGap: .6, dimOffset: 0, dimBend: 0, dimSplit: .65, dimLabel2: 'L', dimTextPos: 'auto', dimTextAt: .5,
    dimTextShift: 0, dimTextRotate: false, dimMeasure: false, dimHeadWidth: 1, dimNotch: .13,
    dimHeads: o.dimKind === 'curve' ? 'none' : o.dimKind === 'radius' ? 'end' : 'both', dimTail: 3, dimDashed: o.dimKind === 'curve', dimSync: true,
    ...dimensionDefaults(), markFont: 'legacy', ...o, dimStart: { ...bar, ...o.dimStart }, dimEnd: { ...bar, ...o.dimEnd } };
}

/** 신형 M 치수선 전용. 입력 확정마다 객체 전체 스냅샷 하나를 남긴다. */
export function buildDimensionInspector(state) {
  const el = document.createElement('section');
  el.dataset.dimensionInspector = '2';
  el.dataset.liteSection = 'line';
  const controls = [];
  let currentId = null;
  function commit(apply, allowLegacy = false) {
    const s = state.get();
    if (s.selectedIds?.length !== 1 || s.selectedIds[0] !== currentId) return;
    const obj = s.objects.find(o => o.id === currentId);
    if (!obj || obj.locked || (!allowLegacy && !isDimensionV2(obj))) return;
    const next = clone(obj);
    apply(next);
    if (JSON.stringify(next) === JSON.stringify(obj)) return;
    const snap = clone(s.objects);
    state.update(draft => {
      const target = draft.objects.find(o => o.id === currentId);
      if (!target || target.locked) return;
      Object.assign(target, next);
      // 연결 해제는 키 삭제 대신 null로 직렬화한다.
      draft.undoStack.push(snap);
      draft.redoStack = [];
    });
  }
  const convert = document.createElement('button');
  convert.type = 'button';
  convert.textContent = '신형 치수선으로 전환';
  convert.addEventListener('click', () => commit(o => {
    const label = o.dimensionLabel;
    Object.assign(o, dimensionDefaults(), { dimVersion: 2, lineMode: 'lengthArrow', lineStyle: 'dimensionArrow' });
    if (label != null) o.dimensionLabel = label;
  }, true));
  el.append(convert);
  const body = document.createElement('div'); el.append(body);
  function section(title, open = false) {
    const d = document.createElement('details'); d.className = 'insp-section'; d.open = open;
    const summary = document.createElement('summary'); summary.textContent = title;
    const content = document.createElement('div'); content.className = 'insp-body';
    d.append(summary, content); body.append(d); return content;
  }
  function field(parent, key, label, options = {}) {
    const row = document.createElement('label'); row.className = 'insp-row'; row.dataset.liteControl = 'dimension';
    const caption = document.createElement('span'); caption.className = 'insp-field-label'; caption.textContent = label;
    const input = document.createElement(options.values ? 'select' : 'input');
    input.className = 'insp-input'; input.dataset.dimField = key;
    input.style.cssText = 'min-width:0;flex:1;width:90px';
    if (options.values) for (const [value, text] of options.values) input.add(new Option(text, value));
    else { input.type = options.type || 'number'; if (input.type === 'number') { input.step = options.step || '0.1'; if (options.min != null) input.min = options.min; if (options.max != null) input.max = options.max; } }
    const read = options.read || (o => key.split('.').reduce((v, k) => v?.[k], o));
    function applyValue(o, value) {
      if (options.write) return options.write(o, value);
      const [a, b] = key.split('.');
      if (b) {
        o[a] = { ...valuesFor(o)[a], [b]: value };
        if (o.dimSync !== false && ['dimStart', 'dimEnd'].includes(a)) o[a === 'dimStart' ? 'dimEnd' : 'dimStart'] = clone(o[a]);
      } else o[a] = value;
    }
    const save = () => {
      let value = input.type === 'checkbox' ? input.checked : input.value;
      if (input.type === 'number') {
        if (value.trim() === '' || !Number.isFinite(Number(value))) return;
        value = Number(value);
        if (options.min != null && value < options.min || options.max != null && value > options.max) return;
      }
      commit(o => applyValue(o, value));
    };
    input.addEventListener('change', save);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { save(); input.blur(); } });
    row.append(caption, input); parent.append(row); controls.push({ input, read });
    if (options.markup) {
      const buttons = document.createElement('div'); buttons.dataset.liteControl = 'dimension'; buttons.style.cssText = 'display:flex;gap:4px;justify-content:flex-end';
      for (const format of ['정자', '기울임', '한글']) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = format;
        button.title = '선택 영역에 ' + format + ' 서식';
        button.addEventListener('mousedown', e => e.preventDefault());
        button.addEventListener('click', () => {
          if (input.disabled) return;
          const start = input.selectionStart, end = input.selectionEnd;
          if (start === end) return;
          const text = input.value, replacement = `{${format}:${text.slice(start, end)}}`;
          input.value = text.slice(0, start) + replacement + text.slice(end);
          save(); input.focus(); input.setSelectionRange(start, start + replacement.length);
        });
        buttons.append(button);
      }
      parent.append(buttons);
    }
    return input;
  }
  const choices = values => values.map(v => v.split(':'));
  const basic = section('치수선 · 모양과 위치', true);
  field(basic, 'dimKind', '종류', { values: choices(['auto:자동','normal:기본','outsideText:글자 밖','outsideHeads:촉 밖','tinyInside:짧은 치수 ① 안쪽 촉','tiny:짧은 치수 ② 바깥 촉','curve:곡선','chain:연속','radius:반지름','diameter:지름']), write(o,v) {
    const defaults = dimensionDefaults();
    o.dimKind = v;
    o.dimBend = v === 'curve' ? Math.hypot(o.p2.x - o.p1.x, o.p2.y - o.p1.y) * .1 : (defaults.dimBend ?? 0);
    o.dimensionVariant = v === 'curve' ? 'basic' : (defaults.dimensionVariant ?? 'bothBars');
    o.dimHeads = v === 'curve' ? 'none' : v === 'radius' ? 'end' : (defaults.dimHeads ?? 'both');
    o.dimDashed = v === 'curve' ? true : (defaults.dimDashed ?? false);
    o.dimStyle = o.dimDashed ? 'dash' : 'solid';
    for (const key of ['dimStart','dimEnd']) o[key] = { ...valuesFor(o)[key], style: v === 'tiny' ? 'dash' : (defaults[key]?.style ?? 'solid') };
  }});
  const length = o => Math.hypot(o.p2.x-o.p1.x, o.p2.y-o.p1.y);
  const angle = o => Math.atan2(o.p2.y-o.p1.y, o.p2.x-o.p1.x)*180/Math.PI;
  function geometry(o, len, deg) {
    const a = deg*Math.PI/180, x=(o.p1.x+o.p2.x)/2, y=(o.p1.y+o.p2.y)/2;
    const dx=len*Math.cos(a)/2, dy=len*Math.sin(a)/2;
    o.p1={x:x-dx,y:y-dy}; o.p2={x:x+dx,y:y+dy}; o.dimAnchor1=null; o.dimAnchor2=null;
  }
  field(basic,'length','길이 (mm)',{min:0,read:length,write:(o,v)=>geometry(o,v,angle(o))});
  field(basic,'angle','각도 (°)',{read:angle,write:(o,v)=>geometry(o,length(o),v)});
  for (const [key,label] of [['dimOffset','이격 (mm)'],['dimBend','실제 휨 (mm)']]) field(basic,key,label);
  field(basic,'dimSplit','연속 비율',{min:0,max:1,step:'.01'});
  const text = section('글자');
  field(text,'markFont','글꼴',{values:choices(['hwp:한글 수식','legacy:기존 글꼴'])});
  const picker = markFontPicker(() => state.update(() => {}));
  text.append(picker.row);
  field(text,'dimensionLabel','내용',{type:'text',markup:true});
  field(text,'dimLabel2','두 번째 내용',{type:'text',markup:true});
  field(text,'dimensionLabelSize','크기 (mm)',{min:0.1});
  field(text,'dimGap','한쪽 여백 (mm)',{min:0});
  field(text,'dimTextPos','위치',{values:choices(['auto:자동','center:중앙','above:위','below:아래'])});
  field(text,'dimTextAt','선상 비율',{min:0,max:1,step:'.01'});
  field(text,'dimTextShift','추가 이격 (mm)');
  field(text,'dimTextRotate','선 따라 회전',{type:'checkbox'});
  field(text,'dimMeasure','실제 길이 표시',{type:'checkbox'});
  const heads = section('선과 화살촉');
  field(heads,'strokeWidth','굵기 (mm)',{min:.01,step:'.01'});
  field(heads,'dimStyle','선 종류',{values:MARK_STROKE_STYLES,read:o=>o.dimStyle ?? (o.dimDashed ? 'dash' : 'solid'),write(o,v){
    o.dimStyle=v; o.dimDashed=v!=='solid';
    if(v==='dashdot'||v==='dashdotdot'){o.dimDash=2.4;o.dimDashGap=.6;}
  }});
  field(heads,'dimDash','점 길이 (mm)',{min:.01});
  field(heads,'dimDashGap','점 간격 (mm)',{min:0});
  field(heads,'arrowShape','촉 모양',{values:choices(['exam:기출형','basic:기본형']),write(o,v){Object.assign(o, MARK_HEADS[v]);}});
  field(heads,'dimHeads','촉 위치',{values:choices(['both:양끝','start:시작','end:끝','none:없음'])});
  field(heads,'arrowLenMul','촉 길이 배수',{min:0,step:'.01'});
  field(heads,'dimHeadWidth','촉 폭 배수',{min:0});
  field(heads,'dimNotch','패임 비율',{min:0,max:1,step:'.01'});
  field(heads,'dimTail','꼬리 (mm)',{min:0});
  const ext = section('보조선');
  field(ext,'dimensionVariant','표시',{values:choices(['bothBars:양쪽','leftBar:시작','rightBar:끝','basic:없음'])});
  field(ext,'dimSync','양쪽 동기화',{type:'checkbox',write(o,v){o.dimSync=v;if(v)o.dimEnd=clone(valuesFor(o).dimStart);}});
  for (const [side,title] of [['dimStart','시작'],['dimEnd','끝']]) {
    const group = document.createElement('fieldset'); group.dataset.liteControl='dimension'; group.style.cssText='min-width:0;margin:3px 0;padding:4px;border:1px solid var(--border)';
    const legend=document.createElement('legend');legend.textContent=title;group.append(legend);ext.append(group);
    field(group,side+'.style','선 종류',{values:[...MARK_STROKE_STYLES,['mixed','혼합']],write(o,v){
      o[side]={...valuesFor(o)[side],style:v};
      if(v==='dashdot'||v==='dashdotdot'){o[side].dash=2.4;o[side].gap=.6;}
      if(o.dimSync!==false)o[side==='dimStart'?'dimEnd':'dimStart']=clone(o[side]);
    }});
    for (const [key,label,min,step] of [['before','음의 법선 (mm)',0,'.1'],['after','양의 법선 (mm)',0,'.1'],['angle','법선 기준 (°)',null,'1'],['width','굵기 (mm)',.01,'.01'],['dash','점 길이 (mm)',.01,'.1'],['gap','점 간격 (mm)',.01,'.1']]) field(group,side+'.'+key,label,{min,step});
  }
  const anchors=section('측정점과 연결');
  for (const point of ['p1','p2']) for (const axis of ['x','y']) field(anchors,`${point}.${axis}`,`${point==='p1'?'시작':'끝'} ${axis} (mm)`,{write(o,v){o[point]={...o[point],[axis]:v};o[point==='p1'?'dimAnchor1':'dimAnchor2']=null;}});
  for(const [key,title] of [['dimAnchor1','시작'],['dimAnchor2','끝']]) {
    field(anchors,key+'.id',title+' 대상 ID',{type:'text',write(o,v){o[key]=v?{rx:.5,ry:.5,...o[key],id:v}:null;}});
    for(const axis of ['rx','ry']) field(anchors,key+'.'+axis,title+' '+axis,{min:0,max:1,step:'.01',write(o,v){if(o[key]?.id)o[key]={...o[key],[axis]:v};}});
    const button=document.createElement('button');button.type='button';button.textContent=title+' 연결 해제';button.dataset.dimDetach=key;button.dataset.liteControl='dimension';
    button.addEventListener('click',()=>commit(o=>{o[key]=null;}));anchors.append(button);
  }
  return { el, sync(obj) {
    currentId=obj?.id ?? null;
    const legacy=obj?.type==='line' && (obj.lineMode==='lengthArrow'||(!obj.lineMode && obj.lineStyle==='dimensionArrow'));
    el.style.display=legacy||isDimensionV2(obj)?'':'none';
    body.hidden=!isDimensionV2(obj);convert.hidden=isDimensionV2(obj);convert.disabled=!!obj?.locked;
    if(!isDimensionV2(obj))return;
    const values=valuesFor(obj);
    picker.sync(values.markFont === "hwp");
    for(const {input,read} of controls){input.disabled=!!obj.locked;if(document.activeElement===input)continue;const value=read(values);if(input.type==='checkbox')input.checked=!!value;else input.value=typeof value==='number'?String(Math.round(value*10000)/10000):value??'';}
    for(const button of body.querySelectorAll('button'))button.disabled=!!obj.locked;
  }};
}
