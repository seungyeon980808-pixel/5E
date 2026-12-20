import {csatHeading} from '../../exampool/sheet/csat-form-head.js';

// 한 단의 실측 높이로 문항을 묶는다. 원래 노드를 옮겨 편집·그림 진행 상태를 유지한다.
export function usesCsat(meta) {
  const layout = meta.layout || {};
  return !layout.formId && (!layout.frame || layout.frame === 'kice');
}

export function layoutCsat(root, meta) {
  if (!usesCsat(meta) || !root?.querySelector('.qblock')) return;
  const items = [...root.querySelectorAll('.qblock')];
  const title = [meta.term?.value, meta.examName?.value].filter(Boolean).join(' ') || meta.title;
  const {subject,area,head}=csatHeading(title,meta.subject?.value);
  const tag = (name, text, cls) => {
    const e = document.createElement(name);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  let frame, lastWidth, disposed = false;
  const paginate = () => {
    if (!root.isConnected || !root.clientWidth || root.querySelector('.hx-edit')) return;
    lastWidth = root.clientWidth;
    const scale = Math.min(1.14, lastWidth / 790);
    let capacity, page = 0, columns, side, remaining;
    const advance = () => {
      if (side === 0) { side = 1; remaining = capacity; return; }
      const sheet = tag('div', '', 'paper2 csat-page');
      sheet.style.zoom = scale;
      const header = tag('div', '', 'csat-head');
      const label = tag('span', subject ? '(' + subject + ')' : '');
      const num = tag('b', String(++page));
      if (page === 1) {
        header.append(tag('strong', head), tag('em', '제4교시'),
          tag('div', area + ' '), num);
        header.querySelector('div').append(label);
      } else {
        header.classList.add('continued');
        header.append(num, tag('div', area), label);
        if (page % 2) header.classList.add('odd');
      }
      const body = tag('div', '', 'cols2');
      columns = [tag('div','','csat-col'), tag('div','','csat-col')];
      body.append(...columns);
      const foot = tag('div','','csat-foot');
      foot.append(tag('span', String(page)),tag('span'));
      sheet.append(header,body,foot);
      root.append(sheet);
      side = 0;
      capacity = parseFloat(getComputedStyle(columns[0]).minHeight);
      remaining = capacity;
    };
    root.replaceChildren();
    advance();
    columns[0].append(...items);
    const choices = [...root.querySelectorAll('.fit-choices')];
    for (const el of choices) el.dataset.across = '5';
    const sizes = choices.map(el => {
      const widths = [...el.children].map(c => c.scrollWidth);
      const w = el.clientWidth;
      return widths.reduce((a,b)=>a+b,0)+16 <= w ? 5 : Math.max(...widths)*3+16 <= w ? 3 : 1;
    });
    choices.forEach((el,i)=>el.dataset.across = sizes[i]);
    const heights = items.map(el => el.offsetHeight);
    items.forEach((item,i)=>{
      if (heights[i] > remaining && remaining < capacity) advance();
      if (item.parentElement !== columns[side]) columns[side].append(item);
      remaining -= heights[i] + 26;
    });
    for (const total of root.querySelectorAll('.csat-foot span:last-child')) total.textContent = page;
  };
  const schedule = () => { if (disposed) return; cancelAnimationFrame(frame); frame = requestAnimationFrame(paginate); };
  const observer = new ResizeObserver(()=>{if (lastWidth !== root.clientWidth) schedule();});
  observer.observe(root);
  root.addEventListener('load',schedule,true);
  document.fonts.ready.then(schedule);
  paginate();
  return () => { disposed = true; observer.disconnect(); root.removeEventListener('load',schedule,true); cancelAnimationFrame(frame); };
}
