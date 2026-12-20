import assert from "node:assert/strict";
import test from "node:test";
import { referenceSections, availableConditions, extraExams, examChoices, filterCatalog } from "../js/library/exam-filters.js";
import { referencePack } from "../js/pdf-library/reference-pack.js";
import { createUnifiedLibraryProvider } from "../js/library/provider.js";

// 합성 자료만 사용한다. 원격 색인·PDF·OCR·미리보기는 요청하지 않는다.
const sectionCases = [
  [["csat"], ["kice", "answers", "science"]],
  [["mock"], ["kice", "answers", "science"]],
  [["hak"], ["answers", "science"]],
  [["imyong"], ["imyong", "academic"]],
  [["tech"], ["academic", "civil"]],
  ...["peet", "mdeet", "patent"].map(id => [[id], ["advanced"]]),
  ...["전기기사", "일반기계기사", "대기환경기사"].map(name => [["ext_" + name], ["cert", "older"]]),
  [["ext_화공기사"], ["cert"]],
  ...["생물분류기사(동물)", "생물분류기사(식물)"].map(name => [["ext_" + name], ["older"]]),
  ...["가스기사", "수질환경기사"].map(name => [["ext_" + name], ["extra"]]),
  ...["국가직7급", "국가직9급", "지방직7급", "지방직9급", "교육청9급", "기술계고", "기상직7급", "기상직9급", "소방간부후보생", "소방", "경찰", "해양경찰", "물리대회"].map(name => [["ext_" + name], ["civil"]]),
  [["ext_전기기사", "ext_가스기사", "tech"], ["cert", "older", "extra", "academic", "civil"]],
];
for (const [exams, expected] of sectionCases) {
  test(`묶음 선택: ${exams.join(" + ")}`, () => {
    assert.deepEqual([...referenceSections(exams)].sort(), [...expected].sort());
  });
}
test("전체 시험 선택은 묶음을 제한하지 않는다", () => {
  assert.equal(referenceSections([]), null);
  assert.equal(referenceSections(), null);
});

const cases = [
  ["civil", "ext_국가직9급", "ext_물리", "물리", 2025],
  ["cert", "ext_전기기사", "ext_전기", "물리", 2024],
  ["older", "ext_전기기사", "ext_전기", "물리", 2010],
  ["older", "ext_생물분류기사(동물)", "ext_생물", "생명과학", 2011],
  ["extra", "ext_가스기사", "ext_가스", "화학", 2023],
  ["academic", "tech", "tech_전기자기학", "물리", 2022],
  ["advanced", "peet", "peet2", "물리", 2021],
];
const packs = cases.map(([section, exam, subject, family, year], i) => referencePack(section, [{
  sha: (i + 1).toString(16).repeat(64), name: `fixture-${i}.pdf`,
  exam, subject, family, year, label: family, session: exam, month: 0,
  sourceUrl: "https://example.invalid/synthetic.pdf", scanned: false,
  sizes: [[600, 800]], text: ["에너지 보존"],
  rows: [[`fixture-${i}-1`, 1, 1, [.1, .2, .8, .9], "에너지 보존", null, null]],
}]));
const provider = createUnifiedLibraryProvider({
  pdfDocuments: packs.flatMap(pack => pack.documents),
  pdfSearchIndex: {entries: packs.flatMap(pack => pack.searchIndex.entries)},
});

for (const [i, [section, exam, subject, family, year]] of cases.entries()) {
  test(`문서·문항 메타데이터 보존: ${section}/${exam}`, () => {
    const pack = packs[i], doc = pack.documents[0], entry = pack.searchIndex.entries[0];
    assert.equal(pack.documents.length, 1);
    assert.equal(pack.searchIndex.entries.length, 1);
    for (const metadata of [doc.metadata, entry.metadata]) {
      assert.equal(metadata.referenceExam, exam);
      assert.equal(metadata.advanced, section);
      assert.equal(metadata.subject, subject);
      assert.equal(metadata.family, family);
      assert.equal(metadata.academicYear, year);
    }
    assert.equal(entry.documentId, doc.id);
    assert.equal(entry.source.documentId, doc.id);
    assert.equal(entry.source.fullPageFallback, false);
    assert.equal(entry.text, "에너지 보존");
  });
}

