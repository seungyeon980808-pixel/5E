import test from "node:test";
import assert from "node:assert/strict";
import {createPreviewSources} from "../js/pdf-library/preview-sources.js";
import {createPdfResultResolver} from "../js/pdf-library/pdf-library-ui.js";

test("같은 원본의 선행 요청과 클릭을 합치고, 선행 전송은 한 건만 허용한다", async () => {
  const cache = createPreviewSources();
  let calls = 0;
  const load = async () => ({bytes: new Uint8Array([++calls])});
  const started = cache.get(load,true);
  assert.equal(cache.get(load),started);
  assert.equal(cache.get(async()=>{},true),null);
  assert.equal(await started,await cache.get(load));
  assert.equal(calls,1);
});

test("캐시 용량·실패·자료 교체를 처리하며 늦게 끝난 이전 요청을 재사용하지 않는다",async()=>{
  const cache = createPreviewSources({maxBytes:3});
  let n = 0;
  const load = async () => ({bytes: new Uint8Array([++n,1])});
  const first = cache.get(load);
  cache.clear();
  await first;
  assert.equal((await cache.get(load)).bytes[0],2);
  await cache.get(()=>load());
  assert.equal((await cache.get(load)).bytes[0],4);
  let retry = false;
  const flaky = async () => { if (!retry) throw Error("offline"); return load(); };
  await assert.rejects(cache.get(flaky),/offline/);
  retry = true;
  assert.equal((await cache.get(flaky)).bytes[0],5);
});

test("한 문항의 도판 후보 분석을 중복 실행하지 않는다",async()=>{
  let opened = 0;
  const resolver = createPdfResultResolver({
    getIdentity:()=>"doc",schedule:fn=>fn(),
    openDocument: async () => { opened++; return {pages:[{pageNumber:1,items:[{itemNumber:1}]}]}; },
    detectCandidates: async () => ({candidates:[]})
  });
  const item = {id:"a",cropType:"question",metadata:{itemNumber:1},variants:{figures:[]},
    provenance:{provider:"pdf",documentId:"doc",pageNumber:1,rect:[0,0,1,1],fullPageFallback:false}};
  await Promise.all([resolver.resolve(item,-1),resolver.resolve(item)]);
  assert.equal(opened,1);
});
