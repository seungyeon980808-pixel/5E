const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { dailyUsage } = require('./daily-usage.cjs');

function setup() {
  const window = new EventEmitter();
  window.webContents = new EventEmitter();
  window.isDestroyed = () => false;
  window.isVisible = () => true;
  window.isFocused = () => true;
  const emit = async (source, event, data) => {
    for (const fn of source.rawListeners(event)) await fn.call(source, {}, data);
  };
  return {
    window, start: () => emit(window.webContents,'did-finish-load'),
    focus: () => emit(window,'focus'),
    mouse: type => emit(window.webContents,'before-mouse-event',{type,x:12,y:32}),
    key: () => emit(window.webContents,'before-input-event',{key:'a'}),
  };
}

async function fixture(t) {
  const { handleUsage } = await import('../cloudflare/desktop-usage/index.mjs');
  const sql = new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  for (const file of ['0001_usage.sql','0002_daily.sql','0003_totals.sql']) {
    sql.exec(fs.readFileSync(path.join(__dirname,'../cloudflare/desktop-usage/migrations',file),'utf8'));
  }
  const DB = {
    prepare: statement => ({ bind: (...args) => ({
      first: () => sql.prepare(statement).get(...args),
      run: () => sql.prepare(statement).run(...args),
    }) }),
    batch: async statements => statements.map(statement => statement.run()),
  };
  const server = { DB, USAGE_SECRET:crypto.randomUUID(), WRITES:{limit:()=>({success:true})} };
  let time = Date.parse('2026-12-23T14:59:00Z');
  const dir = fs.mkdtempSync(path.join(process.env.EVIDENCE_DIR || os.tmpdir(),'5e-usage-'));
  const app = {isPackaged:true,getPath:()=>dir};
  const requests = [];
  const handle = req => handleUsage(req,server,time);
  const send = (url,init) => {
    requests.push(JSON.parse(init.body));
    return handle(new Request(url,init));
  };
  const stats = async () => (await handle(new Request('https://usage.example.org/api/desktop-usage'))).json();
  const open = (options={}) => dailyUsage({app,env:{},clock:()=>time,send,...options});
  const attach = options => open(options).attach;
  return {DB, open, attach, requests, stats, sql, handle, send, advance:ms=>time+=ms};
}

test('작업 창과 시험지 창 동시 실행·재시작에도 하루 한 번이고 자정 이후 실제 사용 때만 갱신한다', async t => {
  const f = await fixture(t);
  const a=setup(), b=setup(), afterRestart=setup(), attach=f.attach();
  attach(a.window); attach(b.window);
  await Promise.all([a.start(),b.start(),a.focus()]);
  f.attach()(afterRestart.window);
  await afterRestart.start();
  assert.equal(f.requests.length,1);
  assert.deepEqual(Object.keys(f.requests[0]),['visitorId']);
  assert.equal((await f.stats()).today,1);
  f.advance(120000);
  await afterRestart.mouse('mouseMove');
  assert.equal((await f.stats()).today,0);
  await afterRestart.mouse('mouseDown');
  await afterRestart.key();
  assert.deepEqual(f.requests,[f.requests[0],f.requests[0]]);
  assert.deepEqual(await f.stats(),{date:'2026-12-24',timezone:'Asia/Seoul',today:1,total:1});
  const row=f.sql.prepare('SELECT * FROM installations').get();
  assert.notEqual(row.fingerprint,f.requests[0].visitorId);
  assert.deepEqual(f.sql.prepare('SELECT day, count(*) AS n FROM daily_installations GROUP BY day ORDER BY day').all().map(r=>[r.day,r.n]),
    [['2026-12-23',1],['2026-12-24',1]]);
});

test('설정에서 끄면 다시 켤 때까지 재시작 뒤에도 보내지 않는다',async t=>{
  const f=await fixture(t), a=setup(), usage=f.open();
  assert.equal(await usage.enabled(),true);
  await usage.setEnabled(false);
  usage.attach(a.window);
  await a.start(); await a.key();
  const restarted=f.open(), b=setup();
  assert.equal(await restarted.enabled(),false);
  restarted.attach(b.window);
  await b.start(); await b.key();
  assert.equal(f.requests.length,0);
  await restarted.setEnabled(true);
  await b.key();
  assert.equal(f.requests.length,1);
  assert.equal(await f.open().enabled(),true);
});

