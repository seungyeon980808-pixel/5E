// 12-01: 하네스 초안 쓰기(author)의 근거 찾기를 앱에 실린 평가원 기출 DB(assets/harness/evidence.js)로 잇는다.
// 이전에는 외부 근거 DB(FIVE_E_EVIDENCE_DB)만 찾아서, 그 DB가 없는 맥(설치판 포함)에서는 기출·성취기준 근거가 늘 「없음」이었다.
// 그러면 출제 AI가 근거를 다시 달라고만 하다 빈 초안을 돌려줬다(12-01 킬러 8문항 시험: 8문항 중 7문항 빈 초안).
// past = 평가원 기출 분석 카드, curriculum = 2015 개정 성취기준. claim·textbook과 결과가 없을 때는 원래 검색(fallback)으로 넘긴다.
const clip=(s,n)=>{s=String(s??'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s;};
let mod=null;const E=()=>mod||=import('../assets/harness/evidence.js');
const queryOf=req=>String(req?.sentence||[].concat(req?.terms||[]).join(' ')||'').trim();

export function kiceQuote(c){
  const st=(c.statements||[]).slice(0,5).map(s=>`${s.label||''} ${clip(s.text,80)}${s.truth===true?'(참)':s.truth===false?`(거짓${s.technique?': '+s.technique:''})`:''}`).join(' / ');
  return clip([c.standard&&`성취기준 ${c.standard}`,c.points&&`${c.points}점`,c.difficulty&&`난도 ${c.difficulty}`,c.frame||c.template?`출제 틀: ${c.frame||c.template}`:'',c.materials?.length?`자료: ${c.materials.join('·')}`:'',c.keyIdea&&`핵심: ${c.keyIdea}`,c.trap&&`함정: ${c.trap}`,c.ask&&`발문: ${clip(c.ask,160)}`,st&&`선지·보기: ${st}`].filter(Boolean).join(' · '),900);
}

export function createKiceEvidence({fallback,load=E}={}){
  return async function evidence(req){
    const kind=req?.kind,q=queryOf(req),limit=Math.min(Number(req?.limit)||4,6);
    try{
      if(q&&kind==='past'){const k=await (await load()).findKice({query:q,limit});const results=(k.results||[]).map(c=>({ref:c.ref||c.id,kind:'past',title:clip(`평가원 기출 ${c.title||c.ref||c.id}`,300),quote:kiceQuote(c),page:null}));
        if(results.length)return {available:true,kind,results,warning:'',source:'5e-kice'};}
      if(q&&kind==='curriculum'){const s=await (await load()).find2015({query:q,limit});const results=(s||[]).map(x=>({ref:x.code,kind:'curriculum',title:clip(`${x.edition||''} ${x.course||''} ${x.code}`,300),quote:clip([x.text,...(x.commentary||[])].join(' / 해설: '),900),page:null}));
        if(results.length)return {available:true,kind,results,warning:'',source:'5e-curriculum'};}
    }catch{}
    return fallback?fallback(req):{available:false,kind,results:[],warning:'근거를 찾지 못했습니다. 근거는 미확보로 남습니다.'};
  };
}
