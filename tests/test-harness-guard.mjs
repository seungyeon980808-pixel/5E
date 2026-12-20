// 1.8.0 출제 하네스 새 엔진 — 권한·안전망 판정(assets/harness/guard.js) 단위 검사. 화면·AI 없이.
import test from 'node:test';
import assert from 'node:assert/strict';
import {teacherIntent,checkDirect,checkAccept,normalizeChange,staleReason,DIRECT_CELL_CAP} from '../assets/harness/guard.js';

const base={permission:'direct',number:3,openNumber:null,questionCount:8,cells:1,lockedCells:0,stale:[],appliedThisTurn:0};
const direct=(text,over={})=>checkDirect({...base,...over,intent:teacherIntent(text)});

test('분명히 시킨 말은 바로 고침(권한 direct)', () => {
  for(const t of ['3번 선지 ②를 「오른쪽 2 m/s」로 교체해','3번 발문 좀 더 짧게 바꿔 줘','3번 ㄴ을 고쳐 주세요','@3번 정답을 ④로 바꿔','3번 선지 ② 바꿔 줄래?','3번 보기 ㄷ 빼 줘','3번 해설 다시 써 줘','3번을 합답형으로 만들어'])
    assert.equal(direct(t).direct,true,t+' → '+JSON.stringify(direct(t).reasons));
});
test('묻는 말·상의하자는 말은 제안으로 낮춤', () => {
  for(const t of ['3번 ㄴ 어색하지 않아?','3번은 너무 쉬운 것 같은데 어떻게 하면 좋을까?','3번 선지 ②가 맞나요?','3번 어때?','3번은 아직 고치지는 말고 의견만 말해 줘','3번 바꾸지 말고 의논하자','3번을 어떻게 바꾸면 좋을지 안만 말해 줘','3번 반영하지 마'])
    assert.equal(direct(t).direct,false,t);
  assert.equal(direct('3번 ㄴ 어색하지 않아?').reasons[0].code,'question');
  assert.equal(direct('3번 바꾸지 말고 의논하자').reasons[0].code,'discuss');
});
test('권한이 제안 후 받기면 어떤 말이든 제안', () => {
  const r=direct('3번 선지 ②를 교체해',{permission:'ask'});assert.equal(r.direct,false);assert.equal(r.reasons[0].code,'permission');
});
test('선생님 말에 나온 문항만 바로 고침', () => {
  assert.equal(direct('3번 선지 ② 교체해',{number:5}).direct,false);
  assert.equal(direct('3번 선지 ② 교체해',{number:5}).reasons[0].code,'scope');
  assert.equal(direct('2번이랑 3번 발문 줄여 줘',{number:2}).direct,true);
  // 번호를 안 말했으면: 열려 있는 문항이거나 문항이 하나뿐일 때만
  assert.equal(direct('선지 ② 교체해',{number:3,openNumber:3}).direct,true);
  assert.equal(direct('선지 ② 교체해',{number:3,openNumber:4}).direct,false);
  assert.equal(direct('발문 줄여 줘',{number:1,questionCount:1}).direct,true);
  assert.equal(direct('발문 줄여 줘',{number:1,questionCount:8}).direct,false);
});
test('잠긴 칸·낡은 글·칸 수 상한이면 제안으로 낮춤', () => {
  assert.equal(direct('3번 발문 바꿔',{lockedCells:1}).reasons[0].code,'locked');
  assert.equal(direct('3번 발문 바꿔',{stale:['그사이 글이 바뀌었어요']}).reasons[0].code,'stale');
  assert.equal(direct('3번 전부 고쳐',{cells:3,appliedThisTurn:DIRECT_CELL_CAP-2}).reasons[0].code,'cap');
  assert.equal(direct('3번 전부 고쳐',{cells:2,appliedThisTurn:DIRECT_CELL_CAP-2}).direct,true);
});
test('선생님 말이 없는 차례(앱 알림 등)는 바로 고치지 않음', () => {
  assert.equal(checkDirect({...base,intent:teacherIntent('')}).direct,false);
  assert.equal(checkDirect({...base,intent:null}).direct,false);
});
test('이미 뜬 제안 받기: direct거나 「반영해」가 있을 때만, 방금 만든 제안은 못 받음(ask)', () => {
  const i=teacherIntent('3번 그 제안 반영해');
  assert.equal(checkAccept({permission:'ask',intent:i,wantsApply:true}).ok,true);
  assert.equal(checkAccept({permission:'ask',intent:i,wantsApply:true,createdThisTurn:true}).ok,false);
  assert.equal(checkAccept({permission:'ask',intent:teacherIntent('3번 제안 좋네'),wantsApply:false}).ok,false);
  assert.equal(checkAccept({permission:'direct',intent:teacherIntent('3번 그걸로 해'),wantsApply:false}).ok,true);
  assert.equal(checkAccept({permission:'direct',intent:teacherIntent('3번은 아직 반영하지 마'),wantsApply:false}).ok,false);
});
test('변경 다듬기와 「고치기 전 글」 대조', () => {
  assert.deepEqual(normalizeChange({path:'choice',number:2,value:'오른쪽 2 m/s',before:'오른쪽 3 m/s'}),{path:'choice',index:1,value:'오른쪽 2 m/s',before:'오른쪽 3 m/s'});
  assert.deepEqual(normalizeChange({path:'answer',value:'4'}),{path:'answer',value:4});
  assert.deepEqual(normalizeChange({path:'bogi',line:'ㄴ',value:'새 글',before:'옛 글'}),{path:'bogi',line:'ㄴ',value:'새 글',before:'옛 글'});
  for(const bad of [null,{path:'type',value:'x'},{path:'choice',number:6,value:'x'},{path:'choice',value:'x'},{path:'answer',value:0},{path:'ask',value:'  '},{path:'bogi',value:'x'},{path:'ask',value:'가'.repeat(9000)}])assert.throws(()=>normalizeChange(bad));
  assert.equal(staleReason({path:'choice',before:'오른쪽  3 m/s'},'오른쪽 3 m/s'),null);// 띄어쓰기 차이는 같은 글
  assert.ok(staleReason({path:'choice',before:'오른쪽 3 m/s'},'왼쪽 3 m/s'));
  assert.ok(staleReason({path:'ask'},'지금 발문'));// 글 칸은 before가 꼭 있어야
  assert.equal(staleReason({path:'answer'},2),null);// 숫자 칸은 before 없어도 됨
  assert.ok(staleReason({path:'answer',before:'3'},2));
});
test('선생님 말에서 문항 번호 뽑기', () => {
  assert.deepEqual(teacherIntent('1·3번 그대로, 8번 섭씨로 반영해').numbers,[1,3,8]);
  assert.deepEqual(teacherIntent('2~4번 발문 줄여 줘').numbers,[2,3,4]);
  assert.deepEqual(teacherIntent('5, 7번이랑 10번').numbers,[5,7,10]);
  assert.deepEqual(teacherIntent('@12번 지목').numbers,[12]);
  assert.deepEqual(teacherIntent('번호 없이 말하기').numbers,[]);
});

