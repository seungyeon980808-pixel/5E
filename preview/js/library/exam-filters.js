// 검색 조건과 폴더는 같은 원본을 사용한다. 수능과 모평은 평가원 폴더 안에서 시행 월로 구분한다.
export const extraExams = [
  ["공무원", ["국가직 7급","국가직 9급","지방직 7급","지방직 9급","교육청 9급","기술계고","기상직 7급","기상직 9급"]],
  ["경찰·소방", ["소방간부후보생","소방","경찰","해양경찰"]],
  ["국가기술자격", ["전기기사","일반기계기사","화공기사","대기환경기사","가스기사","수질환경기사","생물분류기사(동물)","생물분류기사(식물)"]],
  ["과학 경시", ["물리대회"]],
].flatMap(([group,names])=>names.map(name=>[group,"ext_"+name.replaceAll(" ",""),name,name]));
export const examChoices = [
  ["대학입시", "csat", "수능", "평가원 대학수학능력시험"],
  ["대학입시", "mock", "모의평가", "평가원 모평 모의고사 6평 9평"],
  ["대학입시", "hak", "학평", "학력평가 전국연합 교육청"],
  ["교원 임용", "imyong", "임용", "교사 중등 교원임용"],
  ["의약학 입문", "peet", "PEET", "피트 약학"],
  ["의약학 입문", "mdeet", "MEET·DEET", "미트 디트 MDEET 의학 치의학"],
  ["국가시험·자격", "patent", "변리사 1차", "특허 자연과학개론"],
  ["국가시험·자격", "tech", "5급 기술고시", "과학기술 공채 기술직"],
  ...extraExams
];

// 이전에 저장한 extra 색인과 선택값에도 동일한 제외 규칙을 적용한다.
const excludedExams = new Set(["나무의사", "수산물품질관리사", "전문자격"]);
export function isExcludedExam(value) {
  return excludedExams.has(String(value ?? "").replace(/\s+/gu, "").replace(/^ext_/, ""));
}

export function examKey(group, month) {
  return group === "kice" ? (Number(month) === 11 ? "csat" : "mock") : group;
}

export function examSelection(keys) {
  const names = examChoices.filter(([,id]) => keys.includes(id)).map(([, ,name]) => name);
  if (!names.length) return "전체 시험";
  return names.join(" · ").length <= 16 ? names.join(" · ") : names[0]+" 외 "+(names.length-1)+"개";
}

const families = [
  ["과학","물리",["p1","p2","t_physics","peet2","tech_전기자기학","tech_회로이론","tech_응용역학"]],
  ["과학","화학",["c1","c2","t_chemistry","tech_화공열역학","tech_환경화학"]],
  ["과학","생명과학",["b1","b2","t_biology","tech_수산생물학"]],
  ["과학","지구과학",["e1","e2","t_earth","tech_물리기상학","tech_기상역학","tech_일기분석 및 예보법","tech_수산해양학"]],
  ["국어·영어·수학","국어",["kor","t_kor"]],
  ["국어·영어·수학","영어",["eng","t_eng"]],
  ["국어·영어·수학","수학",["math","t_math"]],
  ["사회","역사",["east_asia_history","world_history"]],
  ["사회","지리",["korea_geography","world_geography"]],
  ["사회","일반사회",["economics","society_culture","law_politics","politics_law","social"]],
  ["사회","윤리",["life_ethics","ethics_thought"]],
  ["자연과학","자연과학",["mdeet1","mdeet2","patent2"]]
];

export function filterCatalog(files, groupOf, labels) {
  const catalog = new Map();
  for (const {metadata:m} of files) {
    if (!m?.subject || !Number.isInteger(m.academicYear)) continue;
    const exam = examKey(groupOf(m),m.administration);
    if (!exam || isExcludedExam(exam)) continue;
    const key = exam+"|"+m.subject;
    const label = labels[m.subject] || m.subjectLabel || m.subject;
    if (!catalog.has(key)) catalog.set(key, {exam, code:m.subject,
      family:m.family, label: exam==="imyong" ? "임용 "+label : label, years:new Set()});
    catalog.get(key).years.add(m.academicYear);
  }
  return [...catalog.values()];
}

export function availableConditions(catalog, {exams, startYear, endYear}) {
  const years = new Set(), codes = new Map();
  for (const row of catalog) {
    if (isExcludedExam(row.exam)) continue;
    if (exams.length && !exams.includes(row.exam)) continue;
    for (const year of row.years) {
      years.add(year);
      if ((!startYear || year >= startYear) && (!endYear || year <= endYear)) codes.set(row.code,row.label);
    }
  }
  const groups = families.map(([section,name,keys]) => ({section,name,keys:keys.filter(k=>codes.has(k))}))
    .filter(group=>group.keys.length);
  const known = new Set(groups.flatMap(group=>group.keys));
  for (const [key,name] of codes) {
    if (known.has(key)) continue;
    const family = catalog.find(row=>row.code===key)?.family;
    const section = family==="자연과학" ? family : "과학";
    if (family && (key.startsWith("ext_") || key.startsWith("tech_"))) {
      const found = groups.find(group=>group.name===family);
      if (found) found.keys.push(key);
      else groups.push({section,name:family,keys:[key]});
    } else groups.push({section:"기타",name,keys:[key]});
  }
  return {years:[...years].sort((a,b)=>a-b),codes,groups};
}

// 동일 과목의 과년도 자료가 다른 묶음에 있는 경우 둘 다 열어야 한다.
export function referenceSections(exams) {
  if (!exams?.length) return null;
  const sections = new Set();
  for (const id of exams) {
    if (isExcludedExam(id)) continue;
    if (id==="csat" || id==="mock") ["kice","answers","science"].forEach(k=>sections.add(k));
    else if (id==="hak") ["answers","science"].forEach(k=>sections.add(k));
    else if (id==="imyong") ["imyong","academic"].forEach(k=>sections.add(k));
    else if (id==="tech") ["academic","civil"].forEach(k=>sections.add(k));
    else if (["peet","mdeet","patent"].includes(id)) sections.add("advanced");
    else if (["ext_전기기사","ext_일반기계기사","ext_대기환경기사"].includes(id)) {
      sections.add("cert");
      sections.add("older");
    } else if (id==="ext_화공기사") sections.add("cert");
    else if (id.startsWith("ext_생물분류기사")) sections.add("older");
    else if (["ext_가스기사","ext_수질환경기사"].includes(id)) sections.add("extra");
    else sections.add("civil");
  }
  return sections;
}
