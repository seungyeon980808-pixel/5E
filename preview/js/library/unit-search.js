// 학년도와 무관하게 같은 주제를 찾는다. 교육과정 코드는 검색 기준이지 출제 기관의 분류가 아니다.
export const concepts = {
  국어: ["독서:윗글|읽기|독서|논지","문학:시어|화자|서술자|작품|소설|시적|표현상","문법:음운|형태소|문법|문장성분|품사|어미","화법:발표|대화|토론","작문:초고|쓰기|작문|고쳐쓰기","매체:매체|게시물"],
  영어: ["어휘:어휘|낱말|word","문법:어법|문법|grammar","독해:주제|요지|빈칸|순서|글의|내용|삽입|밑줄","듣기:듣고|대화|listen","쓰기:작문|writing|write"],
  수학: ["수와 연산:실수|정수|복소수|자연수","방정식","함수","기하:벡터|도형|포물선|삼각형|타원|직선","미적분:미분|적분|도함수|극한|lim","확률","통계:평균|정규분포|표준편차|분산"],
  역사: ["고대:로마|고대|진시황|삼국","중세:봉건|십자군|중세|고려","근대:산업혁명|근대|제국주의|청나라","현대:세계대전|냉전|현대|국제연합"],
  지리: ["자연환경:지형|기후|강수|기온","인구:인구|출생률|고령화","도시:도시|도심","산업:제조업|산업|농업|공업"],
  일반사회: ["정치:국회|선거|정당|민주주의","법:법률|헌법|민법|계약|재판","경제:시장|수요|공급|비용|환율|물가","사회문화:사회화|문화|계층|사회집단"],
  윤리: ["동양 윤리:공자|맹자|불교|노자|유교|정약용","서양 윤리:칸트|아리스토텔레스|공리주의|플라톤","응용 윤리:환경윤리|생명윤리|분배정의|동물권"],
  물리학: {
    "역학과 에너지":["운동 법칙:가속도|뉴턴|합력|운동법칙|속력","운동량:충격량|충돌","역학적 에너지:운동에너지|위치에너지|에너지보존","열역학:열기관|열효율|이상기체|엔트로피"],
    "전기와 자기":["전기장과 전위:전기장|전위|전기력|전하","전류와 자기장:자기장|자기력|자속밀도","전자기 유도:유도전류|유도기전력|유도되는전류|유도되는기전력|자기선속|렌츠|변압기|패러데이의법칙","전기 회로:저항|회로|축전기|전압"],
    "파동과 광학":["파동의 성질:파동|파장|진동수|굴절|반사","빛의 간섭:간섭|회절|슬릿"],
    "현대 물리":["상대성 이론:상대성|시간팽창|길이수축","양자 현상:양자|광전효과|물질파|에너지준위|광자"]
  },
  화학: ["원자 구조:원자|전자배치|오비탈|주기율","화학 결합:공유결합|이온결합|분자|극성","화학 반응:몰농도|반응식|몰수|화학량","화학 평형:평형상수|평형이동|동적평형","산과 염기:중화|수소이온|염기|pH","산화 환원:산화|환원|전기분해"],
  생명과학: ["세포:세포|핵막|미토콘드리아","물질대사:효소|광합성|호흡|대사","항상성:호르몬|신경|흥분|면역|혈당","유전:DNA|염색체|가계도|유전자","생태계:군집|개체군|먹이|생태"],
  지구과학: ["지질:지층|판구조|암석|화산|지진|단층","대기:기압|기상|전선|태풍|기후","해양:해수|해류|수온|염분","천문:천체|별의|행성|은하|우주|광도"]
};

const science = ["물리학","화학","생명과학","지구과학"];
const mixedPattern = {
  물리학:/운동량|가속도|압력|역학|마찰력|전하|전류|자기장|전기장|기전력|광학|파장|진동|속력|회로|전자기|저항|뉴턴/,
  화학:/분자|화학|이온|산화|환원|몰농도|반응식|원자|염기|화합물|용액/,
  생명과학:/세포|생물|유전|단백질|생태|효소|호르몬|염색체|DNA|RNA|광합성|면역/i,
  지구과학:/지구|지질|기상|천체|해류|지층|은하|행성|대기권|기압|지진|암석/
};
export function subjectKeys(groups, subject) {
  const mixed = [], keys = [];
  for (const group of groups) {
    if (group.name === subject || (subject==="물리학" && group.name==="물리")) keys.push(...group.keys);
    else if (group.name==="자연과학" && science.includes(subject)) {
      mixed.push(...group.keys);
      keys.push(...group.keys);
    }
  }
  return {keys, mixed};
}

