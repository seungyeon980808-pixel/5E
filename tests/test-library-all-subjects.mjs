import assert from "node:assert/strict";
import test from "node:test";
import {referencePack} from "../js/pdf-library/reference-pack.js";
import {createUnifiedLibraryProvider} from "../js/library/provider.js";

const exam = {sha:"1".repeat(64), name:"kor.pdf", label:"국어", subject:"kor", year:2017, month:6,
  rows:[["kor_35",35,1,[0.1,0.2,0.5,0.7],"문장 구조","eonmae","odd"]],sizes:[[840,1190]],text:["문장 구조"]};
const teacher = {...exam,sha:"2".repeat(64), name:"t_physics_2002_A.pdf", label:"물리",subject:"t_physics",
  year:2002,month:0,paper:"A",rows:[["t_physics_2002_A_01",1,1,[0,0,1,0.8],"개념 변화","all","single"]]};
const history = {...exam,sha:"3".repeat(64),subject:"world_history",label:"세계사",name:"world_history.pdf"};
const packs = [referencePack("kice",[exam,history]),referencePack("imyong",[teacher])];
const provider = createUnifiedLibraryProvider({pdfDocuments:packs.flatMap(p=>p.documents),
  pdfSearchIndex:{entries:packs.flatMap(p=>p.searchIndex.entries)}});
test("전 과목과 전 연도 검색에서 임용을 학평과 분리한다",()=>{
  const find = (query,filters={}) => provider.search({query,filters,kinds:["crop"]});
  assert.equal(find("").length,3);
  assert.equal(find("",{exam:"hak"}).length,0);
  assert.equal(find("임용 물리학 개념변화",{exam:"imyong"})[0].metadata.academicYear,2002);
  assert.equal(find("언어와매체 홀수형",{subjects:["kor"]}).length,1);
  assert.equal(find("",{exam:"kice",subjects:["world_history"]}).length,1);
  assert.equal(find("",{startYear:2010}).length,2);
});
test("평가원·임용 폴더와 과목·연도·시험지 관계를 보존한다",()=>{
  const nodes=provider.getSources();
  assert.deepEqual(nodes.filter(n=>n.shelf).map(n=>n.label),["평가원","임용"]);
  let node=nodes.find(n=>n.kind==="source"&&n.label.includes("전공 A"));
  for(const expected of ["2002학년도","물리학","임용"]){
    node=nodes.find(n=>n.id===node.parentId);
    assert.equal(node.label,expected);
  }
  assert.equal(provider.listPdfFiles({query:"역사"}).length,1);
});
test("동일 원본인 정답·해설은 같은 과목에서 한 번만 표시한다",()=>{
  const file={...exam,month:10,subject:"p1",label:"물리1",rows:[],kind:"해설"};
  const pack=referencePack("science",[file,{...file,kind:"정답"}]);
  assert.equal(pack.documents.length,1);
  assert.equal(pack.documents[0].metadata.referenceExam,"hak");
  assert.match(pack.documents[0].title,/해설·정답/);
});

test("같은 원본의 다른 쪽에서 오인된 번호만 제외하고 누락 문항을 복구한다",async()=>{
  const {reconcileQuestions}=await import("../js/pdf-library/reference-pack.js");
  const docs=[{id:"a",source:{sha256:"ok",displayName:"p1.pdf"}}];
  const patch={"p1.pdf":{sha:"ok",items:[[1,1,[0,0,1,1],"첫 문제"],[2,2,[0,0,1,1],"둘째 문제"]]}};
  const entries=[{documentId:"a",itemNumber:1,pageNumber:1},{documentId:"a",itemNumber:1,pageNumber:4}];
  const fixed=reconcileQuestions({entries},docs,patch);
  assert.deepEqual(fixed.entries.map(i=>i.itemNumber),[1,2]);
  assert.deepEqual(reconcileQuestions(fixed,docs,patch),fixed);
  docs[0].source.sha256="changed";
  assert.deepEqual(reconcileQuestions({entries},docs,patch).entries,entries);
});
test("국어·수학의 선택과목과 과거 시험 유형은 기존 조건에서 필터링한다",()=>{
  const expected = "kor|언어와 매체";
  assert.equal(provider.facetCounts().parts[expected],1);
  const byPart = part => provider.search({kinds:["crop"],filters:{subjects:["kor"],parts:[part]}});
  assert.equal(byPart(expected).length,1);
  assert.equal(byPart("kor|화법과 작문").length,0);
});

