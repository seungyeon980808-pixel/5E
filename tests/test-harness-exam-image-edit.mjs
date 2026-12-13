import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {embedExamImageEdits} from '../assets/harness/model/exam-image-edit.js';
import {readEditablePng} from '../js/editable-png.js';
import {prepareLoadedProject} from '../js/project-io.js';
import {buildSheetProject,readSheetFile} from '../assets/exampool/sheet/sheet-file.js';
import {newQuestion,block,FORMAT} from '../assets/exampool/sheet/model.js';
const out=process.env.EVIDENCE_DIR || '.omo/evidence/task12-image-edit';
const bytes=await readFile(new URL('./fixtures/rights-clear-smoke.png',import.meta.url));
const data='data:image/png;base64,'+bytes.toString('base64');
const q=newQuestion('1','서술형'); q.ask='그림을 설명하시오.'; const b=block('figure'); b.figure={name:'diagram.png',data};q.blocks.push(b);
const imageEdit={data,backgroundSize:{width:500,height:400},labelPlan:{frozen:true,relationGroups:[],labels:[
 {id:'a',text:'A',mode:'text',position:{x:.2,y:.2},anchor:{x:.2,y:.3},typography:{role:'name'}},
 {id:'b',text:'B',mode:'leader',position:{x:.7,y:.2},anchor:{x:.7,y:.5},typography:{role:'name'}}]}};
// 실제 하네스와 같은 authoring 형식으로 만든다.
const {ensureAuthoring}=await import('../assets/exampool/authoring/session.js');
ensureAuthoring(q).figures.push({blockId:b.id,kind:'image',description:'diagram',resultHash:null,editable:true,revision:0,imageEdit});
const bundle={format:FORMAT,scope:'exam',questions:[q],documents:[],exams:[]};
test('imageEdit survives sheet archive and restores editable background, text and leader',async()=>{
 const before=structuredClone(bundle), result=await embedExamImageEdits(bundle);
 assert.deepEqual(bundle,before);
 const fig=result.questions[0].blocks.find(x=>x.id===b.id).figure;
 const embedded=Buffer.from(fig.data.split(',')[1],'base64');
 const restored=readEditablePng(embedded,prepareLoadedProject);
 assert.ok(restored.source.pages[0].objects.some(o=>o.type==='text'&&o.text==='A'));
 assert.ok(restored.source.pages[0].objects.some(o=>o.type==='labeler'));
 assert.equal(restored.source.pages[0].objects[0].src,data);
 assert.deepEqual(embedded.subarray(0,bytes.length-12),bytes.subarray(0,bytes.length-12));
 const pack=new Uint8Array(await buildSheetProject(result).arrayBuffer());
 const reopened=await readSheetFile('test.5e',pack);
 assert.equal(reopened.pending.questions[0].blocks.find(x=>x.id===b.id).figure.data,fig.data);
 assert.equal((await embedExamImageEdits(result)).questions[0].blocks.find(x=>x.id===b.id).figure.data,fig.data);
 await mkdir(out,{recursive:true});await writeFile(out+'/editable.png',embedded);await writeFile(out+'/exam.5e',pack);
 await writeFile(out+'/source.json',JSON.stringify(restored,null,2));
});
test('ordinary figures remain byte-identical',async()=>{
 const ordinary=structuredClone(bundle);delete ordinary.questions[0].authoring;
 assert.deepEqual(await embedExamImageEdits(ordinary),ordinary);
});