export function ruleFor(value) {
  const [label, synonyms=""] = value.split(":");
  return {label, terms:[label,...synonyms.split("|")].map(v=>v.replace(/\s/g,"").toLowerCase()).filter(Boolean)};
}
const topicCache = new WeakMap();
export function matchesUnit(result, unit, tags) {
  if (!unit) return true;
  const mixed = unit.mixed.includes(result.metadata?.subject);
  if (!mixed && !unit.terms.length) return true;
  let cached = topicCache.get(result);
  if (!cached || cached.tags !== tags) {
    const text = [result.matchText || result.searchText, ...(tags?.parts || []), ...(tags?.tags || [])].join(" ").replace(/\s/g,"").toLowerCase();
    topicCache.set(result, cached = {text,tags});
  }
  if (mixed && !mixedPattern[unit.subject].test(cached.text)) return false;
  return !unit.terms.length || unit.terms.some(term=>cached.text.includes(term));
}

const electives = {
  역사:/역사|한국사|세계사/, 지리:/지리|도시의 미래|기후변화와 지속/,
  일반사회:/사회|정치|경제|국제 관계/, 윤리:/윤리/,
  물리학:/물리학|전자기와 양자|역학과 에너지/, 화학:/화학|물질과 에너지/,
  생명과학:/생명과학|세포와|생물의/, 지구과학:/지구|행성우주/,
};
const revisions = new Map();
export function curriculum(year) {
  if (!revisions.has(year)) revisions.set(year,
    fetch(new URL(`../../assets/harness/data/curriculum-`+year+".json",import.meta.url))
      .then(response=>{ if(!response.ok) throw Error(response.status); return response.json(); })
      .then(data=>data.items.flatMap(row=>{
        const s=data.subjects?.[row.s];
        if (s ? s.l!=="h" : row.course.includes("학교")) return [];
        return [{course:s?.n ?? row.course, group:s?.grp ?? "과학", area:data.areas?.[row.a] ?? row.unit, code:row.c, text:row.t}];
      })).catch(error=>{revisions.delete(year);throw error;}));
  return revisions.get(year);
}
export function courseList(rows, subject) {
  const names = rows.filter(({course,group})=>{
    if (science.includes(subject)) return group==="과학" && (electives[subject].test(course) || /통합과학|과학탐구실험|융합과학|과학사|생활과 과학|과학의 역사|기후변화와 환경/.test(course));
    if (electives[subject]) return /사회|도덕/.test(group) && (electives[subject].test(course) || course.startsWith("통합사회"));
    return group===subject;
  }).map(r=>r.course);
  const priority = name => name==="전자기와 양자" ? 2 : Number(name.startsWith(subject));
  return [...new Set(names)].sort((a,b)=>priority(b)-priority(a));
}
const em = ["전기장과 전위:전기장|등전위|전기력선|전위차","정전기 유도:유전분극","전류와 자기장:자기장|자기력선","로런츠 힘:로렌츠힘|자기력",concepts.물리학["전기와 자기"][2],"전기 에너지 저장:축전기|인덕터|커패시터","반도체 회로:반도체|트랜지스터|다이오드"];
export function standardRule(row) {
  const match = row.code.match(/^\[12전자01-0([1-7])\]$/);
  if (match) return ruleFor(em[Number(match[1])-1]);
  if (/전자기\s*유도/.test(row.text)) return ruleFor(em[4]);
  const words = row.text.split(/[\s,().·]+/).map(w=>w.replace(/(에서의|으로부터|으로|에서|에는|이나|과|와|이|가|은|는|도|에|의|을|를|로)$/,""))
    .filter(w=>w.length>=2 && !/하다|한다|있다|하고|통해|설명|다양|관련|이해|분석|활용|표현|파악|사례|사용|탐구|대한|알고|현상|과정|원리|방법|적용|이용|중요|실생활|일상|문제|대해|구하|가지|찾아|사람|기반|정보$|비교|관계|특징|성질|조사|모형|바탕|주변|정성|정량|나타|실험|관찰|영향|자료|있는/.test(w));
  const terms = [...new Set(words)].slice(0,4);
  return {label:row.text.slice(0,12)+(row.text.length>12?"…":""),terms:(terms.length?terms:[row.area]).map(w=>w.replace(/\s/g,"").toLowerCase())};
}
