import { NONE } from "./exam-folders.js?v=1.7.0-four-session-integration";
import { examChoices } from "./exam-filters.js?v=1.7.0-four-session-integration";

export function createExamPicker(root, apply) {
  const panel = document.createElement("div");
  panel.className = "unilib-exam-picker";
  panel.popover = "auto";
  panel.setAttribute("role","dialog");
  panel.setAttribute("aria-label","시험 선택");
  panel.innerHTML = `<header><strong>시험 선택</strong><button class="unilib-icon-button" aria-label="닫기" data-dismiss>×</button></header>
    <input type="search" class="unilib-subject" placeholder="시험명·약칭 검색" aria-label="시험명·약칭 검색">
    <div class="unilib-exam-list"></div>
    <footer><button class="unilib-link-button" data-reset>선택 해제</button><small aria-live="polite"></small>
    <button class="unilib-button unilib-primary" data-apply>적용</button></footer>`;
  root.append(panel);
  const search = panel.querySelector("input");
  const list = panel.querySelector(".unilib-exam-list");
  const normalize = s => s.toLowerCase().replace(/[\s·]/g,"");
  let pending, catalog, emptyScope;
  function render() {
    const rows = examChoices.filter(row => normalize(row.join(" ")).includes(normalize(search.value)));
    list.innerHTML = [...new Set(rows.map(row=>row[0]))].map(group => {
      const items = rows.filter(row=>row[0]===group);
      const ids = items.map(row=>row[1]);
      const toggle = ids.length > 1 ? `<button class="unilib-link-button" data-group="${ids.join(",")}">${ids.every(id=>pending.has(id)) ? "모두 해제" : "모두 선택"}</button>` : "";
      return `<div class="unilib-cond-sec">${group}${toggle}</div>` + items.map(([,id,name])=>{
        const years = catalog.filter(row=>row.exam===id).flatMap(row=>[...row.years]);
        const lo = Math.min(...years), hi = Math.max(...years);
        return `<label class="unilib-cond-check"><input type="checkbox" data-cond-exam="${id}" ${pending.has(id)?"checked":""}>${name}<small>${!years.length?"":lo===hi?lo:lo+"–"+hi}</small></label>`;
      }).join("");
    }).join("") || "일치하는 시험이 없습니다.";
    panel.querySelector("footer small").textContent = pending.size ? pending.size+"개 선택" : emptyScope ? "선택한 시험 없음" : "전체 시험";
  }
  search.oninput = render;
  panel.onchange = event => {
    const id = event.target.dataset.condExam;
    if (!id) return;
    emptyScope = false;
    event.target.checked ? pending.add(id) : pending.delete(id);
    render();
    list.querySelector(`[data-cond-exam="${id}"]`).focus({preventScroll:true});
  };
  panel.onclick = event => {
    const d = event.target.dataset;
    if ("dismiss" in d) panel.hidePopover();
    if ("apply" in d) { panel.hidePopover(); if (!emptyScope) apply([...pending]); }
    if ("reset" in d) { emptyScope = false; pending.clear(); render(); }
    if (d.group) {
      emptyScope = false;
      const ids = d.group.split(",");
      const clear = ids.every(id=>pending.has(id));
      for (const id of ids) clear ? pending.delete(id) : pending.add(id);
      render();
    }
  };
  function place() {
    const anchor = root.querySelector("[data-exam-picker]")?.getBoundingClientRect();
    if (!anchor) return;
    panel.style.left = Math.max(8,Math.min(innerWidth-panel.offsetWidth-8,root.querySelector(".unilib-folders").getBoundingClientRect().right+8))+"px";
    panel.style.top = Math.max(8,Math.min(anchor.top,innerHeight-panel.offsetHeight-8))+"px";
  }
  panel.ontoggle = () => {
    if (panel.matches(":popover-open")) window.addEventListener("resize",place);
    else window.removeEventListener("resize",place);
  };
  return {
    open(keys, rows) {
      emptyScope = keys.includes(NONE);
      pending = new Set(keys.filter(id => id !== NONE));
      catalog = rows;
      search.value = "";
      render();
      panel.showPopover();
      list.scrollTop = 0;
      place();
      search.focus();
    },
    dismiss() {
      if (!panel.matches(":popover-open")) return false;
      panel.hidePopover();
      return true;
    }
  };
}
