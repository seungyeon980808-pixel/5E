// 1.8.0 하네스 근거 자료(11-29): 2015 개정 교육과정 · 성취기준 해설·범위 · 평가원 기출 분석 카드 · 평가원 문장.
// 자료는 ./data/(scripts/build-harness-kice.py가 만든다). 원문 문항은 싣지 않고 5e-exam-pdf 정적 주소에서 받는다.
// 브라우저와 Node 둘 다에서 쓴다(Node는 setLoader로 파일 읽기를 넘긴다). 이상한 입력에도 던지지 않는다.

export const SUBJECTS={p1:'물리학Ⅰ',p2:'물리학Ⅱ',c1:'화학Ⅰ',c2:'화학Ⅱ',b1:'생명과학Ⅰ',b2:'생명과학Ⅱ',e1:'지구과학Ⅰ',e2:'지구과학Ⅱ'};
const ORIGINAL_HOST='https://5e-exam-pdf.5e-desktop.workers.dev/q/';

let loader=p=>fetch(new URL('./data/'+p,import.meta.url)).then(r=>{if(!r.ok)throw new Error('근거 자료를 읽지 못했다: '+p+' '+r.status);return r.json();});
export function setLoader(fn){loader=fn;memo.clear();}
const memo=new Map();
// 평가 실행 때만(평가체계/run.cjs가 globalThis.__5eEvalExclude에 넣음): 검토할 문항 자신을 근거에서 뺀다(정답 누출 막기). 평소엔 비어 있다.
const evalSkip=id=>{const x=globalThis.__5eEvalExclude;return !!(x&&x.has&&x.has(id));};
const once=(key,fn)=>{if(!memo.has(key))memo.set(key,Promise.resolve().then(fn).catch(e=>{memo.delete(key);throw e;}));return memo.get(key);};