import {isPlaceholder,teacherPlanText,wantsPlanApply,saidByTeacher} from '../assets/harness/guard.js';
test('만드는 도구: 자리만 채운 값 거르기', () => {
  for(const v of ['','미정',' 없음 ','unknown',null,undefined,[]])assert.equal(isPlaceholder(v),true,String(v));
  for(const v of ['물리학',0,16,['운동량'],{상:2}])assert.equal(isPlaceholder(v),false,JSON.stringify(v));
});
test('만드는 도구: 선생님이 직접 시킨 설계표 말·설계표 안 받기 말', () => {
  assert.equal(teacherPlanText('난이도는 상2·중4·하2로'),true);
  assert.equal(teacherPlanText('8번은 충돌 문항으로'),true);
  assert.equal(teacherPlanText('난이도는 상2·중4·하2로',{discuss:true}),false);
  assert.equal(teacherPlanText('좋아'),false);
  assert.equal(teacherPlanText(''),false);
  assert.equal(wantsPlanApply('설계표 반영해'),true);
  assert.equal(wantsPlanApply('추천대로 해 줘'),true);
  assert.equal(wantsPlanApply('설계표 좋네'),false);
});
test('만드는 도구: 선생님이 말한 값인지(낱말·숫자가 말에 있어야)', () => {
  const t='물리학 운동량과 충격량 단원으로 3문항 시험지 만들자. 총점 10점. 통합과학1, 고1.';
  assert.equal(saidByTeacher('통합과학1',t),true);
  assert.equal(saidByTeacher(3,t),true);
  assert.equal(saidByTeacher(10,t),true);
  assert.equal(saidByTeacher(['운동량과 충격량'],t),true);
  assert.equal(saidByTeacher(20,t),false);// 20은 말에 없음(10·1은 있어도)
  assert.equal(saidByTeacher(1,t),true);// 「고1」의 1
  assert.equal(saidByTeacher('중간고사',t),false);
  assert.equal(saidByTeacher({상:1,중:1,하:1},t),true);// 숫자 1이 말에 있음 — 느슨함(낮추는 쪽 판정이라 괜찮음)
  assert.equal(saidByTeacher('물리학',''),false);
});

