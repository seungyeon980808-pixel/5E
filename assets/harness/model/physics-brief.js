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
    if(noVisuals.test(text)||noPicture.test(text))rules.noPicture=true;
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
