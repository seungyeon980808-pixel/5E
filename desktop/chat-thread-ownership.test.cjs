const test = require('node:test');
// 1.7.3 보안 점검: 이어 쓰는 대화는 5E가 만든 것만(desktop-workspace-routing.test.cjs와 같은 가짜 app-server 틀, 따로 프로세스에서)
process.env.FIVE_E_IMAGE_TRANSPORT = 'agent';
// PATHFIX(11-20): codex 위치는 가짜 실행 파일로 고정한다(이 맥의 실제 codex·PATH와 상관없이).
{ const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '5e-routing-codex-')); const fake = path.join(dir, 'codex');
  fs.writeFileSync(fake, '#!/bin/sh\n'); fs.chmodSync(fake, 0o755); process.env.FIVE_E_CODEX_PATH = fake;
  process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }); }
const assert = require('node:assert/strict');
const Module = require('node:module');
const { pathToFileURL } = require('node:url');
const { EventEmitter } = require('node:events');
const { PassThrough, Writable } = require('node:stream');

function harness(options = {}) {
  const handlers = new Map(), events = [], requests = [], children = [];
  let ready, mainWindow;
  class Window {
    static getAllWindows() { return []; }
    constructor() { mainWindow = this; this.webContents = { mainFrame: { url: '' }, on() {}, send: (channel, payload) => events.push({channel, payload}), setWindowOpenHandler() {}, once() {} }; }
    isDestroyed() { return false; } loadFile(file) { this.webContents.mainFrame.url = pathToFileURL(file).href; } on() {} once() {} setMenu() {} setMenuBarVisibility() {} show() {}
  }
  const spawn = () => {
    const child = new EventEmitter(); children.push(child);
    child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.reply = msg => child.stdout.write(JSON.stringify(msg) + '\n');
    child.kill = () => { child.emit('exit', 0, null); return true; };
    process.nextTick(() => child.emit('spawn')); // 실제 자식처럼 떴다고 알린다(startServer가 기다림)
    child.stdin = new Writable({write(bytes, encoding, done) {
      const req = JSON.parse(String(bytes)); requests.push(req);
      if (req.method === 'initialize') child.reply({id:req.id,result:{}});
      if (req.method === 'thread/start') child.reply({id:req.id,result:{thread:{id:`thread-${req.id}`}}});
      if (options.onRequest?.(req, child)) { done(); return; }
      if (req.method === 'turn/start') child.reply({id:req.id,result:{turn:{id:`turn-${req.id}`}}});
      if (req.method === 'turn/interrupt') child.reply({id:req.id,result:{}});
      done();
    }});
    return child;
  };
  const original = Module._load;
  Module._load = function(name, ...args) {
    if (name === 'electron') return { app: { getName:()=> '5e-desktop-preview', getVersion:()=> '1.6.0', getPath:()=> options.userData || '/tmp', on(){}, dock:{setIcon(){}}, setAppUserModelId(){}, whenReady:()=>({then(cb){ready=cb;}}) }, BrowserWindow:Window, ipcMain:{handle:(n,f)=>handlers.set(n,f)}, Menu:{setApplicationMenu(){}}, nativeImage:{createFromPath:()=>({isEmpty:()=>false})} };
    if (name === 'node:child_process') return {...original.call(this,name,...args),spawn};
    return original.call(this,name,...args);
  };
  try { delete require.cache[require.resolve('./main.cjs')]; require('./main.cjs'); ready(); }
  finally { Module._load=original; delete require.cache[require.resolve('./main.cjs')]; }
  return { handlers,events,requests,children, call:(name,payload)=>handlers.get(`codex:${name}`)({sender:mainWindow.webContents,senderFrame:mainWindow.webContents.mainFrame},payload) };
}

// 1.7.3 보안 점검: 렌더러가 준 대화 ID는 5E가 만든 것만 이어 쓴다(다른 Codex 작업 대화를 잇지 않음).
test('chat resume only reuses conversations this app started (also after restart)', async () => {
 const userData=require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'5e-resume-'));
 const resumeReply={userData,onRequest:(req,child)=>{if(req.method==='thread/resume')child.reply({id:req.id,result:{thread:{id:req.params.threadId}}});return false;}};
 const h=harness(resumeReply);let a;
 try {
  const foreign=`foreign-${Date.now()}-${Math.random()}`;
  a=await h.call('send',{clientScope:'R1',text:'x',conversationId:foreign});
  assert.equal(h.requests.filter(r=>r.method==='thread/resume').length,0,'foreign id is not resumed');
  assert.notEqual(a.threadId,foreign);
 } finally { for (const c of h.children) c.kill(); }
 await new Promise(r=>setTimeout(r,200));// 목록 파일 쓰기
 const h2=harness(resumeReply);
 try {
  const b=await h2.call('send',{clientScope:'R1',text:'y',conversationId:a.threadId});
  assert.deepEqual(h2.requests.filter(r=>r.method==='thread/resume').map(r=>r.params.threadId),[a.threadId],'own thread is resumed after restart');
  assert.equal(b.threadId,a.threadId);
 } finally { for (const c of h2.children) c.kill(); }
});

test('하네스 그림 검사와 독립 풀이만 임시 대화로 요청한다', async () => {
 const h=harness({userData:require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'5e-check-'))});
 try {
  for(const clientScope of ['harness:figure-check:1','harness:solve:model:1','harness:exam:project']){
   const ephemeral=!clientScope.includes(':exam:');
   const result=await h.call('send',{clientScope,text:'검사',purpose:'chat'});
   const start=h.requests.filter(r=>r.method==='thread/start').at(-1);
   assert.equal(start.params.ephemeral,ephemeral);
   assert.deepEqual(start.params.environments,[]);
   assert.equal(result.conversationId===null,ephemeral);
   assert.equal(result.purpose,'chat');
  }
 } finally { for(const c of h.children)c.kill(); }
});
