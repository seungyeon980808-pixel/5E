const test = require('node:test');
const assert = require('node:assert/strict');
const search = import('../js/unified-library-search.js');

test('별표 순서대로 필요한 PDF 쪽만 만들고 없는 쪽과 중복을 건너뛴다', async () => {
  const {bookmarkResults} = await search;
  let reads = 0;
  const files = [{id:'doc:page:k',pageCount:100000, get title(){reads++;return '물리';}}];
  const marks = ['doc:page:k:page:99999','lost','image','doc:page:k:page:99999','doc:page:k:page:100001'];
  const {results} = bookmarkResults(marks.map(resultId => ({resultId})), [{id:'image'}], files);
  assert.deepEqual(results.map(r => r.id), [marks[0], 'image']);
  assert.equal(results[0].provenance.pageNumber, 99999);
  assert.equal(results[0].title, '물리 · 99999쪽');
  assert.ok(reads < 5);
});

test('PDF 쪽을 펼쳐도 문서마다 고유한 주소와 첫 일치 위치가 유지된다', async () => {
  const {pdfResultsForDisplay} = await search;
  const files = ['a','b'].map(documentId => ({documentId, matches:[{pageNumber:3,source:{y:4}},{pageNumber:3,source:{y:5}}]}));
  const rows = pdfResultsForDisplay(files,'page',true);
  assert.deepEqual(rows.map(r=>r.id),['pdf:a:page:3','pdf:b:page:3']);
  assert.equal(rows[0].preview.source.y,4);
});

test('검색어 유무와 늦게 들어온 목록에 따라 정렬하고 원본은 유지한다', async () => {
  const {searchResults} = await search;
  const regular = [2021,2026,2024].map(id=>({id,metadata:{academicYear:id},kind:'crop'}));
  const order = opts => searchResults({regular,files:[],...opts}).results.map(item=>item.id);
  assert.deepEqual(order({}),[2026,2024,2021]);
  assert.deepEqual(order({queryText:'운동'}),[2021,2026,2024]);
  assert.deepEqual(order({previous:[regular[2]]}),[2024,2021,2026]);
  assert.deepEqual(regular.map(r=>r.id),[2021,2026,2024]);
});

test('전체 보기에는 일부만 그리되 자료와 PDF 쪽 수는 모두 센다', async () => {
  const {searchResults} = await search;
  const regular = Array.from({length:20000},(_,id)=>({kind:'crop',id}));
  const {results,resultSections,totals} = searchResults({regular,files:[{id:'book',pageCount:800}],group:true});
  assert.equal(results.length,7);
  assert.equal(resultSections.get(0).more,true);
  assert.equal(resultSections.get(6).type,'pdf');
  assert.deepEqual(totals,{question:20000,image:0,pdf:800});
});

test('폴더를 그릴 때 자료 색인을 매번 다시 만들지 않는다', async () => {
  const {indexLibrarySources,sourceSelection} = await search;
  const rows = [{id:'p',kind:'folder'},{id:'a',parentId:'p'},{id:'b',parentId:'p'}];
  const {nodes} = indexLibrarySources(rows);
  const enabled = new Set(['a']);
  for (const {id} of rows) assert.deepEqual(sourceSelection(id, null, enabled, nodes),sourceSelection(id, rows, enabled));
});