// ── 글 다듬기(파이썬 문장은행/build.py의 plain·tpl과 같은 규칙) ──
export function plain(s){
  return String(s??'').replace(/[-�]/g,'').replace(/\\(text|mathrm|rm|operatorname)\s*/g,'')
    .replace(/\$([^$]*)\$/g,(_,m)=>m.replace(/[{}\\]/g,'')).replace(/\s+/g,' ').trim();
}
export function tpl(s){
  let t=plain(s).replace(/[〈＜]/g,'<').replace(/[〉＞]/g,'>').replace(/\s*\[\d점\]\s*$/,'').replace(/^\s*(?:[ㄱ-ㅎ]\s*[.)]|[①-⑤]|\(?[가-하]\))\s+/,'').replace(/\s*[.。?？]\s*$/,'').replace(/\s*=\s*/g,'=').replace(/\([가-하]\)/g,'(가)').replace(/[㉠-㉭]/g,'㉠').replace(/\d+(\.\d+)?/g,'#');
  t=t.replace(/(?<![A-Za-z])[A-Z](?![A-Za-z])/g,'X').replace(/(?<![A-Za-z])[a-z](_?[A-Za-z0-9]*)?(?![A-Za-z])/g,'v');
  return t.replace(/(X|v)(\s*[,와과]\s*(X|v))+/g,'X들');
}
const squash=s=>String(s??'').normalize('NFC').replace(/\s+/g,'');
const JOSA=/(으로|에서|에게|까지|부터|이랑|하고|이나|은|는|이|가|을|를|의|에|와|과|로|도|만|랑)$/;
const STOP=new Set(['기출','문제','문항','찾아줘','찾아','보여줘','보여','평가원','수능','모평','관련','관련된','나온','나왔어','나왔나','출제','몇','번','다','좀','있어','있는','거','것','어떤','알려줘','물1','물2','화1','화2','생1','생2','지1','지2','물리학','화학','생명과학','지구과학','물리','생명','지구','과학']);
const tokens=s=>plain(s).toLowerCase().split(/[\s,·.()「」『』\[\]<>~/?!:;'"]+/).map(w=>w.length>=3?w.replace(JOSA,''):w).filter(w=>w.length>=2&&!STOP.has(w)&&!/^(물리학|화학|생명과학|지구과학)[ⅰⅱ12i]*$/.test(w));
const words=s=>[...new Set(tokens(s))];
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
  const raw=squash(subject).toLowerCase();if(SUBJECTS[raw])return [raw];
  const s=squash(subject).replace(/^(물|화|생|지)(?=[12ⅠⅡI])/,(m)=>({물:'물리',화:'화학',생:'생명',지:'지구'})[m]).replace(/I{2}|2$/,'Ⅱ').replace(/I$|1$/,'Ⅰ');if(!s)return Object.keys(SUBJECTS);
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
// 12-14 수동 출제: 과목의 단원 목록(자료 순서 그대로). 과목 이름은 정확히 같아야 한다(물리학Ⅱ ≠ 물리학Ⅰ).
export async function units2015(course){try{const d=await load2015();return [...new Set((d.items||[]).filter(x=>x.course===course).map(x=>x.unit).filter(Boolean))];}catch{return [];}}
export async function find2015({query,code,subject,unit,limit=5}={}){
  try{const d=await load2015();const items=d.items||[];const lim=Math.max(1,Math.min(10,Number(limit)||5));
    const cc=normCode(code||'');if(cc){const hit=items.filter(x=>squash(x.c)===squash(cc));return hit.map(out15);}// 없는 코드면 빈 결과(엉뚱한 성취기준을 돌려주지 않음)
    const sq=squash(subject).replace(/1$/,'Ⅰ').replace(/2$/,'Ⅱ');const ws=words(query);
    // 12-14: unit을 주면 그 단원만(수동 출제에서 고른 단원 밖 성취기준을 추천하지 않게)
    const pool=items.filter(x=>(!sq||squash(x.course).includes(sq)||squash(x.course).replace('생명과학','생과')===sq)&&(!unit||squash(x.unit)===squash(unit)));
    if(!ws.length)return pool.slice(0,lim).map(out15);
    // 11-30 밤: IDF · 붙여 쓴 말(공백 뗀 글) · 성취기준 글에 있으면 2배
    const H=x=>x.__h||(x.__h=(()=>{const t=plain(x.t).toLowerCase(),o=plain(`${x.unit} ${(x.commentary||[]).join(' ')} ${(x.limits||[]).join(' ')}`).toLowerCase();return {t,o,tS:t.replace(/\s+/g,''),oS:o.replace(/\s+/g,'')};})());
    const hit=(h,w)=>h.t.includes(w)||h.tS.includes(w)?2:h.o.includes(w)||h.oS.includes(w)?1:0;
    const idf=new Map(ws.map(w=>{let df=0;for(const x of pool)if(hit(H(x),w))df++;return [w,Math.log((pool.length+1)/(df+1))+0.1];}));
    // 11-30 밤: 그 성취기준으로 실제 출제된 평가원 문항의 개념 낱말도 본다(교사 말 「충돌」「광전 효과」가 성취기준 글엔 없을 때) — 0.7배
    let XT={};try{XT=(await loadStdTerms()).std||{};}catch{}
    const xhit=(x,w)=>(XT[x.c]||[]).some(([id,t])=>!evalSkip(id)&&(t.toLowerCase().includes(w)||t.replace(/\s+/g,'').toLowerCase().includes(w)))?0.7:0;
    // 단원 안에서 일반 낱말 여러 개보다 본문에 그대로 나오는 연속어(역학적 에너지 등)를 우선한다.
    const ordered=unit?tokens(query):[],pairs=[],seen=new Set();
    for(let i=1;i<ordered.length;i++){
      const a=ordered[i-1],b=ordered[i];
      if(a===b||a.length+b.length<5||seen.has(a+' '+b))continue;
      seen.add(a+' '+b);pairs.push([a,b]);
    }
    const phraseScore=h=>pairs.reduce((score,[a,b])=>score+(h.tS.includes(a+b)?2*(idf.get(a)+idf.get(b)):0),0);
    return pool.map(x=>{const h=H(x);return [phraseScore(h)+ws.reduce((n,w)=>n+Math.max(hit(h,w),xhit(x,w))*idf.get(w),0),x];})
      .filter(([n])=>n>0).sort((a,b)=>b[0]-a[0]).slice(0,lim).map(([,x])=>out15(x));
  }catch{return [];}
}
const loadStdTerms=()=>once('stdterms',()=>loader('kice/std-terms.json'));
const out15=x=>({code:x.c,edition:'2015 개정',course:x.course,unit:x.unit,text:x.t,...(x.commentary?{commentary:x.commentary}:{}),...(x.limits?{limits:x.limits}:{})});

// ── 평가원 기출 분석 카드(2018~2027학년도) ──
const loadCards=code=>once('cards-'+code,()=>Promise.all([loader(`kice/cards-${code}.json`),loadTpl().catch(()=>null)]).then(([d,T])=>{const cs=d.cards||[];if(T)for(const c of cs){const k=T.card[c.id];if(k)c.frame=T.names[k];}return cs;}));
// 11-30 밤(군집): 문항마다 제각각인 출제 틀 이름(4,372장에 4,313가지)을 과목마다 45개 「출제 틀 묶음」으로 — 경향 분포는 묶음으로 센다
const loadTpl=()=>once('tplc',()=>loader('kice/frames.json'));
export async function cardById(id){const m=/^([pcbe][12])_/.exec(String(id||''));if(!m)return null;try{return (await loadCards(m[1])).find(c=>c.id===id)||null;}catch{return null;}}
// query: 개념·소재 낱말 · code: 2015 성취기준 코드 · technique: 〈보기〉 거짓을 만든 수법 · year: 이 해 이후
export async function findKice({query,subject,code,technique,since,limit=5,offset=0}={}){
  try{const codes=subjectCodes(subject);if(!codes.length)return {results:[],note:'과목을 알아보지 못했어요(물리학Ⅰ·화학Ⅱ처럼).'};
    const lim=Math.max(1,Math.min(10,Number(limit)||5)),cc=normCode(code||''),ws=words(query),tq=squash(technique);
    const all=(await Promise.all(codes.map(loadCards))).flat().filter(c=>!evalSkip(c.id));
    let pool=all.filter(c=>(!cc||squash(c.std)===squash(cc))&&(!since||c.year>=Number(since)));
    // 11-30 밤: 낱말마다 IDF(드문 낱말일수록 무겁게) · 붙여 쓴 말도(공백 뗀 글에서) · 경향 횟수는 가장 잘 맞는 것의 절반 이상만 센다(낱말 하나만 걸린 문항으로 부풀지 않게)
    const hay=c=>c.__hay||(c.__hay=(()=>{const core=plain([c.concepts.join(' '),c.keyIdea,c.template,c.trap].join(' ')).toLowerCase(),more=plain([c.skeleton,c.ask,c.statements.map(s=>s.text).join(' '),c.materials.map(m=>m.what).join(' ')].join(' ')).toLowerCase();return {core,more,coreSq:core.replace(/\s+/g,''),moreSq:more.replace(/\s+/g,'')};})());
    const has=(h,w)=>h.core.includes(w)||h.coreSq.includes(w)?2:h.more.includes(w)||h.moreSq.includes(w)?1:0;
    const idf=new Map(ws.map(w=>{let df=0;for(const c of all)if(has(hay(c),w))df++;return [w,Math.log((all.length+1)/(df+1))];}));
    const idfSum=[...idf.values()].reduce((a,b)=>a+b,0)||1;
    let scored=pool.map(c=>{const st=tq?c.statements.filter(s=>s.truth===false&&squash(s.technique).includes(tq)):[];
      if(tq&&!st.length)return null;const h=hay(c);
      const n=ws.length?ws.reduce((a,w)=>a+has(h,w)*idf.get(w),0):1,cov=ws.length?ws.reduce((a,w)=>a+(has(h,w)?idf.get(w):0),0)/idfSum:1;return n>0?{c,n,st,cov}:null;}).filter(Boolean)
      .sort((a,b)=>b.n-a.n||b.c.year-a.c.year);
    // 11-30 밤(임베딩): 낱말 상위 PRF_K개 문항의 임베딩 평균과 가까운 문항을 RRF로 섞어 순위만 다듬는다(질문 임베딩 모델 없이 · 횟수·분포는 낱말 기준 그대로)
    let ranked=scored;if(ws.length&&scored.length&&!tq){try{ranked=await prfRerank(scored,pool,codes);}catch{}}
    // 12-01(안4): 횟수는 질문 낱말(IDF 가중)을 대부분 덮는 문항만 센다(가장 많이 덮은 문항의 COUNT.cover배 이상) — 흔한 낱말 하나만 걸린 문항은 빠진다. 순위(results)는 위 그대로.
    if(ws.length&&scored.length){const top=scored[0].n,mc=Math.max(...scored.map(x=>x.cov));scored=scored.filter(x=>x.cov>=mc*COUNT.cover&&x.n>=top*COUNT.minTop);}
    const L=scored.map(x=>x.c),cnt=(f,n=8)=>{const m=new Map();for(const c of L)for(const v of [].concat(f(c)).filter(v=>v!=null&&v!==''))m.set(v,(m.get(v)||0)+1);return Object.fromEntries([...m].sort((a,b)=>b[1]-a[1]).slice(0,n));};
    // 경향 질문을 한 번에: 찾은 전체(상위 몇 개가 아니라)의 해마다·시험·번호·배점·자료 종류·출제 틀·거짓 수법·성취기준 분포
    const summary=L.length?{count:L.length,byYear:Object.fromEntries(Object.entries(cnt(c=>c.year,20)).sort()),byExam:cnt(c=>c.exam,3),byPoints:cnt(c=>c.points!=null?c.points+'점':null,4),
      byNumber:cnt(c=>c.no<=5?'1~5번':c.no<=10?'6~10번':c.no<=15?'11~15번':'16~20번',4),materials:cnt(c=>c.materials.map(m=>m.kind),8),frames:cnt(c=>c.frame||c.template,6),
      falseTechniques:cnt(c=>c.statements.filter(s=>s.truth===false).map(s=>s.technique),8),difficulty:cnt(c=>c.diff,4),...(cc?{}:{byStandard:cnt(c=>c.std,40)})}:null;
    // 12-01(안4): 「몇 번」 질문용 — byStandard 1위 성취기준의 전체 문항 수(낱말이 안 걸린 문항까지, code로 다시 부른 것과 같은 수)
    if(summary&&!cc&&ws.length){const t=Object.keys(summary.byStandard||{})[0];if(t)summary.countTopStandard={code:t,count:pool.filter(c=>squash(c.std)===squash(t)).length};}
    // 과목 하나를 통째로 볼 때(낱말·코드 없음): 한 번도 안 나온 2015 성취기준도 알려 준다
    let unused;if(!cc&&!ws.length&&!tq&&codes.length===1){try{const d=await load2015();const used=new Set(L.map(c=>squash(c.std)));unused=d.items.filter(x=>x.course===SUBJECTS[codes[0]]&&!used.has(squash(x.c))).map(x=>({code:x.c,text:x.t}));}catch{}}
    return {total:scored.length,years:'2018~2027학년도 평가원(모평·수능)',summary,...(unused?{neverAsked:unused}:{}),hasMore:ranked.length>offset+lim,results:ranked.slice(offset,offset+lim).map(({c,st})=>cardBrief(c,st))};
  }catch(e){return {results:[],error:String(e?.message||e)};}
}
export const PRF={K:2,W:0.3,depth:20};// 평가 스크립트가 바꿔 볼 수 있게 내보냄
export const COUNT={cover:0,minTop:0.5};// 12-01(안4): 횟수로 셀 문항 기준(질문 낱말 IDF 덮은 비율 · 최고 점수 대비)
const loadVec=code=>once('vec-'+code,async()=>{const d=await loader(`kice/vec-${code}.json`);const raw=atob(d.b64),a=new Int8Array(raw.length);for(let i=0;i<raw.length;i++)a[i]=raw.charCodeAt(i)<<24>>24;const at=new Map(d.ids.map((id,i)=>[id,i]));return {dim:d.dim,a,at};});
async function prfRerank(scored,pool,codes){
  const V=await Promise.all(codes.map(loadVec)),find=id=>{for(const v of V){const i=v.at.get(id);if(i!=null)return [v,i];}return null;};
  const seeds=scored.slice(0,PRF.K).map(x=>find(x.c.id)).filter(Boolean);if(!seeds.length)return scored;const dim=V[0].dim,cen=new Float32Array(dim);
  for(const [v,i] of seeds)for(let d=0;d<dim;d++)cen[d]+=v.a[i*dim+d];
  const dense=pool.map(c=>{const f=find(c.id);if(!f)return null;const [v,i]=f;let s=0;for(let d=0;d<dim;d++)s+=cen[d]*v.a[i*dim+d];return {c,s};}).filter(Boolean).sort((a,b)=>b.s-a.s).slice(0,PRF.depth);
  const sc=new Map(),add=(c,r,w)=>sc.set(c.id,{c,v:(sc.get(c.id)?.v||0)+w/(60+r+1)});scored.slice(0,PRF.depth).forEach((x,r)=>add(x.c,r,1));dense.forEach((x,r)=>add(x.c,r,PRF.W));
  const st=new Map(scored.map(x=>[x.c.id,x.st]));return [...sc.values()].sort((a,b)=>b.v-a.v).map(x=>({c:x.c,st:st.get(x.c.id)||[]})).concat(scored.slice(PRF.depth)).filter((x,i,arr)=>arr.findIndex(y=>y.c.id===x.c.id)===i);
}
function cardBrief(c,st=[]){
  return {ref:c.id,title:c.title,points:c.points,standard:c.std,difficulty:c.diff,concepts:c.concepts,template:c.template,...(c.frame?{frame:c.frame}:{}),keyIdea:c.keyIdea,trap:c.trap,ask:plain(c.ask),
    statements:(st.length?st:c.statements).slice(0,st.length?4:3).map(s=>({label:s.label,text:plain(s.text),truth:s.truth,technique:s.technique,why:plain(s.why).slice(0,110)})),
    materials:c.materials.map(m=>m.kind).filter(Boolean)};
}
// 11-30 밤(행렬 분해): 이 성취기준에서 많이 쓴 (자료 형식, 사고 유형) 조합과 아직 안 쓴 그럴듯한 조합 — 새 문항 아이디어·기출 겹침 피하기용
const loadCombos=()=>once('combos',()=>loader('kice/combo-suggest.json'));
async function comboFor(code){try{const x=(await loadCombos()).std[normCode(code)];return x?{combosUsed:x.used.map(([k,t,n])=>`${k}+${t} ${n}회`),combosUntried:x.untried.map(([k,t])=>`${k}+${t}`),combosNote:'combosUntried = 이 성취기준에선 아직 안 나왔지만 같은 과목에서 자주 쓴 자료·사고 조합(행렬 분해 추정, 참고용)'}:{};}catch{return {};}}
// 성취기준 하나가 10년 동안 어떻게 나왔나(횟수·해마다·자료 종류·출제 틀·거짓 수법)
export async function standardStats(code,subject){
  try{const cc=normCode(code);const codes=subject?subjectCodes(subject):Object.keys(SUBJECTS).filter(k=>{const m=/\[12(물리|화학|생과|지과)(Ⅰ|Ⅱ)/.exec(cc);return m&&k[0]==={물리:'p',화학:'c',생과:'b',지과:'e'}[m[1]]&&k[1]===(m[2]==='Ⅰ'?'1':'2');});
    if(!codes.length)return null;const L=(await Promise.all(codes.map(loadCards))).flat().filter(c=>squash(c.std)===squash(cc)&&!evalSkip(c.id));
    const count=f=>{const m=new Map();for(const c of L)for(const v of [].concat(f(c)).filter(Boolean))m.set(v,(m.get(v)||0)+1);return [...m].sort((a,b)=>b[1]-a[1]).slice(0,8);};
    return {code:cc,items:L.length,byYear:Object.fromEntries(count(c=>String(c.year)).sort()),materials:count(c=>c.materials.map(m=>m.kind)),frames:count(c=>c.frame||c.template),
      ...(await comboFor(cc)),
      falseTechniques:count(c=>c.statements.filter(s=>s.truth===false).map(s=>s.technique)),recent:L.sort((a,b)=>b.year-a.year).slice(0,5).map(c=>({ref:c.id,title:c.title}))};
  }catch{return null;}
}

// ── 평가원 문장: 이 문장(발문·조건·보기·선지)이 평가원에서 몇 번 나왔나 + 가장 비슷한 실제 문장 ──
const loadPhrases=()=>once('phrases',async()=>{const d=await loader('kice/phrases.json');
  const rows=d.rows.map(([id,kind,label,text])=>{const t=tpl(text);return {id,kind,label,text,tpl:t,g:null};});
  const byTpl=new Map();for(const r of rows){const k=r.kind+'|'+r.tpl;byTpl.set(k,(byTpl.get(k)||0)+1);}
  // 학평 횟수 키는 파이썬(옛 규칙)으로 만든 틀 — 11-30 정규화(〈〉·[N점]·ㄱ. 머리·끝 ?.)를 같게 맞춰 다시 묶는다
  const nk=k=>{const i=k.indexOf('|');const t=k.slice(i+1).replace(/[〈＜]/g,'<').replace(/[〉＞]/g,'>').replace(/\s*\[#점\]\s*$/,'').replace(/^\s*(?:[ㄱ-ㅎ]\s*[.)]|[①-⑤]|\((?:가|[가-하])\))\s+/,'').replace(/\s*[.。?？]\s*$/,'');return k.slice(0,i+1)+t;};
  const re=o=>{const m={};for(const [k,v] of Object.entries(o||{})){const x=nk(k);m[x]=(m[x]||0)+v;}return m;};
  return {rows,byTpl,hakOnly:re(d.hakOnly),hakCount:re(d.hakCount)};});
const KIND={발문:'발문',ask:'발문',조건:'조건',보기:'보기',bogi:'보기',선지:'선지',choice:'선지'};
export async function checkPhrases(texts,kind,subject){const list=[].concat(texts||[]).map(t=>String(t||'').trim()).filter(Boolean).slice(0,10);
  if(!list.length)return {error:'문장이 비었어요.'};const results=[];for(const t of list)results.push({text:t,...await checkPhrase(t,kind,list.length>1?3:5,subject)});
  return {results,scope:'평가원 2007~2027학년도 발문·조건·〈보기〉·선지 약 3만 8천 문장(기호·수를 자리표로 바꿔 같은 꼴을 셈)',howToSay:'「평가원 ○회(학평 ○회)」처럼 말한다. 같은 꼴이 없는 문장이 여럿이면 한 줄로 묶는다. ending은 끝맺음이 같은 평가원 문장 수(예: 「~을 알 수 있다」는 〈보기〉 1만 9천 개 중 22개) — 드문 끝맺음은 고칠 근거로 쓴다.'};}
export async function checkPhrase(text,kind,nearN=5,subject){
  try{const P=await loadPhrases();const t=tpl(text),k=KIND[kind]||guessKind(text);if(!t)return {error:'문장이 비었어요.'};
    const key=k+'|'+t,kice=P.byTpl.get(key)||0,hak=P.hakOnly[key]||P.hakCount[key]||0;// hak = 학평에서 같은 꼴 횟수
    // 과목을 주면 그 과목 문장에서 먼저 비슷한 것을 찾는다(물리 문장에 화학 예시가 붙던 것). 횟수(kiceCount)는 전 과목 그대로.
    // 12-01(안5): 과목 인자가 Ⅰ·Ⅱ를 틀려도 출처가 빠지지 않게 같은 계열(화학Ⅰ+Ⅱ)까지 후보로 본다
    const fam=subject?[...new Set(subjectCodes(subject).map(c=>c[0]))]:[];const all=P.rows.filter(r=>r.kind===k),mine=fam.length?all.filter(r=>fam.includes(r.id[0])):[];
    const qg=grams(t);for(const r of all){r.g||=grams(r.tpl);r.s=cos(qg,r.g);}
    // 계열마저 틀렸을 때(화학 문장에 「물리학」): 다른 과목이라도 거의 같은 문장(유사도 0.85 이상)은 후보에 남긴다
    const pool=mine.length>=50?mine.concat(all.filter(r=>r.s>=0.85&&!fam.includes(r.id[0]))):all;
    const near=[],seen=new Set();
    for(const r of pool.slice().sort((a,b)=>b.s-a.s)){if(seen.has(r.tpl)||evalSkip(r.id))continue;seen.add(r.tpl);near.push({ref:r.id,title:kiceTitle(r.id),text:r.text,sameForm:P.byTpl.get(r.kind+'|'+r.tpl)||1,similarity:+r.s.toFixed(2)});if(near.length>=nearN)break;}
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
// 12-11 A7: 성취기준 코드 꼴(2022 [9과19-01]·[10통과1-01-02], 2015 [12물리Ⅰ01-03])은 AI가 [근거:]를 빠뜨려도 칩으로.
//  태그 밖 글에서만, 이미 칩(<button class="cite">…</button>) 안이면 두 번 바꾸지 않는다. 칩 모양은 그대로.
const CODE_SRC='\\d{1,2}[가-힣]{1,4}[ⅠⅡ]?\\d{1,2}(?:-\\d{2}){1,2}';
const STD=new RegExp(`^\\[?${CODE_SRC}\\]?$`);
const stdChip=x=>`<button class="cite" data-std="${x}" title="성취기준 원문 보기">${x}</button>`;
const BARE=new RegExp(`\\[\\s*(${CODE_SRC}(?:\\s*[,，]\\s*${CODE_SRC})*)\\s*\\]|(^|[^0-9A-Za-z가-힣ⅠⅡ\\-])(${CODE_SRC})(?![0-9\\-])`,'g');
function chipBareCodes(html){let inCite=0;
  return String(html).split(/(<[^>]*>)/).map(part=>{
    if(part.startsWith('<')){if(/^<button\b[^>]*\bclass="cite\b/.test(part))inCite++;else if(inCite&&/^<\/button>/.test(part))inCite--;return part;}
    if(inCite||!part)return part;
    return part.replace(BARE,(m,list,pre,one)=>list!=null?list.split(/\s*[,，]\s*/).map(stdChip).join(' '):pre+stdChip(one));}).join('');}
export function kiceShortCode(id){return String(id).replace(/^([pcbe][12])_20(\d{2})_(\d{2})_(\d{2})$/, '$1_$2$3$4');}
export function citeHtml(html){
  // 11-30: 성취기준 코드 꼴만 칩으로(「교과서 32쪽」 같은 것은 글 그대로), 쉼표로 여러 개면 칩 여러 개
  return chipBareCodes(String(html).replace(/\[근거:\s*((?:[^\[\]]|\[[^\[\]]*\])+?)\]/g,(m,c)=>{const cs=c.replace(/[\[\]]/g,'').split(/\s*[,，]\s*/).map(x=>x.trim()).filter(Boolean);return cs.length&&cs.every(x=>STD.test(x))?cs.map(stdChip).join(' '):m;})
    .replace(/\[기출:\s*((?:[pcbe][12]_\d{4}_\d{2}_\d{2}\s*,?\s*)+)\]/g,(_,ids)=>ids.split(/[\s,]+/).filter(Boolean).map(id=>`<button class="cite kice" data-kice="${id}" title="${kiceTitle(id)} · 원문 문항 보기" aria-label="${kiceTitle(id)} 원문 문항 보기">${kiceShortCode(id)}</button>`).join(' '))
    .replace(/\[(?:기출|예시):\s*(s2028_(?:2409|2504)_\d+)\]/g,(_,id)=>`<button class="cite kice" data-sample="${id}" title="${sampleTitle(id)}">${id}</button>`));
}