test("전문 시험은 별도 폴더에서 시험명과 본문으로 검색한다",()=>{
  const files = [
    ["peet","PEET","물리추론","자기장"],
    ["mdeet","MEET·DEET","자연과학Ⅰ","세포"],
    ["patent","변리사 1차","자연과학개론","절대 등급"]
  ].map(([exam,session,label,body],i)=>({exam,session,label,family:label,year:2012,month:0,
    subject:exam,sha:String(i+1).repeat(64),name:session+".pdf",text:[body],sizes:[[600,800]],
    rows:[[exam+"-1",i===2?40:1,1,[0,0,1,1],body,null,null]]}));
  const pack=referencePack("advanced",files);
  const library=createUnifiedLibraryProvider({pdfDocuments:pack.documents,pdfSearchIndex:pack.searchIndex});
  assert.deepEqual(library.getSources().filter(node=>node.shelf).map(n=>n.label),["PEET·MEET·DEET","변리사 1차"]);
  for (const query of ["PEET 자기장","MEET 세포","DEET 세포","변리사 지구과학 절대등급"]) {
    assert.equal(library.search({query,kinds:["crop"]}).length,1);
    assert.equal(library.search({query,kinds:["crop"],filters:{exam:"hak"}}).length,0);
  }
});

test("페이지 끝까지 이어지는 전기자기학 문항의 높이를 반올림해도 경계를 넘지 않는다",async()=>{
  const {clampCropRect}=await import("../js/pdf-library/pdf-library-ui.js");
  const {normalizedRect}=await import("../js/pdf-library/contract.js");
  const y=0.19866841784101888;
  const rect=normalizedRect(clampCropRect([0,y,1,1-y]));
  assert.equal(rect[1]+rect[3],1);
});

test("수능과 모평을 분리하고 복수 시험을 문항·PDF에 똑같이 적용한다",()=>{
  const csat=referencePack("kice",[{...exam,sha:"4".repeat(64),month:11,name:"nov.pdf"}]);
  const all=[...packs,csat];
  const lib=createUnifiedLibraryProvider({pdfDocuments:all.flatMap(p=>p.documents),
    pdfSearchIndex:{entries:all.flatMap(p=>p.searchIndex.entries)}});
  for(const [exams,n] of [[[],4],[["mock"],2],[["csat"],1],[["csat","imyong"],2],[["tech"],0]]) {
    const filters={exams};
    assert.equal(lib.search({query:"",filters,kinds:["crop"]}).length,n);
    assert.equal(lib.listPdfFiles({filters}).length,n);
  }
  assert.equal(lib.facetCounts({filters:{exams:["csat","imyong"],startYear:2010}}).total,1);
});

test("기술고시 과목과 문항 미분리 임용 PDF의 연도까지 목록에 포함한다",async()=>{
  const {availableConditions} = await import("../js/library/exam-filters.js");
  const advanced=referencePack("academic",[
    {...teacher,exam:"tech",year:2026,subject:"tech_기상역학",label:"기상역학",session:"5급",family:"기술",rows:[]},
    {...exam,exam:"imyong",year:2024,subject:"t_kor",session:"임용",family:"국어",rows:[]}
  ]);
  const catalog=createUnifiedLibraryProvider({pdfDocuments:advanced.documents,pdfSearchIndex:advanced.searchIndex}).getExamCatalog();
  const tech=availableConditions(catalog,{exams:["tech"]});
  assert.deepEqual(tech.years,[2026]);
  assert.deepEqual(tech.groups.map(g=>g.name),["지구과학"]);
  const mixed=availableConditions(catalog,{exams:["tech","imyong"],endYear:2024});
  assert.deepEqual([...mixed.codes.values()],["임용 국어"]);
});

