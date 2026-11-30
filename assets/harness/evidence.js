// 1.8.0 하네스 근거 자료(11-29): 2015 개정 교육과정 · 성취기준 해설·범위 · 평가원 기출 분석 카드 · 평가원 문장.
// 자료는 ./data/(scripts/build-harness-kice.py가 만든다). 원문 문항은 싣지 않고 5e-exam-pdf 정적 주소에서 받는다.
// 브라우저와 Node 둘 다에서 쓴다(Node는 setLoader로 파일 읽기를 넘긴다). 이상한 입력에도 던지지 않는다.

export const SUBJECTS={p1:'물리학Ⅰ',p2:'물리학Ⅱ',c1:'화학Ⅰ',c2:'화학Ⅱ',b1:'생명과학Ⅰ',b2:'생명과학Ⅱ',e1:'지구과학Ⅰ',e2:'지구과학Ⅱ'};
const ORIGINAL_HOST='https://5e-exam-pdf.5e-desktop.workers.dev/q/';

let loader=p=>fetch(new URL('./data/'+p,import.meta.url)).then(r=>{if(!r.ok)throw new Error('근거 자료를 읽지 못했다: '+p+' '+r.status);return r.json();});
export function setLoader(fn){loader=fn;memo.clear();}
const memo=new Map();
const once=(key,fn)=>{if(!memo.has(key))memo.set(key,Promise.resolve().then(fn).catch(e=>{memo.delete(key);throw e;}));return memo.get(key);};

