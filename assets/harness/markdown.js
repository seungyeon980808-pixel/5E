// 출제 하네스 마크다운·수식 렌더러 전용 모듈.
// 수식($…$ · $$…$$ · \(…\) · \[…\])을 먼저 떼어 두고, 나머지만 이스케이프·마크다운(제목·목록·인용·구분선·표·굵게)을
// 처리한 뒤 math(tex, display) 결과를 제자리에 넣는다. HTML 이스케이프가 먼저 실행되므로 XSS와 수식 내부 기호 충돌을 막는다.

const ESC={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>ESC[c]);

const MATH=/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?![\s$])([^$\n]+?)(?<![\s\\])\$/g;
// 「\」가 빠진 흔한 명령을 살린다: sqrt{3} → \sqrt{3}, frac{1}{2} → \frac{1}{2}, theta → \theta. 이미 \가 있거나 낱말 속이면 그대로.
const CMD_BRACE='sqrt|frac|dfrac|tfrac|vec|overline|overrightarrow|hat|bar|text|mathrm|mathbf|boldsymbol';
const CMD_WORD='times|cdot|div|pm|mp|theta|alpha|beta|gamma|delta|lambda|omega|sigma|rho|mu|pi|phi|Delta|Omega|Sigma|Phi|degree|circ|approx|neq|leq|geq|le|ge|infty|propto|rightarrow|to';

export function fixTex(tex){
  return String(tex??'')
    .replace(new RegExp(`(^|[^\\\\A-Za-z])(${CMD_BRACE})(?=\\s*[{\\[])`,'g'),'$1\\$2')
    .replace(new RegExp(`(^|[^\\\\A-Za-z])(${CMD_WORD})(?![A-Za-z])`,'g'),'$1\\$2');
}

export function splitMath(text){
  const parts=[];let last=0;const s=String(text??'');
  for(const m of s.matchAll(MATH)){
    if(m.index>last)parts.push({text:s.slice(last,m.index)});
    const display=m[1]!=null||m[2]!=null;
    parts.push({tex:fixTex((m[1]??m[2]??m[3]??m[4]).trim()),display,raw:m[0]});
    last=m.index+m[0].length;
  }
  if(last<s.length)parts.push({text:s.slice(last)});
  return parts;
}

export function katexMathHtml(tex,display){
  return globalThis.katex
    ?globalThis.katex.renderToString(tex,{throwOnError:false,displayMode:!!display,output:'html'})
    :null;
}

const PH_A='\uE000',PH_B='\uE001';
const HR_RE=/^\s*(?:-\s*){3,}$|^\s*(?:\*\s*){3,}$|^\s*(?:_\s*){3,}$/;
const SEP_CELL_RE=/^:?-{1,}:?$/;

function hasUnescapedPipe(line){
  for(let i=0;i<line.length;i++){
    if(line[i]==='\\'){i++;continue;}
    if(line[i]==='|')return true;
  }
  return false;
}