// 11-27 엔진 화면 시안 v1: 고친 칸 「언제」와 새 엔진 답의 간단한 마크다운
import {relTime,mdLines} from '../assets/harness/guard.js';
test('고친 칸 표시의 언제: 방금 · n분 전 · n시간 전 · n일 전', () => {
  const now=Date.parse('2026-11-27T10:00:00Z');
  assert.equal(relTime('2026-11-27T09:59:40Z',now),'방금');
  assert.equal(relTime('2026-11-27T09:55:00Z',now),'5분 전');
  assert.equal(relTime('2026-11-27T07:00:00Z',now),'3시간 전');
  assert.equal(relTime('2026-11-25T10:00:00Z',now),'2일 전');
  assert.equal(relTime('엉뚱한 값',now),'방금');
  assert.equal(relTime('2026-11-27T10:05:00Z',now),'방금');// 시계가 조금 앞서도
});
test('새 엔진 답의 마크다운: 굵게·목록·인용·제목만, 먼저 이스케이프', () => {
  assert.deepEqual(mdLines('**3번** 고쳤어요\n\n- 선지 ②\n> 원문\n### 정리'),[
    {kind:'p',html:'<b>3번</b> 고쳤어요'},{kind:'li',html:'선지 ②'},{kind:'qt',html:'원문'},{kind:'h',html:'<b>정리</b>'}]);
  const x=mdLines('<img src=x onerror=alert(1)> **<script>**');
  assert.equal(x.length,1);assert.ok(!/<img|<script/.test(x[0].html));assert.ok(x[0].html.includes('&lt;img'));
  assert.equal(mdLines('* 별표 목록')[0].kind,'li');
  assert.equal(mdLines('**닫히지 않은 굵게')[0].html,'**닫히지 않은 굵게');
  assert.equal(mdLines('A > B 비교')[0].kind,'p');
  assert.deepEqual(mdLines('\n\n'),[]);
});
import {eulReul} from '../assets/harness/guard.js';
test('되돌린 칸 말끝 조사(을/를)', () => {
  assert.equal(eulReul('3번 정답'),'을');assert.equal(eulReul('2번 선지 ②'),'를');assert.equal(eulReul('선지 ①'),'을');
  assert.equal(eulReul('3번 발문'),'을');assert.equal(eulReul('3번 자료 (가)'),'를');assert.equal(eulReul(''),'을');assert.equal(eulReul('4번 배점 4'),'를');
});

