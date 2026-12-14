const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const out=process.env.EVIDENCE_DIR;assert(out);fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch();const receipts=[];try{
 const page=await browser.newPage();await page.goto((process.env.PREVIEW_URL||'http://127.0.0.1:62759/')+'?harness=1');
 await page.waitForFunction(()=>window.fiveEClipboard);
 const stored=await page.evaluate(async()=>{
  const d=await import('/js/drawer.js?v=1.7.0-four-session-integration');
  const c=document.createElement('canvas');c.width=72;c.height=48;c.getContext('2d').fillRect(0,0,30,30);const original=c.toDataURL();
  c.getContext('2d').clearRect(0,0,72,48);const rendered=c.toDataURL();
  const image={type:'image',src:original,w:20,h:10};
  const plain=await d.clipAdd({src:rendered,name:'원본 저장',objects:[image],w:20,h:10});
  const modified=await d.clipAdd({src:rendered,name:'자른 이미지',objects:[{...image,srcRect:{x:0,y:0,w:.5,h:1}}]});
  c.getContext('2d').fillRect(0,0,15,15);
  await d.clipAdd({src:c.toDataURL(),name:'객체',objects:[{type:'rect',w:20,h:20}]});
  c.getContext('2d').fillRect(25,25,5,5);
  await d.clipAdd({src:c.toDataURL(),name:'그래프',objects:[{type:'funcgraph'}]});
  window.__saveItem=plain;window.__saveOriginal=original;
  await window.fiveEClipboard.refresh();window.fiveEClipboard.open({asBig:true});
  return {original,plain:await d.clipGet(plain.id),modified:await d.clipGet(modified.id),rendered};
 });
 assert.equal(stored.plain.src,stored.original);assert.equal(stored.plain.w,72);assert.equal(stored.plain.h,48);
 assert.equal(stored.modified.src,stored.rendered);
 receipts.push({scenario:'미수정 원본 저장 및 수정본 분리',pass:true,observable:'원본 data URL 동일, 72×48 보존; 자르기는 렌더 결과 유지'});
 const download=page.waitForEvent('download');
 await page.locator(`[data-clp-id="${stored.plain.id}"]`).click();
 await page.locator('[data-cbs=save]').click();
 const item=await download;await item.saveAs(path.join(out,'saved-original.png'));
 assert.deepEqual(fs.readFileSync(path.join(out,'saved-original.png')),Buffer.from(stored.original.split(',')[1],'base64'));
 receipts.push({scenario:'이미지 파일 저장',pass:true,observable:'내려받은 PNG 바이트가 원본과 완전 동일',artifact:'saved-original.png'});
 await page.locator('.cbs.big').waitFor();
 const badges=await page.locator('.cbs-thumb-kind').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect(),p=n.parentElement.getBoundingClientRect(),s=getComputedStyle(n);return {kind:n.closest('[data-kind]').dataset.kind,text:n.textContent,border:s.borderStyle,width:s.borderWidth,visible:r.width>0&&r.height>0,inside:r.left>=p.left&&r.right<=p.right&&r.top>=p.top&&r.bottom<=p.bottom};}));
 assert(badges.length>=3);for(const b of badges){assert(b.visible);assert(b.inside);}
 assert(badges.some(b=>b.kind==='obj'&&b.border==='dashed'));assert(badges.some(b=>b.kind==='graph'&&b.width==='2px'));
 await page.screenshot({path:path.join(out,'badges-and-save.png')});
 receipts.push({scenario:'유형 배지 위치와 구분',pass:true,observable:badges,artifact:'badges-and-save.png'});
 fs.writeFileSync(path.join(out,'original-save-results.json'),JSON.stringify(receipts,null,2));console.log('PASS original bytes, edited rendering, download and type badges');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
