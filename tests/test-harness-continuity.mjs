import test from 'node:test';
import assert from 'node:assert/strict';
import {withHistory,orderDraft} from '../assets/harness/continuity.js';
import {createAgentEngine} from '../assets/harness/agent.js';
import {findVoiceModel} from '../desktop/voice-model.cjs';
test('모드 변경 때 최근 제안과 조건 전달, 현재 지시 중복 제외',()=>{
 const history=[{role:'me',text:'물리학 포물선 운동'},{role:'ai',text:'두 속도가 수직'},{role:'me',text:'출제해'}];
 const context=withHistory('작업',history,'출제해');
 assert.match(context,/물리학 포물선 운동/);assert.match(context,/두 속도가 수직/);assert.doesNotMatch(context,/출제해/);
 assert.ok(withHistory('x'.repeat(19999),history,'출제해').length<=20000);
});
test('문항 대화는 큰 대화의 출제 조건을 함께 받고, 문항 지시가 뒤(우선)에 오며, 다른 문항 대화는 섞이지 않는다',()=>{
 const main=[{role:'me',text:'물리학Ⅰ 역학, 3점 합답형 위주, 평가원 난이도'},{role:'ai',text:'설계표 20문항 잡았어요'}];
 const q3=[{role:'me',text:'이 문항은 4점으로'},{role:'ai',text:'4점으로 올릴게요'},{role:'me',text:'그림 바꿔'}];
 const q5=[{role:'me',text:'5번은 전자기 유도로'}];
 const ctx=withHistory('상태',q3,'그림 바꿔',{project:main});
 assert.match(ctx,/큰 대화의 출제 조건/);assert.match(ctx,/평가원 난이도/);assert.match(ctx,/4점으로 올릴게요/);
 assert.ok(ctx.indexOf('평가원 난이도')<ctx.indexOf('이 문항은 4점으로'),'문항 대화가 뒤에(최근·우선)');
 assert.match(ctx,/문항 대화의 지시를 따른다/);
 assert.doesNotMatch(ctx,/전자기 유도/);assert.doesNotMatch(ctx,/"그림 바꿔"/);
 // 큰 대화 자체에서는 두 번 붙이지 않는다
 const top=withHistory('상태',main,'다음',{project:main});
 assert.doesNotMatch(top,/큰 대화의 출제 조건/);assert.equal(top.split('평가원 난이도').length,2);
 // 길이 한도: 큰 대화가 길어도 문항 대화 몫을 먼저 지키고 20000자를 넘지 않는다
 const long=Array.from({length:30},(_,i)=>({role:i%2?'ai':'me',text:'조건'+i+' '+'가'.repeat(2000)}));
 const big=withHistory('x'.repeat(12000),q3,'그림 바꿔',{project:long});
 assert.ok(big.length<=20000);assert.match(big,/4점으로 올릴게요/);
});
test('그림 뒤 조건을 앞에 배치하고 선지와 보기 보존',()=>{
 const q={blocks:['text','figure','text','bogi'].map((kind,id)=>({kind,id})),choices:[1,2,3]};
 assert.deepEqual(orderDraft(q).blocks.map(b=>b.id),[0,2,1,3]);assert.equal(q.choices.length,3);
});
test('같은 검색만 매 차례 한 번 실행하고 모든 호출에 응답',async()=>{
 let emit,calls=0,replies=0;
 const client={listen:(c,fn)=>{emit=fn;return ()=>{}},call:async p=>{if(p.action==='tool-reply')replies++;return {turnId:'t'}}};
 const agent=createAgentEngine({client,tools:{find_kice:{run:async()=>{calls++;return {results:[1]}}}}});
 for(let i=0;i<2;i++){
   const done=agent.send('기출');await Promise.resolve();
   for(const [callId,query] of ['운동','운동','힘'].entries())emit({kind:'tool',tool:'find_kice',callId,arguments:{query}});
   await new Promise(resolve=>setImmediate(resolve));emit({kind:'done',status:'completed'});await done;
 }
 assert.equal(calls,4);assert.equal(replies,6);
});
test('음성 모델이 없으면 파일 선택을 강제하지 않는다',()=>assert.equal(findVoiceModel(null,[]),null));
test('모델·모드를 바꿔 새 대화가 열려도 앞 대화의 조건과 제안을 새 대화에 넘긴다',async()=>{
 const {createConversationAgent}=await import('../assets/harness/conversation-run.js');
 const sent=[],listeners=new Map();
 const client={listen:(c,fn)=>{listeners.set(c,fn);return()=>listeners.delete(c)},call:async p=>{if(p.action==='start'){sent.push(p);queueMicrotask(()=>listeners.get(p.conversation)?.({kind:'done',status:'completed'}));return {turnId:null,threadId:'th-'+sent.length,toolsKey:'k',fresh:true};}return {}}};
 const work={projectId:'p1',ui:{},sources:{}};
 const conv=createConversationAgent({work,client,toolsFor:()=>({}),rulesFor:()=>'',toolsVersion:'v',save(){},toolLabel:()=>'',note(){}});
 const chat=[{role:'me',text:'물리학Ⅰ 역학적 에너지, 3점 합답형'},{role:'ai',text:'빗면 위 두 물체 A, B의 충돌로 잡을게요'}];
 const a=conv.engineFor('q',':model-a');await a.send('그렇게 해',{context:withHistory('상태',[...chat,{role:'me',text:'그렇게 해'}],'그렇게 해')});
 chat.push({role:'me',text:'그렇게 해'},{role:'ai',text:'1번 초안: 마찰 없는 빗면, A 질량 2m'});
 // 모델(또는 Pro↔Lite 모드)을 바꾸면 다른 대화(스레드)로 간다
 const b=conv.engineFor('q',':model-b');assert.notEqual(a,b);
 await b.send('B 질량을 3m으로',{context:withHistory('상태',[...chat,{role:'me',text:'B 질량을 3m으로'}],'B 질량을 3m으로')});
 assert.notEqual(sent[0].conversation,sent[1].conversation,'새 대화');
 assert.equal(sent[1].threadId,undefined,'앞 대화의 스레드를 빌려 쓰지 않음');
 for(const must of['물리학Ⅰ 역학적 에너지','3점 합답형','빗면 위 두 물체','A 질량 2m'])assert.ok(sent[1].context.includes(must),must+' 이어짐');
 assert.ok(!sent[1].context.includes('"B 질량을 3m으로"'),'지금 지시는 맥락에 중복하지 않음');
 // 다시 앞 모델로 돌아오면 그 모델의 스레드를 이어 쓰면서도 그 사이 대화가 맥락에 있다
 chat.push({role:'me',text:'B 질량을 3m으로'},{role:'ai',text:'B를 3m으로 바꿨어요'});
 await conv.engineFor('q',':model-a').send('해설도',{context:withHistory('상태',chat,'해설도')});
 assert.equal(sent[2].threadId,'th-1');assert.ok(sent[2].context.includes('B를 3m으로 바꿨어요'));
});