test('보내는 도중에 꺼도 끈 설정이 남는다',async t=>{
  const f=await fixture(t), a=setup();
  let usage;
  usage=f.open({send:async (url,init)=>{ await usage.setEnabled(false); return f.send(url,init); }});
  usage.attach(a.window);
  await a.start();
  assert.equal(await f.open().enabled(),false);
});

test('기능 통계는 정해 둔 세 칸과 운영체제·버전만 보낸다',async t=>{
  const f=await fixture(t);
  let sent;
  const usage=f.open({app:{isPackaged:true,getPath:()=>'',getVersion:()=>'1.8.1-preview.2'},send:async (_url,init)=>{ sent=JSON.parse(init.body); return new Response(null,{status:204}); }});
  assert.equal(await usage.sendFeatures({active:true,spots:{file:1},results:[],file:'시험지.5e'}),true);
  assert.deepEqual(sent,{source:'desktop',os:process.platform==='win32'?'win':'mac',version:'1.8.1',active:true,spots:{file:1},results:[]});
});

test('1년이 지난 번호별 기록은 하루 합계만 남긴다',async t=>{
  const f=await fixture(t);
  const { pruneUsage }=await import('../cloudflare/desktop-usage/index.mjs');
  const add=f.sql.prepare('INSERT INTO daily_installations VALUES (?,?)');
  for(const row of [['2025-12-20','a'],['2025-12-20','b'],['2026-12-20','a']])add.run(...row);
  const now=Date.parse('2026-12-23T14:59:00Z');
  await pruneUsage(f.DB,now);
  await pruneUsage(f.DB,now);
  assert.deepEqual(f.sql.prepare('SELECT day FROM daily_installations').all().map(r=>r.day),['2026-12-20']);
  assert.deepEqual(f.sql.prepare('SELECT day,total FROM daily_totals').all().map(r=>[r.day,r.total]),[['2025-12-20',2]]);
});

test('통신이 끊겨도 편집을 막지 않고 다음 활동에서 같은 번호로 재시도한다',async t=>{
  const f=await fixture(t), a=setup();
  const payloads=[];
  f.attach({send:(url,init)=>{
    payloads.push(init.body);
    if(payloads.length===1)throw new TypeError('오프라인');
    return f.send(url,init);
  }})(a.window);
  await a.start();
  await a.key();
  assert.equal(payloads.length,1);
  f.advance(300001);
  await a.key();
  assert.deepEqual(payloads,[payloads[0],payloads[0]]);
  assert.equal((await f.stats()).today,1);
});

test('검사용·개발용·비활성화·배경 창은 세지 않는다',async t=>{
  const f=await fixture(t);
  for(const options of [{app:{isPackaged:false}},{env:{FIVE_E_SMOKE_TEST:'1'}},{env:{FIVE_E_DEV_USER_DATA:'dev'}},
    {env:{DO_NOT_TRACK:'1'}},{env:{FIVE_E_DISABLE_USAGE:'1'}}]){
    const a=setup(); f.attach(options)(a.window); await a.start(); await a.focus();
  }
  const b=setup(); b.window.isFocused=()=>false; f.attach()(b.window); await b.start();
  assert.equal(f.requests.length,0);
});

test('중복 번호는 한 번만 세고 웹에서의 쓰기와 부가 정보는 거부한다',async t=>{
  const f=await fixture(t);
  const post=(body,extra={})=>f.handle(new Request('https://usage.example.org/api/desktop-usage',{
    method:'POST',headers:{'X-5E-Desktop':'1','Content-Type':'application/json',...extra},body:JSON.stringify(body),
  }));
  const body={visitorId:crypto.randomUUID()};
  assert.equal((await post(body,{Origin:'https://www.5e.ai.kr'})).status,403);
  assert.equal((await post({...body,filename:'x'})).status,400);
  await Promise.all([post(body),post(body),post({visitorId:crypto.randomUUID()})]);
  assert.equal((await f.stats()).today,2);
});
