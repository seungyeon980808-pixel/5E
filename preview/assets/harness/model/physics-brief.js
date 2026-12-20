import {fringeIssue} from './fringes.js';
// 한 문항에서 교사가 말한 자료 조건만 보존한다. 모델 답변과 다른 문항의 조건은 가져오지 않는다.
import {physicsSubject} from './physics.js';

const follow=/이대로|이걸로|이\s*조건|그대로|[그이저]\s*(?:안|발상|방향|아이디어)|방금|앞서|합의|정한|구체화|선택한|\d+\s*번\s*안|위\s*내용|계속|^(?:좋아[,. ]*|그럼\s*)?(?:바로\s*)?(?:출제|만들어)/;
const restart=/새로운?\s*(?:주제|문항|문제)|다른\s*(?:주제|단원|문항|문제)|처음부터|앞.*(?:무시|잊어)/;
const pastedChoices=/(?:[①-⑤][^①-⑤]*){3}/;
const noVisuals=/(?:^|[\s,])(?:표\s*(?:나|와|및|[·,])\s*(?:그림|그래프)|(?:그림|그래프)\s*(?:이나|나|과|와|및|[·,])\s*표)(?:는|를|도)?\s*(?:없이|빼|제외|말고|넣지|쓰지)/;
const noTable=/(?:^|[\s,])표(?:는|를|가|도)?\s*(?:없이|빼|제외|대신|말고|삭제|없애|쓰지|넣지|사용하지|필요\s*없)|(?:글|그림|그래프)로?만\s*(?:제시|출제|써|사용)/;
const table=/(?:^|[\s,]|자료|측정값|위치|거리|시간|실험|선속)표(?:로|만|를|에\s|에서|가\s*있는|의\s*값)|그림\s*(?:없이|대신|말고)\s*표(?![면준시현])/;
const noPicture=/그림(?:은|을|도)?\s*(?:없이|빼|대신|말고|넣지|쓰지|제외|필요\s*없)|(?:^|\s)표만\s*(?:으로|사용|제시|써|넣|$|[.,])/;
const mask=s=>s.replace(/「[^」]*」|“[^”]*”|"[^"]*"|‘[^’]*’/g,' ');

export function physicsBrief(w,turn,subject,prior=''){
  if(!physicsSubject(subject)||Number(w.meta?.itemCount?.value)>1)return '';
  const last=String(turn.text||'').trim();
  if(!last||last.length>1200||/(?:[2-9]|\d{2,})\s*(?:문항|문제)/.test(last)||pastedChoices.test(last))return '';
  const requests=[last];
  if(!restart.test(last)&&follow.test(last)){
    const chat=(w.chat||[]).filter(m=>m.role==='me'&&m.text).map(m=>m.text.trim());
    if(chat.at(-1)?.startsWith(last))chat.pop();
    if(!chat.length&&prior)chat.push(...prior.split('\n'));
    for(const s of chat.reverse()){
      if(requests.length===3||s.length>1200||/화학|생명과학|지구과학/.test(s)||pastedChoices.test(s))break;
      if(/출제해|만들어\s*줘|카드로\s*남겨/.test(s)&&!s.includes('상의'))break;
      requests.unshift(s);
      if(restart.test(s)||!follow.test(s))break;
    }
  }
  return requests.join('\n');
}

export function briefRules(brief){
  const rules={};
  for(const text of String(brief||'').split('\n').map(mask)){
    if(noVisuals.test(text)||noTable.test(text))rules.table=false;
    else if(table.test(text))rules.table=true;
    if(/그림(?:도|을|으로|과|에)|그래프(?:도|를|로)/.test(text))rules.noPicture=false;
    if(/그림(?:은|을)?\s*(?:그대로|유지|남겨|두고)/.test(text))rules.noPicture=false;
    if(noVisuals.test(text)||noPicture.test(text)||/글로만|지문으로만/.test(text))rules.noPicture=true;
    if(/코일/.test(text)&&/자기\s*선속/.test(text)&&/시간/.test(text)&&!/코일.{0,6}(?:빼|제외|말고|대신)/.test(text))rules.flux=true;
    if(/코일.{0,6}(?:빼|제외|말고|대신)|선속.{0,6}(?:빼|제외|말고|대신)/.test(text))rules.flux=false;
    if(/합답형|ㄱ\s*[·,.]\s*ㄴ\s*[·,.]\s*ㄷ/.test(text))rules.combo=true;
    if(/합답형\s*(?:말고|대신)|일반\s*(?:객관식|5지)/.test(text))rules.combo=false;
  }
  return rules;
}