// ── 글 다듬기(파이썬 문장은행/build.py의 plain·tpl과 같은 규칙) ──
export function plain(s){
  return String(s??'').replace(/[-�]/g,'').replace(/\\(text|mathrm|rm|operatorname)\s*/g,'')
    .replace(/\$([^$]*)\$/g,(_,m)=>m.replace(/[{}\\]/g,'')).replace(/\s+/g,' ').trim();
}
export function tpl(s){
  let t=plain(s).replace(/\s*=\s*/g,'=').replace(/\([가-하]\)/g,'(가)').replace(/[㉠-㉭]/g,'㉠').replace(/\d+(\.\d+)?/g,'#');
  t=t.replace(/(?<![A-Za-z])[A-Z](?![A-Za-z])/g,'X').replace(/(?<![A-Za-z])[a-z](_?[A-Za-z0-9]*)?(?![A-Za-z])/g,'v');
  return t.replace(/(X|v)(\s*[,와과]\s*(X|v))+/g,'X들');
}
const squash=s=>String(s??'').normalize('NFC').replace(/\s+/g,'');
const words=s=>[...new Set(plain(s).toLowerCase().split(/[\s,·.()「」『』\[\]<>~/?!:;'"]+/).filter(w=>w.length>=2))];
const grams=t=>{t=` ${t} `;const g=new Set();for(let i=0;i<t.length-2;i++)g.add(t.slice(i,i+3));return g;};
const cos=(a,b)=>{let n=0;for(const x of a)if(b.has(x))n++;return n?n/Math.sqrt(a.size*b.size):0;};

// 기출 id(p1_2025_11_05) → 사람이 읽는 이름
export function kiceTitle(id){
  const m=/^([pcbe][12])_(\d{4})_(\d{2})_(\d{2})$/.exec(String(id||''));if(!m)return String(id||'');
  const exam=m[3]==='11'?'수능':`${Number(m[3])}월 모평`;return `${m[2]}학년도 ${exam} ${SUBJECTS[m[1]]} ${Number(m[4])}번`;
}
export const originalUrl=id=>/^[\w.-]+$/.test(String(id||''))?ORIGINAL_HOST+encodeURIComponent(id)+'.json':null;

// 과목 이름 → 코드들(물리학Ⅰ·물리1·물리 I·p1 / 「물리」만 쓰면 Ⅰ·Ⅱ 둘 다)
export function subjectCodes(subject){
  const s=squash(subject).replace(/I{2}|2$/,'Ⅱ').replace(/I$|1$/,'Ⅰ');if(!s)return Object.keys(SUBJECTS);
  if(SUBJECTS[s.toLowerCase()])return [s.toLowerCase()];
  const fam={물리:'p',화학:'c',생명:'b',생물:'b',지구:'e',지과:'e'};const f=Object.entries(fam).find(([k])=>s.includes(k));if(!f)return [];
  const lv=/Ⅱ/.test(s)?'2':/Ⅰ/.test(s)?'1':'';return Object.keys(SUBJECTS).filter(c=>c[0]===f[1]&&(!lv||c[1]===lv));
}

// ── 교육과정 2015 · 2022 해설 ──
const load2015=()=>once('c2015',()=>loader('curriculum-2015.json'));
const loadNotes22=()=>once('n2022',()=>loader('curriculum-notes-2022.json'));
export async function notes2022(code){try{const d=await loadNotes22();return d.notes[normCode(code)]||null;}catch{return null;}}
const normCode=c=>{const k=squash(c).replace(/^\[+|\]+$/g,'');return k?'['+k+']':'';};
// 2015 개정 성취기준 찾기: code가 있으면 그것, 없으면 낱말 겹침 순.
export async function find2015({query,code,subject,limit=5}={}){
  try{const d=await load2015();const items=d.items||[];const lim=Math.max(1,Math.min(10,Number(limit)||5));
    const cc=normCode(code||'');if(cc){const hit=items.filter(x=>squash(x.c)===squash(cc));if(hit.length)return hit.map(out15);}
    const sq=squash(subject).replace(/1$/,'Ⅰ').replace(/2$/,'Ⅱ');const ws=words(query);
    const pool=items.filter(x=>!sq||squash(x.course).includes(sq)||squash(x.course).replace('생명과학','생과')===sq);
    if(!ws.length)return pool.slice(0,lim).map(out15);
    return pool.map(x=>{const hay=plain(`${x.t} ${x.unit} ${(x.commentary||[]).join(' ')}`).toLowerCase();return [ws.reduce((n,w)=>n+(hay.includes(w)?(x.t.includes(w)?2:1):0),0),x];})
      .filter(([n])=>n>0).sort((a,b)=>b[0]-a[0]).slice(0,lim).map(([,x])=>out15(x));
  }catch{return [];}
}
const out15=x=>({code:x.c,edition:'2015 개정',course:x.course,unit:x.unit,text:x.t,...(x.commentary?{commentary:x.commentary}:{}),...(x.limits?{limits:x.limits}:{})});

// ── 평가원 기출 분석 카드(2018~2027학년도) ──
const loadCards=code=>once('cards-'+code,()=>loader(`kice/cards-${code}.json`).then(d=>d.cards||[]));
export async function cardById(id){const m=/^([pcbe][12])_/.exec(String(id||''));if(!m)return null;try{return (await loadCards(m[1])).find(c=>c.id===id)||null;}catch{return null;}}
// query: 개념·소재 낱말 · code: 2015 성취기준 코드 · technique: 〈보기〉 거짓을 만든 수법 · year: 이 해 이후
export async function findKice({query,subject,code,technique,since,limit=5}={}){
  try{const codes=subjectCodes(subject);if(!codes.length)return {results:[],note:'과목을 알아보지 못했어요(물리학Ⅰ·화학Ⅱ처럼).'};
    const lim=Math.max(1,Math.min(10,Number(limit)||5)),cc=normCode(code||''),ws=words(query),tq=squash(technique);
    const all=(await Promise.all(codes.map(loadCards))).flat();
    let pool=all.filter(c=>(!cc||squash(c.std)===squash(cc))&&(!since||c.year>=Number(since)));
    const scored=pool.map(c=>{const st=tq?c.statements.filter(s=>s.truth===false&&squash(s.technique).includes(tq)):[];
      if(tq&&!st.length)return null;
      const core=plain([c.concepts.join(' '),c.keyIdea,c.template,c.trap].join(' ')).toLowerCase(),more=plain([c.skeleton,c.ask,c.statements.map(s=>s.text).join(' '),c.materials.map(m=>m.what).join(' ')].join(' ')).toLowerCase();
      const n=ws.length?ws.reduce((a,w)=>a+(core.includes(w)?2:more.includes(w)?1:0),0):1;return n>0?{c,n,st}:null;}).filter(Boolean)
      .sort((a,b)=>b.n-a.n||b.c.year-a.c.year);
    const L=scored.map(x=>x.c),cnt=(f,n=8)=>{const m=new Map();for(const c of L)for(const v of [].concat(f(c)).filter(v=>v!=null&&v!==''))m.set(v,(m.get(v)||0)+1);return Object.fromEntries([...m].sort((a,b)=>b[1]-a[1]).slice(0,n));};
    // 경향 질문을 한 번에: 찾은 전체(상위 몇 개가 아니라)의 해마다·시험·번호·배점·자료 종류·출제 틀·거짓 수법·성취기준 분포
    const summary=L.length?{count:L.length,byYear:Object.fromEntries(Object.entries(cnt(c=>c.year,20)).sort()),byExam:cnt(c=>c.exam,3),byPoints:cnt(c=>c.points!=null?c.points+'점':null,4),
      byNumber:cnt(c=>c.no<=5?'1~5번':c.no<=10?'6~10번':c.no<=15?'11~15번':'16~20번',4),materials:cnt(c=>c.materials.map(m=>m.kind),8),templates:cnt(c=>c.template,6),
      falseTechniques:cnt(c=>c.statements.filter(s=>s.truth===false).map(s=>s.technique),8),difficulty:cnt(c=>c.diff,4),...(cc?{}:{byStandard:cnt(c=>c.std,40)})}:null;
    // 과목 하나를 통째로 볼 때(낱말·코드 없음): 한 번도 안 나온 2015 성취기준도 알려 준다
    let unused;if(!cc&&!ws.length&&!tq&&codes.length===1){try{const d=await load2015();const used=new Set(L.map(c=>squash(c.std)));unused=d.items.filter(x=>x.course===SUBJECTS[codes[0]]&&!used.has(squash(x.c))).map(x=>({code:x.c,text:x.t}));}catch{}}
    return {total:scored.length,years:'2018~2027학년도 평가원(모평·수능)',summary,...(unused?{neverAsked:unused}:{}),results:scored.slice(0,lim).map(({c,st})=>cardBrief(c,st))};
  }catch(e){return {results:[],error:String(e?.message||e)};}
}
function cardBrief(c,st=[]){
  return {ref:c.id,title:c.title,points:c.points,standard:c.std,difficulty:c.diff,concepts:c.concepts,template:c.template,keyIdea:c.keyIdea,trap:c.trap,ask:plain(c.ask),
    statements:(st.length?st:c.statements).slice(0,st.length?4:3).map(s=>({label:s.label,text:plain(s.text),truth:s.truth,technique:s.technique,why:plain(s.why).slice(0,110)})),
    materials:c.materials.map(m=>m.kind).filter(Boolean)};
}
// 성취기준 하나가 10년 동안 어떻게 나왔나(횟수·해마다·자료 종류·출제 틀·거짓 수법)
export async function standardStats(code,subject){
  try{const cc=normCode(code);const codes=subject?subjectCodes(subject):Object.keys(SUBJECTS).filter(k=>{const m=/\[12(물리|화학|생과|지과)(Ⅰ|Ⅱ)/.exec(cc);return m&&k[0]==={물리:'p',화학:'c',생과:'b',지과:'e'}[m[1]]&&k[1]===(m[2]==='Ⅰ'?'1':'2');});
    if(!codes.length)return null;const L=(await Promise.all(codes.map(loadCards))).flat().filter(c=>squash(c.std)===squash(cc));
    const count=f=>{const m=new Map();for(const c of L)for(const v of [].concat(f(c)).filter(Boolean))m.set(v,(m.get(v)||0)+1);return [...m].sort((a,b)=>b[1]-a[1]).slice(0,8);};
    return {code:cc,items:L.length,byYear:Object.fromEntries(count(c=>String(c.year)).sort()),materials:count(c=>c.materials.map(m=>m.kind)),templates:count(c=>c.template),
      falseTechniques:count(c=>c.statements.filter(s=>s.truth===false).map(s=>s.technique)),recent:L.sort((a,b)=>b.year-a.year).slice(0,5).map(c=>({ref:c.id,title:c.title}))};
  }catch{return null;}
}

// ── 평가원 문장: 이 문장(발문·조건·보기·선지)이 평가원에서 몇 번 나왔나 + 가장 비슷한 실제 문장 ──
const loadPhrases=()=>once('phrases',async()=>{const d=await loader('kice/phrases.json');
  const rows=d.rows.map(([id,kind,label,text])=>{const t=tpl(text);return {id,kind,label,text,tpl:t,g:null};});
  const byTpl=new Map();for(const r of rows){const k=r.kind+'|'+r.tpl;byTpl.set(k,(byTpl.get(k)||0)+1);}
  return {rows,byTpl,hakOnly:d.hakOnly||{},hakCount:d.hakCount||{}};});
const KIND={발문:'발문',ask:'발문',조건:'조건',보기:'보기',bogi:'보기',선지:'선지',choice:'선지'};
export async function checkPhrases(texts,kind,subject){const list=[].concat(texts||[]).map(t=>String(t||'').trim()).filter(Boolean).slice(0,10);
  if(!list.length)return {error:'문장이 비었어요.'};const results=[];for(const t of list)results.push({text:t,...await checkPhrase(t,kind,list.length>1?3:5,subject)});
  return {results,scope:'평가원 2007~2027학년도 발문·조건·〈보기〉·선지 약 3만 8천 문장(기호·수를 자리표로 바꿔 같은 꼴을 셈)',howToSay:'「평가원 ○회(학평 ○회)」처럼 말한다. 같은 꼴이 없는 문장이 여럿이면 한 줄로 묶는다. ending은 끝맺음이 같은 평가원 문장 수(예: 「~을 알 수 있다」는 〈보기〉 1만 9천 개 중 22개) — 드문 끝맺음은 고칠 근거로 쓴다.'};}
export async function checkPhrase(text,kind,nearN=5,subject){
  try{const P=await loadPhrases();const t=tpl(text),k=KIND[kind]||guessKind(text);if(!t)return {error:'문장이 비었어요.'};
    const key=k+'|'+t,kice=P.byTpl.get(key)||0,hak=P.hakOnly[key]||P.hakCount[key]||0;// hak = 학평에서 같은 꼴 횟수
    // 과목을 주면 그 과목 문장에서 먼저 비슷한 것을 찾는다(물리 문장에 화학 예시가 붙던 것). 횟수(kiceCount)는 전 과목 그대로.
    const fam=subject?subjectCodes(subject):[];const all=P.rows.filter(r=>r.kind===k),mine=fam.length?all.filter(r=>fam.includes(r.id.slice(0,2))):[];
    const qg=grams(t),pool=mine.length>=50?mine:all;
    const near=[],seen=new Set();for(const r of pool){r.g||=grams(r.tpl);r.s=cos(qg,r.g);}
    for(const r of pool.slice().sort((a,b)=>b.s-a.s)){if(seen.has(r.tpl))continue;seen.add(r.tpl);near.push({ref:r.id,title:kiceTitle(r.id),text:r.text,sameForm:P.byTpl.get(r.kind+'|'+r.tpl)||1,similarity:+r.s.toFixed(2)});if(near.length>=nearN)break;}
    const verdict=kice>=3?'평가원에서 여러 번 쓴 꼴':kice>0?'평가원에서 드물게 쓴 꼴':hak>=3?'학평에서만 쓰는 꼴(평가원은 안 씀)':'평가원에 같은 꼴 없음 — 가장 비슷한 평가원 문장을 보세요';
    // 끝맺음(마지막 두 어절) 횟수 — 판단 어미(「~을 알 수 있다」 등)가 평가원에 얼마나 드문지 근거로 쓴다.
    const ws=plain(text).replace(/[.。]\s*$/,'').split(' '),take=ws.length>=3&&ws.at(-2).length<=1?3:2;// 「알 수 있다」처럼 가운데가 한 글자면 세 어절
    const end=ws.slice(-take).join(' ').replace(/^[^가-힣]+/,'');let ending=null;
    if(end.length>=3){const sameKind=all.length,n=all.filter(r=>r.text.replace(/[.。]\s*$/,'').endsWith(end)).length;ending={ending:end,kiceCount:n,ofKind:sameKind,rate:+(100*n/sameKind).toFixed(2)};}
    return {kind:k,kiceCount:kice,hakCount:hak,verdict,closestKice:near,...(ending?{ending}:{})};
  }catch(e){return {error:String(e?.message||e)};}
}
const guessKind=s=>/고른 것은\?|것은\?$|\?$/.test(s)?'발문':/^\(단,/.test(s)?'조건':'보기';


// ── 2015↔2022 대응 · 2028 수능 통합과학 예시문항(11-30) ──
const loadMap=()=>once('map1522',async()=>{const d=await loader('curriculum-map-2015-2022.json');const fwd=new Map(),back=new Map();
  for(const x of d.map||[]){fwd.set(squash(x.from),x);for(const t of x.to||[]){const k=squash(t.code);if(!back.has(k))back.set(k,[]);back.get(k).push({code:x.from,degree:t.degree});}}return {fwd,back};});
// 2015 코드면 → 2022 어디로, 2022 코드면 ← 2015 어디서(AI가 원문으로 만든 대응 · 참고용)
export async function mapEditions(code){try{const M=await loadMap(),k=squash(normCode(code));const f=M.fwd.get(k);if(f)return {to2022:(f.to||[]).map(t=>({code:t.code,degree:t.degree})),status:f.status,why:f.why};
  const b=M.back.get(k);return b?{from2015:b}:null;}catch{return null;}}
const loadSamples=()=>once('s2028',()=>loader('kice/samples-2028.json'));
export async function samples2028(code){try{const d=await loadSamples(),k=squash(normCode(code));
  const items=(d.items||[]).filter(x=>(x.standards||[]).some(s=>squash(s.code)===k)).map(x=>({ref:x.id,title:sampleTitle(x.id),answer:x.answer,points:x.points??null,intent:x.intent,behavior:x.behavior}));
  const exam=(d.exam2504||[]).filter(x=>x.standards.some(c=>squash(c)===k)).map(x=>({no:x.no,answer:x.answer,points:x.points}));
  return items.length||exam.length?{items,examNos:exam}:null;}catch{return null;}}
export function sampleTitle(id){const m=/^s2028_(2409|2504)_(\d+)$/.exec(String(id||''));return m?`2028 수능 예시문항(${m[1]==='2409'?'2024-09':'2025-04'} 안내) ${m[2]}번`:String(id||'');}
export async function sampleById(id){try{return ((await loadSamples()).items||[]).find(x=>x.id===id)||null;}catch{return null;}}

// ── 화면: 답 글 속 [근거:코드] · [기출:id]를 눌러 볼 수 있는 칩으로 ──
export function citeHtml(html){
  return String(html).replace(/\[근거:\s*([^\]]+?)\]/g,(_,c)=>`<button class="cite" data-std="${c.trim()}" title="원문 보기">근거 ${c.trim()}</button>`)
    .replace(/\[기출:\s*([pcbe][12]_\d{4}_\d{2}_\d{2})\]/g,(_,id)=>`<button class="cite kice" data-kice="${id}" title="원문 문항 보기">${kiceTitle(id)}</button>`)
    .replace(/\[(?:기출|예시):\s*(s2028_(?:2409|2504)_\d+)\]/g,(_,id)=>`<button class="cite kice" data-sample="${id}" title="예시문항 보기">${sampleTitle(id)}</button>`);
}