function splitTableRow(line){
  let s=line.trim();
  if(s.startsWith('|'))s=s.slice(1);
  if(s.endsWith('|')){
    let slashes=0;
    for(let i=s.length-2;i>=0&&s[i]==='\\';i--)slashes++;
    if(slashes%2===0)s=s.slice(0,-1);
  }
  const cells=[];let cur='';
  for(let i=0;i<s.length;i++){
    if(s[i]==='\\'&&i+1<s.length&&s[i+1]==='|'){cur+='|';i++;continue;}
    if(s[i]==='|'){cells.push(cur.trim());cur='';continue;}
    cur+=s[i];
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableAlignments(line,colCount){
  if(!line||!hasUnescapedPipe(line))return null;
  const cells=splitTableRow(line);
  if(!cells.length||cells.length!==colCount)return null;
  if(!cells.every(c=>SEP_CELL_RE.test(c)))return null;
  return cells.map(c=>{
    const left=c.startsWith(':'),right=c.endsWith(':');
    if(left&&right)return 'center';
    if(right)return 'right';
    if(left)return 'left';
    return null;
  });
}

function inlineMd(s,md,put){
  let html=escapeHtml(s);
  if(md)html=html.replace(/\*\*([^*\n]+?)\*\*/g,'<b>$1</b>');
  return put(html);
}

function renderTableHtml(headerCells,aligns,bodyRows,put){
  const alignAttr=i=>aligns[i]?` style="text-align:${aligns[i]}"`:'';
  const head='<thead><tr>'+headerCells.map((c,i)=>`<th${alignAttr(i)}>${inlineMd(c,true,put)}</th>`).join('')+'</tr></thead>';
  const body=bodyRows.length
    ?'<tbody>'+bodyRows.map(row=>'<tr>'+headerCells.map((_,i)=>`<td${alignAttr(i)}>${inlineMd(row[i]??'',true,put)}</td>`).join('')+'</tr>').join('')+'</tbody>'
    :'';
  return `<table class="md-table">${head}${body}</table>`;
}

export function mdLines(text,opts={}){
  const out=[],md=opts.md!==false,math=typeof opts.math==='function'?opts.math:null;
  const maths=[];
  const src=splitMath(text).map(p=>p.text!=null?p.text.replace(/[\uE000\uE001]/g,''):(maths.push(p),PH_A+(maths.length-1)+PH_B)).join('');
  const put=h=>h.replace(/\uE000(\d+)\uE001/g,(_,i)=>{
    const p=maths[+i];if(!p)return '';
    if(math){try{const r=math(p.tex,p.display);if(r!=null)return String(r);}catch{}}
    return escapeHtml(p.raw);
  });
  const rawLines=src.split(/\r?\n/);
  for(let i=0;i<rawLines.length;i++){
    const raw=rawLines[i];
    let s=raw.replace(/\s+$/,'');
    if(!s.trim())continue;

    if(md&&hasUnescapedPipe(s)&&i+1<rawLines.length){
      const next=rawLines[i+1].replace(/\s+$/,'');
      const headerCells=splitTableRow(s);
      const aligns=parseTableAlignments(next,headerCells.length);
      if(aligns){
        const bodyRows=[];
        let j=i+2;
        while(j<rawLines.length){
          const rowLine=rawLines[j].replace(/\s+$/,'');
          if(!rowLine.trim()||!hasUnescapedPipe(rowLine)||HR_RE.test(rowLine)||/^\s*(?:#{1,6}\s+|>\s?)/.test(rowLine))break;
          bodyRows.push(splitTableRow(rowLine));
          j++;
        }
        out.push({kind:'table',html:renderTableHtml(headerCells,aligns,bodyRows,put)});
        i=j-1;
        continue;
      }
    }

    if(md&&HR_RE.test(s)){
      out.push({kind:'hr',html:''});
      continue;
    }

    let kind='p';
    if(md){
      if(/^\s*#{1,6}\s+/.test(s)){kind='h';s=s.replace(/^\s*#{1,6}\s+/,'');}
      else if(/^\s*[-*•]\s+/.test(s)){kind=/^\s*[-*•]\s+(?:\*\*)?\d+[.)]\s/.test(s)?'p':'li';s=s.replace(/^\s*[-*•]\s+/,'');}
      else if(/^\s*>\s?/.test(s)){kind='qt';s=s.replace(/^\s*>\s?/,'');}
    }
    let html=escapeHtml(s);
    if(md)html=html.replace(/\*\*([^*\n]+?)\*\*/g,'<b>$1</b>');
    if(kind==='h')html='<b>'+html.replace(/<\/?b>/g,'')+'</b>';
    out.push({kind,html:put(html)});
  }
  return out;
}

export function renderMdLineHtml(line,transform=h=>h){
  if(line.kind==='hr')return '<hr class="md-hr">';
  if(line.kind==='table')return `<div class="md-table-wrap">${transform(line.html)}</div>`;
  return `<p class="tx${line.kind==='p'?'':' md-'+line.kind}">${transform(line.html)}</p>`;
}

export function renderMarkdownHtml(text,{math=katexMathHtml,md=true,transform=h=>h}={}){
  return mdLines(text,{math,md}).map(l=>renderMdLineHtml(l,transform)).join('');
}

export function renderInlineMathHtml(text,{math=katexMathHtml}={}){
  const fn=typeof math==='function'?math:null;
  return splitMath(text).map(p=>{
    if(p.text!=null)return escapeHtml(p.text).replace(/\r?\n/g,'<br>');
    if(fn){try{const r=fn(p.tex,p.display);if(r!=null)return String(r);}catch{}}
    return escapeHtml(p.raw);
  }).join('');
}
