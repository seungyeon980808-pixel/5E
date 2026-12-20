import { examChoices } from "./exam-filters.js?v=1.7.0-four-session-integration";

const labels = { csat:"평가원", mock:"평가원", hak:"전국연합학력평가", imyong:"교원임용시험",
  peet:"의약학 입문시험", mdeet:"의약학 입문시험", patent:"변리사", tech:"5급 기술고시" };
const groups = new Map();
for (const [family,id,name] of examChoices) {
  const title = labels[id] || family;
  if (!groups.has(title)) groups.set(title,[]);
  groups.get(title).push({id,name});
}
const all = examChoices.map(row=>row[1]);
const storageKey = "5e.library.exam-selection.v1";
export const NONE = "__no_exams__";
export function savedScope(storage) {
  try {
    const ids = JSON.parse(storage.getItem(storageKey));
    if (ids?.[0] === NONE) return [NONE];
    return all.filter(id=>Array.isArray(ids) && ids.includes(id));
  } catch { return []; }
}

// 빈 배열은 전체 시험이다. 폴더 안에서 잠시 보는 범위는 저장하지 않는다.
export function createExamFolders({tree,storage,icon,change}) {
  let saved = savedScope(storage), group, exam, year, catalog = [];
  // 조건 창의 선택 해제는 전체, 폴더의 마지막 체크 해제는 검색 안 함이다.
  function save(ids, emptyMeansAll = false) {
    saved = all.filter(id => ids.has(id));
    if (!saved.length && !emptyMeansAll) saved = [NONE];
    else if (saved.length === all.length) saved = [];
    try { storage.setItem(storageKey, JSON.stringify(saved)); } catch {}
    render();
    change(saved);
  }
  function scope() {
    return exam ? [exam.id] : group ? groups.get(group).map(row=>row.id) : saved;
  }
  function navigate(nextGroup, nextExam, nextYear) {
    group=nextGroup; exam=nextExam; year=nextYear;
    render();
    change(scope(),year);
  }
  function render() {
    const host=tree.querySelector("[data-exam-folders]");
    if (!host) return;
    host.replaceChildren();
    const master=tree.querySelector('[data-source-group-switch="provided"]');
    const off=master?.getAttribute("aria-checked")==="false";
    const selected=new Set(saved.length ? saved : all);
    function button(parent,label,action) {
      const node=document.createElement("button");
      node.type="button"; node.textContent=label; node.onclick=action;
      parent.append(node);
      return node;
    }
    function row(title,ids,enter,active=false) {
      const line=document.createElement("div");
      line.className="unilib-exam-row";
      if (ids.length) {
        const box=document.createElement("input");
        box.type="checkbox"; box.disabled=off;
        box.setAttribute("aria-label",title+" 검색 포함");
        box.checked=ids.every(id=>selected.has(id));
        box.indeterminate=!box.checked && ids.some(id=>selected.has(id));
        box.onchange=()=>{
          for (const id of ids) box.checked ? selected.add(id) : selected.delete(id);
          save(selected);
        };
        line.append(box);
      }
      const go=button(line,title,enter);
      go.disabled=off;
      go.insertAdjacentHTML("afterbegin",icon);
      if (active) go.setAttribute("aria-current","true");
      host.append(line);
    }
    if (!group) {
      for (const [title,rows] of groups) row(title,rows.map(r=>r.id),()=>navigate(title));
      return;
    }
    const head=document.createElement("div");
    head.className="unilib-exam-path";
    button(head,"‹  "+(exam?.name || group),()=>navigate(exam ? group : undefined)).title="상위 폴더";
    button(head,"전체",()=>navigate()).title="기본 검색 범위로 돌아가기";
    host.append(head);
    if (!exam) {
      for (const item of groups.get(group)) row(item.name,[item.id],()=>navigate(group,item));
    } else {
      const years=new Set(catalog.filter(r=>r.exam===exam.id).flatMap(r=>[...r.years]));
      for (const y of [...years].sort((a,b)=>b-a)) row(y+"년",[],()=>navigate(group,exam,year===y ? undefined : y),y===year);
    }
  }
  return {
    applySelection(ids) {
      group = exam = year = undefined;
      save(new Set(ids), true);
    },
    render,update(rows){catalog=rows;render()},get year(){return year},close(){if(group) navigate()}};
}
