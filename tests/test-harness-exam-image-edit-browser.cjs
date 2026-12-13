const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {CFB}=require('../assets/exampool/sheet/vendor/xlsx.full.min.js');
const {inflateRawSync}=require('node:zlib');
const {webkit}=require('playwright');
const h=require('./helpers/rhwp-exam.cjs');
if(process.env.EVIDENCE_DIR)fs.mkdirSync(process.env.EVIDENCE_DIR,{recursive:true});
const out=fs.mkdtempSync(path.join(process.env.EVIDENCE_DIR||require('node:os').tmpdir(),'exam-export-'));
(async()=>{
 require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'test-harness-exam-image-edit.mjs')],{env:{...process.env,EVIDENCE_DIR:out}});
 const browser=await webkit.launch({headless:true});
 try{
 const page=await browser.newPage();
 await h.navigate(page,(process.env.PREVIEW_URL||'http://127.0.0.1:62759/')+'?mode=pro&mobile=0&exam=1');await h.ready(page);
 const results=await page.evaluate(async input=>{
  const {readSheetFile}=await import('/assets/exampool/sheet/sheet-file.js');
  const {buildQuestionHtml}=await import('/assets/exampool/sheet/handoff.js');
  const {readEditablePng}=await import('/js/editable-png.js');
  const {prepareLoadedProject}=await import('/js/project-io.js');
  const q=(await readSheetFile('exam.5e',new Uint8Array(input))).pending.questions[0];
  const plan=await buildQuestionHtml(q,async f=>{const i=new Image();i.src=f.data;await i.decode();return {...f,width:i.naturalWidth,height:i.naturalHeight};},540,{native:true});
  const wasm=document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps.wasm;
  const Document=wasm.borrowDocumentHandle().constructor;
  const doc=Document.createEmpty();
  try{
   const pasted=JSON.parse(doc.pasteHtml(0,0,0,plan.html));if(!pasted.ok)throw Error('paste failed: '+JSON.stringify(pasted));
   const output=[];
   for(const kind of ['Hwp','Hwpx']){
    const bytes=doc['export'+kind]();const reopened=new Document(bytes);
    try{
     const layout=JSON.parse(reopened.getPageControlLayout(0));
     const images=layout.controls.filter(c=>c.type==='image');
     const sources=images.map(c=>readEditablePng(reopened.getControlImageData(c.secIdx,c.paraIdx,JSON.stringify(c.cellPath||[]),c.controlIdx),prepareLoadedProject));
     output.push({kind,bytes:[...bytes],sources});
    }finally{reopened.free();}
   }return output;
  }finally{doc.free();}
 },[...fs.readFileSync(path.join(out,'exam.5e'))]);
 for(const r of results){
  fs.writeFileSync(path.join(out,'export.'+r.kind.toLowerCase()),Buffer.from(r.bytes));
  const archive=CFB.read(Buffer.from(r.bytes),{type:'buffer'});
  const {readEditablePng}=await import('../js/editable-png.js');
  const embedded=[];
  for(let i=0;i<archive.FullPaths.length;i++)if(/BinData\//.test(archive.FullPaths[i])&&archive.FileIndex[i].content?.length){
   let png=new Uint8Array(archive.FileIndex[i].content);
   if(png[0]!==137)png=new Uint8Array(inflateRawSync(png));
   assert.deepEqual(Buffer.from(png),fs.readFileSync(path.join(out,'editable.png')));
   const source=readEditablePng(png);embedded.push(source);
   fs.writeFileSync(path.join(out,r.kind.toLowerCase()+'-embedded-'+embedded.length+'.png'),png);
  }
  assert.equal(embedded.length,1);
  for(const s of embedded){assert.ok(s?.source.pages[0].objects.some(o=>o.type==='labeler'));assert.ok(s.source.pages[0].objects.some(o=>o.type==='text'&&o.text==='A'));}
  r.embeddedSources=embedded;
 }
 fs.writeFileSync(path.join(out,'native-export.json'),JSON.stringify(results.map(({bytes,...r})=>({...r,byteLength:bytes.length})),null,2));
 await page.screenshot({path:path.join(out,'webkit.png')});
 console.log('PASS: HWP and HWPX reopened; editable background/text/leader retained');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
