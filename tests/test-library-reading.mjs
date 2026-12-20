import test from "node:test";
import assert from "node:assert/strict";
import { referencePack } from "../js/pdf-library/reference-pack.js";
import { createUnifiedLibraryProvider } from "../js/library/provider.js";
import { groupReadings, readingSelection, readingParts, readingCropTarget } from "../js/library/reading.js";
import { pageReadingMarks, renderReading } from "../js/library/reading-render.js";
import { usableActionRepresentation } from "../js/unified-library-ui.js";

const ids = ["four","five","fourEven","fiveEven"];
const doc = {sha:"a".repeat(64),name:"국어.pdf",label:"국어",subject:"kor",year:2026,month:11,
  sizes:[[800,1100],[800,1100]],text:["성문법","개별 질문"],
  rows:ids.map((id,i)=>[id,4+i%2,2,[.1,.1,.6,.8],"성문법 개별 질문"+i%2,"common",i<2?"odd":"even"])};
const readings = Object.fromEntries(ids.map((id,i)=>[id,{group:"passage",pair:"q"+i%2,form:i<2?"odd":"even",
  own:"개별 질문"+i%2,passage:[[1,.1,.1,.4,.5]]}]));
const pack = referencePack("kice",[doc],[readings,{four:[[2,.2,.2,.2,.2,"table"]]}, {four:[[1,.2,.2,.2,.2,"figure"]]}]);
const provider = createUnifiedLibraryProvider({pdfDocuments:pack.documents,pdfSearchIndex:pack.searchIndex,
  materializers:{pdf:({source})=>({source})}});
const find = (query,filters={})=>groupReadings(provider.search({query,kinds:["crop"],filters}),query);
test("공통 지문 검색, 개별 질문 검색, 홀짝 원본과 범위 전환",()=>{
  const hits=find("성문법");
  assert.equal(hits.length,1);
  const [first]=hits;
  assert.match(first.title,/4~5번 공통 지문/);
  assert.equal(first.members.length,4);
  const selected = readingSelection(first.members,first.members.at(-1));
  assert.equal(selected.metadata.itemNumber,5);
  assert.equal(selected.reading.form,"even");
  assert.equal(find("질문1").length,1);
  assert.equal(find("개별").length,2);
  assert.deepEqual(readingParts(selected,"full").map(p=>p.pageNumber),[1,2]);
  assert.equal(readingCropTarget(selected,"passage").provenance.pageNumber,1);
  for(const mode of ["full","passage","question"]) assert.equal(usableActionRepresentation(first,mode),mode);
});
test("표와 지문 그림 필터, 복사 원문 검증",async()=>{
  const [result]=find("",{shapes:["figure","table"]});
  assert.equal(result.variants.figures.length,2);
  const figure = await provider.materialize(result,{representation:"figure:1"});
  assert.equal(figure.source.pageNumber,1);
  const passage = await provider.materialize(result,{representation:"passage"});
  assert.equal(passage.source.pageNumber,1);
  await assert.rejects(provider.materialize(result,{representation:"region:10"}));
});
test("검색 강조는 원본 페이지와 잘린 영역에 맞춰 좌표를 변환한다",async()=>{
  const page = [["성문",.25,.25,.1,.1],["법",.35,.25,.05,.1]];
  assert.equal(pageReadingMarks(page,"성문법").length,2);
  const part={pageNumber:2,rect:[0,0,.5,.5]};
  const result = await renderReading({parts:[part],query:"성문법",words:()=>[[],page],render:()=>({source:part})});
  assert.equal(result.readingMarks.length,2);
  assert.deepEqual(result.readingMarks[0].slice(0,2),[.5,.5]);
});
test("조건을 바꿔도 선택한 원문이 그룹 안에 있으면 유지한다",()=>{
  const [hit] = find("성문법");
  const target = hit.members.at(-1);
  assert.equal(groupReadings(hit.members,"성문법",target.id)[0].id,target.id);
});

test("검색 카드가 공통 지문 아래쪽의 일치 위치를 보여 준다",async()=>{
  const {matchedThumbnailPart} = await import("../js/library/reading-render.js");
  const parts = [{pageNumber:1,rect:[0,0,.4,.9]},{pageNumber:2,rect:[0,0,.4,.5]}];
  const words = [[["성문법",.6,.1,.08,.02],["성문법",.1,.77,.08,.02]],[]];
  const hit = matchedThumbnailPart(parts,words,"성문법",[]);
  assert.equal(hit.pageNumber,1);
  assert.ok(hit.rect[1] > .6 && hit.rect[1] < .77);
  assert.equal(matchedThumbnailPart(parts,words,"없는말",[]),null);
  assert.equal(parts[0].rect[1],0);
});

test("잘린 선지 보정은 지정 문항의 검색과 원문 범위에 함께 적용한다",()=>{
  const fixed = referencePack("kice",[doc],[{},{},{},{four:{text:"성문 법률주의",box:[.1,.1,.6,.95]}}]);
  const search = createUnifiedLibraryProvider({pdfDocuments:fixed.documents,pdfSearchIndex:fixed.searchIndex});
  const hits = search.search({query:"법률주의",kinds:["crop"]});
  assert.equal(hits.length,1);
  assert.equal(hits[0].reading.repaired,true);
  assert.equal(hits[0].provenance.rect[3],.85);
  assert.equal(doc.rows[0][3][3],.8);
});

test("검색어 좌표가 늦어도 미리보기 원본이 먼저 나오고 이후 강조를 그린다",async()=>{
  let finish;
  const words = new Promise(resolve=>{finish=resolve});
  const part = {pageNumber:1,rect:[0,0,1,1]};
  const result = await renderReading({parts:[part],query:"성문법",words:()=>words,
    options:{deferReadingMarks:true},render:()=>({source:part,dataUrl:"원본"})});
  assert.equal(result.dataUrl,"원본");
  finish([[["성문법",.1,.1,.2,.1]]]);
  assert.equal((await result.pendingReadingMarks).length,1);
});