test("도판 모드에서는 도판 없는 문항을 빼고 과학탐구 원본과 임용 도판을 함께 표시한다",async()=>{
  const {galleryRows,scienceKey} = await import("../js/library/figure-gallery.js");
  const base={kind:"crop",cropType:"question",metadata:{itemNumber:1},variants:{figures:[]},
    provenance:{provider:"pdf",locator:"5e.shared.drive/b1_2027_11.pdf",displayName:"b1_2027_11.pdf"}};
  const teacher={...base,metadata:{referenceExam:"imyong"},variants:{figures:[{source:{rect:[0,0,.2,.3]}}]}};
  const local={...base,provenance:{...base.provenance,locator:"local/b1_2027_11.pdf",sourceKind:"local"}};
  const rows=galleryRows([base,local,teacher,{...base,metadata:{itemNumber:2}}],item=>({figure:item.metadata.itemNumber===1}));
  assert.equal(scienceKey(local),"");
  assert.equal(rows.length,2);
  assert.equal(rows[0].scienceGallery,"b1_2027_11_01");
  assert.equal(rows[1],teacher);
  assert.equal(base.variants.figures.length,0);
});

import {concepts, courseList, matchesUnit, ruleFor, standardRule, subjectKeys} from "../js/library/unit-search.js";
test("통합 개념과 개정 교육과정의 전자기 유도는 같은 문항에 연결된다",()=>{
  const concept = ruleFor(concepts.물리학["전기와 자기"][2]);
  const standard = standardRule({code:"[12전자01-05]",text:"자기선속의 변화로 전자기 유도를 이해한다."});
  assert.deepEqual(standard,concept);
  const unit = {subject:"물리학",mixed:["patent2"],terms:concept.terms};
  assert.equal(matchesUnit({metadata:{subject:"patent2"},searchText:"유도 기전력"},unit),true);
  assert.equal(matchesUnit({metadata:{subject:"patent2"},searchText:"세포 호흡"},unit),false);
  assert.equal(matchesUnit({searchText:"그림과 같다"},unit,{tags:["전자기유도"]}),true);
  assert.equal(matchesUnit({searchText:"정전기 유도"},unit),false);
});
test("과목 묶음은 추가 시험을 반영하고 단원과 연도 조건을 교차 적용한다",()=>{
  const groups=[{name:"물리",keys:["p1","p2","t_physics"]},{name:"자연과학",keys:["patent2"]}];
  assert.deepEqual(subjectKeys(groups,"물리학").keys,["p1","p2","t_physics","patent2"]);
  const filters={subjects:["t_physics"],unit:{subject:"물리학",mixed:[],terms:["개념변화"]}};
  const find=()=>provider.search({kinds:["crop"],filters}).length;
  assert.equal(find(),1);
  filters.startYear=2010;
  assert.equal(find(),0);
  delete filters.startYear;
  filters.unit.terms=["전자기유도"];
  assert.equal(find(),0);
  assert.deepEqual(courseList([{course:"물리학Ⅰ",group:"과학"},{course:"화학Ⅰ",group:"과학"}],"물리학"),["물리학Ⅰ"]);
});

test("KICE 빈 본문만 원본 문항 영역의 검색 텍스트로 보완한다", () => {
  const row = ["2017_06_life_ethics_all_single_09",9,1,[0,0,1,1],"","all","single"];
  const read = (kind, text) => referencePack(kind,[{...exam,subject:"life_ethics",
    rows:[[...row.slice(0,4),text,...row.slice(5)]]}]).searchIndex.entries[0].text;
  assert.match(read("kice",""), /부자자효/);
  assert.equal(read("kice","원본"),"원본");
  assert.equal(read("imyong",""),"");
});