// 11-28: 그래프 칸과 그림 칸이 같이 있을 때 시킨 종류의 빈 칸을 고른다.
import {pickFigureSlot} from '../assets/harness/guard.js';
test('그림 칸 고르기: 같은 종류의 빈 칸 먼저', ()=>{
  const g={kind:'figure',label:'그래프',figure:null},p={kind:'figure',label:'그림',figure:null};
  assert.equal(pickFigureSlot([p,g],'graph').slot,g);
  assert.equal(pickFigureSlot([p,g],'figure').slot,p);
});
test('그림 칸 고르기: 그 종류 칸이 차 있으면 다른 종류 칸에 넣지 않음', ()=>{
  const g={kind:'figure',label:'그래프',figure:{data:'data:x'}},p={kind:'figure',label:'그림',figure:null};
  const r=pickFigureSlot([g,p],'graph');assert.equal(r.slot,null);assert.match(r.why,/그래프 칸은 이미/);
  assert.equal(pickFigureSlot([g,p],'figure').slot,p);
});
test('그림 칸 고르기: 이름 없는 칸·한 칸뿐·없음·다 참', ()=>{
  const a={kind:'figure',label:'',figure:null},p={kind:'figure',label:'그림',figure:null};
  assert.equal(pickFigureSlot([p,a],'graph').slot,a);
  assert.equal(pickFigureSlot([p],'graph').slot,p);// 그림 칸 하나뿐이면 그래프도 거기에
  assert.equal(pickFigureSlot([{kind:'text',text:'x'}],'graph').slot,null);
  assert.match(pickFigureSlot([{kind:'figure',label:'그림',figure:{data:'d'}}],'graph').why,/이미 그림/);
});
import {deferred} from '../assets/harness/guard.js';
test('미루는 말: 풀이 검사는 나중에 → 참, 풀이 검사 해 줘 → 거짓', ()=>{
  for(const t of ['풀이 검사는 나중에 할게','검사는 하지 마','풀이 검사 아직 말고 1번만 봐 줘','풀이 검사는 됐어'])assert.equal(deferred(t),true,t);
  for(const t of ['풀이 검사 해 줘','두 모델로 풀어 봐','판 올리고 풀이 검사까지','1번 그래프 알려 줘'])assert.equal(deferred(t),false,t);
});

// 11-29 말 알아듣기 24문장×3: 「다른 문항은 건드리지 마」는 범위를 좁히는 말이지 의논이 아니다(S2 3번 모두 제안으로 빠짐).
test('범위를 좁히는 「다른 건 건드리지 마」는 의논이 아니고, 「그냥 둬」는 의논', () => {
  for (const t of ['8번 배점을 3점으로 바꿔. 다른 문항 배점은 건드리지 마.', '3번 고쳐. 나머지는 바꾸지 마', '2번 발문 다듬어. 그 외에는 고치지 말고'])
    assert.equal(teacherIntent(t).discuss, false, t);
  for (const t of ['1번 정답은 절대 바꾸지 마. 확인만 해 줘.', '다른 건 건드리지 말고 생각만 해 봐', '5번 발문은 나중에 내가 직접 고칠 거야. 지금은 그냥 둬.', '2번 그대로 둬', '4번 안만 말해 줘. 아직 고치지는 말고.'])
    assert.equal(teacherIntent(t).discuss, true, t);
  assert.equal(checkDirect({ permission: 'direct', intent: teacherIntent('8번 배점을 3점으로 바꿔. 다른 문항 배점은 건드리지 마.'), number: 8, questionCount: 8 }).direct, true);
  assert.equal(checkDirect({ permission: 'direct', intent: teacherIntent('8번 배점을 3점으로 바꿔. 다른 문항 배점은 건드리지 마.'), number: 7, questionCount: 8 }).direct, false);
});