export function briefPrompt(brief){
  return brief?'\n[이번 문항의 교사 요청 · 뒤에서 변경한 조건을 우선]\n'+brief+'\n출제 조건과 자료 형식을 초안부터 교정까지 유지한다.':'';
}
export function briefIssues(q,brief){
  const rules=briefRules(brief),blocks=q.blocks||[],issues=[];
  const issue=impactIssue(q)||tableIssue(q,brief);
  if(issue)issues.push(issue);
  const tables=blocks.filter(b=>b.kind==='table');
  const filled=tables.filter(b=>b.table?.cells?.filter(r=>r.some(c=>String(c.value??'').trim())).length>=2);
  if(rules.table&&!filled.length)issues.push('교사가 요청한 표의 머리글과 실제 자료를 table 칸에 채우세요.');
  if(rules.table===false&&tables.length)issues.push('교사가 표 없이 출제하도록 요청했습니다.');
  if(rules.noPicture&&(blocks.some(b=>b.kind==='figure')||q.figureSpecs?.length||q.choices?.some(c=>c.figure?.data)))issues.push('그림 없이 제시하라는 조건을 지키세요.');
  if(rules.combo&&!blocks.some(b=>b.kind==='bogi'&&b.lines?.length>=3))issues.push('요청한 ㄱ·ㄴ·ㄷ 보기를 모두 넣으세요.');
  const content=[q.ask,...blocks.flatMap(b=>[b.text,...(b.lines||[]).map(l=>l.text)]),...filled.flatMap(b=>b.table.cells.flat().map(c=>c.value))].join(' ');
  for(const b of filled){
    const issue=fringeIssue(content,b.table.cells.map(r=>r.map(c=>c.value)));
    if(issue)issues.push(issue);
  }
  if(rules.flux&&(!/코일/.test(content)||!/선속|자속|Φ|\\[pP]hi/.test(content)))issues.push('코일을 지나는 자기 선속의 시간 변화 자료가 필요합니다.');
  // 정성적 무선 충전 실험에서는 전류의 시간 변화 자체가 자료다.
  const behavior=/주기적|시간에\s*따라|교류|직류|(?:세기|방향|전류|선속).{0,10}(?:일정|변함|바뀜)/;
  const qualitative=/정성|정량\s*계산을?\s*(?:요구하지|제외|빼|하지)|충전\s*여부|전달되는지/.test(brief);
  if(rules.flux&&rules.table&&filled.length&&!filled.some(b=>{
    const cells=b.table.cells.flat().map(c=>c.value).join(' ');
    return (qualitative&&behavior.test(cells))||/시간|시각|구간|초|(?:^|[^a-z])(?:t|s)(?![a-z])/.test(cells);
  }))issues.push('표에 자기 선속을 비교할 시각 또는 시간 구간을 넣으세요.');
  if(rules.flux&&/무선\s*충전/.test(content)){
    const given=blocks.filter(b=>b.kind==='text').map(b=>b.text).join(' ');
    const sampled=filled.some(b=>new Set(b.table.cells.flat().flatMap(c=>String(c.value).match(/t_?\{?\d+|t[₁₂₃₄₅]/g)||[])).size>=2);
    const continuous=/부터.{0,40}까지.{0,45}(?:변하지|일정)|(?:내내|구간에서).{0,30}(?:일정|변하지)/;
    const assumesConstant=String(q.explanation||'').split('\n').some(line=>continuous.test(line)&&!/단정할 수 없|알 수 없|판단할 수 없|옳지 않|거짓/.test(line));
    if(sampled&&assumesConstant&&!/직류|내내|선형|일정하게\s*변|구간.{0,35}일정|전류.{0,20}일정/.test(given))
      issues.push('몇 시각의 전류가 같아도 그 사이에 일정했다고 단정할 수 없습니다. 구간 전체의 변화 조건을 지문에 명시하거나 전류의 변화 양상을 표로 제시하세요.');
  }
  if(/유도\s*전자기력/.test(content+' '+(q.explanation||'')+' '+(q.choices||[]).map(c=>typeof c==='string'?c:c.text).join(' '))&&/선속|기전력|코일/.test(brief))issues.push('유도 기전력과 전자기력을 구분해 용어를 확인하세요.');
  return issues;
}

// 모델이 JSON 안에서 한 번 더 이스케이프한 문자만 정리한다. 사용자 편집문, 키, 이미지 데이터는 변경하지 않는다.
export function normalizeGeneratedText(value){
  if(typeof value!=='string'||!value.includes('\\'))return value;
  const decoded=value.replace(/\\u([0-9a-fA-F]{4})/g,(token,hex)=>{
    const ch=String.fromCharCode(parseInt(hex,16));
    return /[가-힣ㄱ-ㅎㅏ-ㅣ①-⑳〈〉·≤≥−]/.test(ch)?ch:token;
  });
  const text=decoded!==value?decoded.replace(/\\\\(?=[a-zA-Z]+)/g,'\\'):decoded;
  return text.replace(/(?<!\\)\\n(?![a-zA-Z])/g,'\n');
}
export function normalizeCardSpec(a){
  const n=normalizeGeneratedText;
  const spec={...a,ask:n(a.ask),explanation:n(a.explanation),modelAnswer:n(a.modelAnswer),
    choices:Array.isArray(a.choices)?a.choices.map(n):a.choices,
    blocks:a.blocks?.map(b=>b&&({...b,text:n(b.text),
      ...(Array.isArray(b.lines)?{lines:b.lines.map(l=>l&&({...l,text:n(l.text)}))}:{}),
      ...(Array.isArray(b.rows)?{rows:b.rows.map(r=>Array.isArray(r)?r.map(n):r)}:{})}))};
  // 새 카드의 마지막 독립 글 칸이 발문 전체와 같을 때만 제거한다. 조건이 추가된 글은 유지한다.
  const last=spec.blocks?.at(-1);
  if(spec.blocks?.length>1&&last?.kind==='text'&&!last.label&&typeof spec.ask==='string'&&spec.ask.trim()&&
      typeof last.text==='string'&&last.text.trim()===spec.ask.trim())spec.blocks.pop();
  return spec;
}
export function normalizeDraftChange(c){
  if(!['explanation','passage','ask','bogi','choice','choices','block','modelAnswer'].includes(c?.path))return c;
  return {...c,value:normalizeGeneratedText(c.value)};
}

// 표는 자료를 비교할 때 쓴다. 고정 상수를 늘어놓는 표로 공간 관계를 대신하지 않는다.
export const visualGuidance='교사가 자료 형식을 지정하면 그대로 따른다. 기본적으로 위치·경로·장치 배치가 중요한 문항은 상황 그림을, 변화 양상이 핵심이면 그래프를 우선한다. 출발점·기준 위치·방향을 분명히 한다. 바닥 충돌에서 접촉력의 충격량을 구할 때는 충돌 중 중력의 충격량을 무시할 수 있는지 명시한다. 상수와 초기 조건은 지문에 자연스럽게 넣는다. 표만 있는 구성을 기본으로 삼지 않는다. 여러 실험·시점·대상의 값 자체를 비교해야 하거나 교사가 표를 요청할 때 표를 쓴다. 그림 없이도 불필요한 표를 추가하지 않는다.';
export function tableIssue(q,brief){
  const rules=briefRules(brief),blocks=q.blocks||[];
  const tables=blocks.filter(b=>b.kind==='table');
  if(!tables.length||rules.table===true||blocks.some(b=>b.kind==='figure')||q.figureSpecs?.length)return '';
  const text=blocks.filter(b=>b.kind==='text').map(b=>b.text).join(' ');
  const spatial=/절벽|선반|포물선|렌즈|광선|도르래|경사면|회로|장치의 배치/.test(text);
  const rows=tables[0].table?.cells||[];
  const headers=(rows[0]||[]).map(c=>String(c.value??'')).join(' ');
  const series=/시각|시간\s*[(（/]|실험\s*[(（]|구분|대상|측정\s*회|\(가\).*\(나\)/.test(headers);
  if(!rules.noPicture&&spatial&&!series)return '공간 관계를 표만으로 대신하지 말고 기준점과 배치가 드러나는 상황 그림을 요청하세요. 단순 수치는 지문에 넣으세요.';
  if(tables.length===1&&rows.length===2&&!series&&rows[1].length>=2&&rows[1].every(c=>/\d/.test(c.value)))
    return '고정된 수치를 한 줄로 나열한 표 대신 지문에 조건과 단위를 적으세요. 표를 가리키는 말도 함께 고치세요.';
  return '';
}

// 수직 충돌에서 접촉력의 충격량과 알짜 충격량을 동일시할 수 있는 조건.
export function impactIssue(q){
  const blocks=q.blocks||[];
  const given=[q.ask,...blocks.filter(b=>b.kind==='text').map(b=>b.text)].join(' ');
  const claims=[given,...blocks.flatMap(b=>(b.lines||[]).map(l=>l.text)),...(q.choices||[]).map(c=>c.text)].join(' ');
  if(!/충돌|튕|튀어/.test(given)||!/(?:선반|바닥|지면)(?:이|으로부터|에\s*의해).{0,32}충격량/.test(claims))return '';
  if(/충돌.{0,18}(?:순간적|시간.{0,10}(?:무시|짧|초|[0-9]))|(?:중력(?!\s*가속도)|무게|외력)(?:의?\s*(?:영향|충격량))?(?:을|를|은|는|이|도)?\s*(?:무시|고려하지|영향이 없)/.test(given))return '';
  return '접촉력이 준 충격량과 알짜 충격량을 구분하세요. 충돌 중 중력의 충격량을 무시하는지 또는 충돌 시간을 조건에 명시하세요.';
}