const filterCases = [
  [{}, [0, 1, 2, 3, 4, 5, 6]],
  [{exams: ["ext_전기기사"]}, [1, 2]],
  [{exams: ["ext_전기기사"], startYear: 2020}, [1]],
  [{exams: ["ext_전기기사"], endYear: 2010}, [2]],
  [{exams: ["ext_생물분류기사(동물)"]}, [3]],
  [{exams: ["ext_가스기사"]}, [4]],
  [{exams: ["ext_국가직9급"]}, [0]],
  [{exams: ["tech"]}, [5]],
  [{exams: ["peet"]}, [6]],
  [{exams: ["ext_전기기사", "ext_가스기사"], subjects: ["ext_가스"]}, [4]],
  [{exams: ["ext_전기기사", "ext_가스기사"], startYear: 2023, endYear: 2024}, [1, 4]],
  [{exams: ["hak", "csat", "mock"]}, []],
  [{exams: ["ext_가스기사"], subjects: ["ext_전기"]}, []],
];
for (const [filters, expected] of filterCases) {
  test(`문항·PDF 검색 필터 일치: ${JSON.stringify(filters)}`, () => {
    const expectedYears = expected.map(i => cases[i][4]).sort();
    const years = rows => rows.map(row => row.metadata.academicYear).sort();
    assert.deepEqual(years(provider.search({query: "에너지", kinds: ["crop"], filters})), expectedYears);
    assert.deepEqual(years(provider.listPdfFiles({filters})), expectedYears);
  });
}
test("과년도와 최신 기사 자료의 연도·과목 조건을 함께 제공한다", () => {
  const conditions = availableConditions(provider.getExamCatalog(), {exams: ["ext_전기기사"]});
  assert.deepEqual(conditions.years, [2010, 2024]);
  assert.deepEqual([...conditions.codes.keys()], ["ext_전기"]);
  assert.deepEqual(provider.search({query: "없는검색어", kinds: ["crop"]}), []);
});


test("전문자격은 선택 목록과 이전 선택값의 묶음 요청에서 제외한다", () => {
  assert.ok(Array.isArray(examChoices));
  assert.ok(examChoices.every(row => Array.isArray(row) && row.length === 4));
  for (const rows of [extraExams, examChoices]) {
    assert.equal(rows.some(row => row.some(value => /나무의사|수산물품질관리사|전문자격/.test(value))), false);
  }
  for (const id of ["ext_나무의사", "ext_수산물품질관리사", "전문자격", "ext_전문자격"]) {
    assert.deepEqual([...referenceSections([id])], []);
    assert.deepEqual([...referenceSections([id, "ext_가스기사"])], ["extra"]);
  }
});

test("기존 extra 색인의 제외 문서는 원본·문항 속성을 읽기 전에 차단한다", () => {
  const blocked = ["ext_나무의사", "ext_수산물품질관리사", "전문자격", "ext_전문자격", "나무 의사", "수산물 품질관리사"].map(exam => ({
    exam,
    get sha() { throw new Error("제외 문서의 해시를 읽으면 안 됩니다"); },
    get rows() { throw new Error("제외 문서의 문항을 생성하면 안 됩니다"); },
  }));
  blocked.push({exam:"legacy", group:"전문자격", get sha() { throw new Error("전문자격 그룹 생성 금지"); }});
  blocked.push({exam:"legacy", session:"나무의사", get sha() { throw new Error("제외 시험 회차 생성 금지"); }});
  const kept = ["ext_가스기사", "ext_수질환경기사"].map((exam, i) => ({
    exam, session:exam, sha:String(i+1).repeat(64), name:`allowed-${i}.pdf`,
    subject:"ext_화학", family:"화학", label:"화학", year:2025, month:0,
    sizes:[[600,800]], text:["에너지"],
    rows:[["allowed-"+i,1,1,[.1,.1,.9,.9],"에너지"]],
  }));
  const pack = referencePack("extra", [...blocked, ...kept]);
  assert.deepEqual(pack.documents.map(doc => doc.metadata.referenceExam), kept.map(file => file.exam));
  assert.equal(pack.searchIndex.entries.length, 2);
  const library = createUnifiedLibraryProvider({pdfDocuments:pack.documents,pdfSearchIndex:pack.searchIndex});
  assert.equal(library.search({kinds:["crop"],query:"에너지"}).length, 2);
  assert.equal(library.listPdfFiles().length, 2);
  for (const exam of ["ext_나무의사", "ext_수산물품질관리사"]) {
    assert.deepEqual(library.search({kinds:["crop"],filters:{exams:[exam]}}), []);
    assert.deepEqual(library.listPdfFiles({filters:{exams:[exam]}}), []);
  }
  assert.deepEqual(referencePack("extra", blocked).documents, []);
  assert.deepEqual(referencePack("extra", blocked).searchIndex.entries, []);
});

test("이전 카탈로그의 전문자격도 연도·과목 조건에서 제외한다", () => {
  const files = ["ext_나무의사", "ext_수산물품질관리사", "전문자격", "ext_가스기사"].map((exam, i) => ({metadata:{
    referenceExam:exam, subject:"subject-"+i, academicYear:2020+i, subjectLabel:"과목", family:"화학",
  }}));
  const catalog = filterCatalog(files, m => m.referenceExam, {});
  assert.deepEqual(catalog.map(row => row.exam), ["ext_가스기사"]);
  const legacy = files.map(({metadata:m}) => ({exam:m.referenceExam,code:m.subject,label:m.subjectLabel,years:new Set([m.academicYear])}));
  const conditions = availableConditions(legacy, {exams:[]});
  assert.deepEqual(conditions.years, [2023]);
  assert.deepEqual([...conditions.codes.keys()], ["subject-3"]);
});