// 12-11 A6: 말풍선 수식 — 수식을 먼저 떼어 내고 나머지만 이스케이프·마크다운, \가 빠진 흔한 명령은 살림.
import {splitMath,fixTex} from '../assets/harness/guard.js';
test('말풍선 수식: $…$ · $$…$$ · \\(…\\)를 떼어 그리고, 굵게는 수식 밖만', () => {
  const m=(t,d)=>`[${d?'D:':''}${t}]`;
  assert.deepEqual(mdLines('속력은 $\\sqrt{3}v$, 에너지는 $\\frac{1}{2}mv^2$',{math:m}),[{kind:'p',html:'속력은 [\\sqrt{3}v], 에너지는 [\\frac{1}{2}mv^2]'}]);
  assert.equal(mdLines('**답** $a*b*c$ 와 **끝**',{math:m})[0].html,'<b>답</b> [a*b*c] 와 <b>끝</b>');
  assert.equal(mdLines('$$\nE=mc^2\n$$ 그리고 \\(x^2\\)',{math:m})[0].html,'[D:E=mc^2] 그리고 [x^2]');
  assert.equal(mdLines('- 넓이 $x<y$',{math:m})[0].kind,'li');
  assert.equal(mdLines('값은 $5 와 $10',{math:m})[0].html,'값은 $5 와 $10');// 돈 표시는 수식 아님
  assert.equal(mdLines('$x<y$')[0].html,'$x&lt;y$');// 그리는 함수가 없으면 글 그대로(이스케이프)
  assert.ok(!/<img/.test(mdLines('$<img src=x>$ <img>',{math:()=>{throw new Error('x');}})[0].html));// 그리다 실패해도 이스케이프
  assert.equal(mdLines('a $x$ b',{math:m,md:false})[0].html,'a [x] b');
  assert.equal(mdLines('* 별 $a*b$',{math:m,md:false})[0].html,'* 별 [a*b]');
});
test('\\가 빠진 흔한 명령 살리기', () => {
  assert.equal(fixTex('sqrt{3}v'),'\\sqrt{3}v');
  assert.equal(fixTex('frac{1}{2}mv^2'),'\\frac{1}{2}mv^2');
  assert.equal(fixTex('\\sqrt{2}+sqrt{3}'),'\\sqrt{2}+\\sqrt{3}');
  assert.equal(fixTex('2 times 3, theta=30^circ'),'2 \\times 3, \\theta=30^\\circ');
  assert.equal(fixTex('\\cdots ab'),'\\cdots ab');
  assert.equal(splitMath('a $sqrt{2}$ b').find(p=>p.tex).tex,'\\sqrt{2}');
});

test('발문만 수정하고 선지와 정답을 유지하는 요청은 발문에만 적용',()=>{
  const text='3번 문항의 발문만 “태양 전지가 빛을 받을 때 일어나는 에너지 전환은?”으로 바꿔 줘. 선지, 정답은 그대로 둬.';
  assert.equal(direct(text,{paths:['ask']}).direct,true);
  for(const paths of [[],['answer'],['choice'],['ask','answer']])
    assert.equal(direct(text,{paths,cells:paths.length||1}).direct,false);
  assert.equal(direct(text,{permission:'ask',paths:['ask']}).direct,false);
  assert.equal(direct('3번 발문은 그대로 둬.',{paths:['ask']}).direct,false);
});

test('유지할 번호와 의논만 요청한 문항은 직접 수정과 제안 수락 모두 보호한다',()=>{
  for(const [text,number,ok] of [['5번은 그대로 두고 6번만 바꿔 줘',5,false],['5번은 그대로 두고 6번만 바꿔 줘',6,true],['2~5번 빼고 6번만 바꿔 줘',4,false],['5번 수정하지 마',5,false],['5번 설명만 해 줘',5,false],['5번이 맞아?',5,false],['6번만 반영해',5,false]]){
    const opts={permission:'direct',intent:teacherIntent(text),number};
    assert.equal(checkDirect(opts).direct,ok,text);
    assert.equal(checkAccept(opts).ok,ok,text);
    assert.equal(checkAccept({...opts,createdThisTurn:true}).ok,false);
  }
});

test('왼쪽 그림만 교체 요청은 오른쪽 보존 조건과 함께 동작한다',async()=>{
  const {scopedFigureReplacement:target}=await import('../assets/harness/guard.js');
  const text='4번의 왼쪽 이중 슬릿 실험 그림만 지금 다시 그려서 교체해 줘. 간격은 1:4:2. 오른쪽 그래프와 글, 다른 문항은 그대로 둬. (가)는 조판에서 붙여.';
  const q={number:'4',blocks:['a','b'].map(id=>({id,kind:'figure',figure:{data:'png'}}))};
  assert.equal(target(text,q,'figure','replace'),'a');
  assert.equal(target(text,q,'figure','replace','b'),null);
  assert.equal(target(text,q,'figure','remove'),null);
  assert.equal(target(text,q,'graph','replace'),null);
  assert.equal(target(text,{...q,number:'3'},'figure','replace'),null);
  assert.equal(target(text+' 수정하지 마.',q,'figure','replace'),null);
});
