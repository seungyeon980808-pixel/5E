import {concepts, courseList, curriculum, subjectKeys, ruleFor, standardRule} from "./unit-search.js?v=1.7.0-four-session-integration";

export function createUnitPanel(host, refresh, escape) {
  let subject="", mode="통합 개념", year="2022", course="", section="", rows=null, error=false;
  let dataRequest=0, mixed=[], rules=[];
  const selected=new Map(), open=new Set();
  function reset() {
    dataRequest++;
    subject=section=course="";
    mode="통합 개념";
    year="2022";
    rows=null;
    error=false;
    mixed=[];
    selected.clear();
    open.clear();
  }
  function scope(groups) {
    const result=subjectKeys(groups,subject);
    mixed=result.mixed;
    if (!result.keys.length && subject) reset();
    return new Set(result.keys);
  }
  function filters() {
    return subject ? {unit:{subject,mixed,terms:[...new Set([...selected.values()].flatMap(v=>v.terms))]}} : {};
  }
  async function load() {
    const request=++dataRequest;
    rows=null;
    error=false;
    try {
      const result=await curriculum(year);
      if(request!==dataRequest)return;
      rows=result;
    } catch {
      if(request!==dataRequest)return;
      error=true;
    }
    refresh(false);
  }
  function click(d) {
    if(d.unitSubject) {
      const next=subject===d.unitSubject?"":d.unitSubject, current=section;
      reset();
      subject=next;
      section=["국어","영어","수학"].includes(next)?"":current;
    } else if(d.sectionName) {
      section=section===d.sectionName?"":d.sectionName;
      return refresh(false);
    } else if(d.unitMode) {
      if(mode===d.unitMode&&!error)return;
      mode=d.unitMode;
      open.clear();
      // 두 체계에서 정확히 대응하는 항목만 유지한다.
      const induction=subject==="물리학"&&[...selected.values()].some(r=>r.label==="전자기 유도");
      selected.clear();
      if(induction){
        const edu=mode==="교육과정";
        course="전자기와 양자";
        year="2022";
        open.add(edu?"전자기적 상호작용":"전기와 자기");
        selected.set(edu?"[12전자01-05]":"전자기 유도",ruleFor(concepts.물리학["전기와 자기"][2]));
      }
      if(mode==="교육과정")void load();
    } else if(d.condClear==="subjects")reset();
    else if(d.condClear==="units")selected.clear();
    else return;
    refresh(true);
  }
  function change(input) {
    if (input.matches("[data-unit-year],[data-unit-course]")) {
      selected.clear();
      open.clear();
      if(input.hasAttribute("data-unit-year")) {
        year=input.value;
        course="";
        void load();
      } else course=input.value;
    } else if (input.hasAttribute("data-unit-rule")) {
      const rule=rules[input.dataset.unitRule], key=rule.code||rule.label;
      if(input.checked) selected.set(key,rule);
      else selected.delete(key);
    } else return;
    refresh(true);
  }
  host?.addEventListener("toggle",event=>{
    const area=event.target.dataset.unitArea;
    if(area && host.contains(event.target))event.target.open?open.add(area):open.delete(area);
  },true);
  const button=(name,attr,on,disabled=false)=>'<button type="button" class="unilib-subject'+(on?' is-on':'')+'" '+attr+'="'+escape(name)+'" aria-pressed="'+on+'" '+(disabled?'disabled':'')+'>'+escape(name)+'</button>';
  function check(rule) {
    const id=rules.push(rule)-1;
    return '<label class="unilib-cond-check" title="'+escape(rule.text||rule.label)+'"><input type="checkbox" data-unit-rule="'+id+'" '+(selected.has(rule.code||rule.label)?'checked':'')+'><span>'+escape(rule.label)+'</span>'+(rule.code?'<small>'+escape(rule.code)+'</small>':'')+'</label>';
  }
  function area(name,content) {
    return '<details data-unit-area="'+escape(name)+'" '+(open.has(name)?'open':'')+'><summary class="unilib-subject">'+escape(name)+'</summary>'+content+'</details>';
  }
  const options=(values,value,suffix="")=>values.map(v=>'<option value="'+escape(v)+'" '+(v===value?'selected':'')+'>'+escape(v+suffix)+'</option>').join("");
  function curriculumHtml() {
    if(error)return "<small>불러오기 실패 · 교육과정을 다시 눌러 주세요.</small>";
    if(!rows)return "<small>교육과정 불러오는 중…</small>";
    const courses=courseList(rows,subject);
    if(!courses.includes(course))course=courses[0];
    const years=["물리학","화학","생명과학","지구과학"].includes(subject)?["2022","2015"]:["2022"];
    const areas=new Map();
    for(const row of rows)if(row.course===course){
      if(!areas.has(row.area))areas.set(row.area,[]);
      areas.get(row.area).push({...standardRule(row),code:row.code,text:row.text});
    }
    return '<div class="unilib-unit-courses"><select data-unit-year aria-label="개정 연도">'+options(years,year," 개정")+'</select><select data-unit-course aria-label="교육과정 과목">'+options(courses,course)+'</select></div>'+
      [...areas].map(([name,list])=>area(name,list.map(check).join(""))).join("");
  }
  function render(groups,heading,clear) {
    rules=[];
    const chip=name=>button(name,"data-unit-subject",name===subject,!subjectKeys(groups,name).keys.length);
    let html=heading("과목",subject?clear("subjects","전체 과목"):"<small>전체 과목</small>")+
      '<div class="unilib-subject-grid unilib-direct">'+["국어","영어","수학"].map(chip).join("")+'</div>';
    for (const [name,names] of [["사회",["역사","지리","일반사회","윤리"]],["과학",["물리학","화학","생명과학","지구과학"]]]) {
      const expanded=section===name;
      html+='<button type="button" class="unilib-subject" data-section-name="'+name+'" aria-expanded="'+expanded+'">'+name+'<small>'+(!expanded&&names.includes(subject)?subject+" ":"")+(expanded?"⌄":"›")+'</small></button>';
      if(expanded)html+='<div class="unilib-subject-grid">'+names.map(chip).join("")+'</div>';
    }
    if(!subject)return html;
    html+='<div class="unilib-units">'+heading("단원",selected.size?clear("units",selected.size+"개 선택 · 해제"):"<small>전체 단원</small>")+
      '<div class="unilib-unit-tabs">'+["통합 개념","교육과정"].map(name=>button(name,"data-unit-mode",name===mode)).join("")+'</div>';
    const list=concepts[subject];
    html+=mode==="교육과정"?curriculumHtml():Array.isArray(list)?list.map(v=>check(ruleFor(v))).join(""):
      Object.entries(list).map(([name,values])=>area(name,values.map(v=>check(ruleFor(v))).join(""))).join("");
    return html+'</div>';
  }
  return {scope,reset,filters,click,change,render,summary:()=>[subject,...[...selected.values()].map(v=>v.label)].filter(Boolean)};
}
