// 분석 카드는 설계의 참고 자료다. 원문을 읽었다는 표시나 정답 근거로 사용하지 않는다.
export const physicsSubject=s=>/^(?:물리(?:학)?(?:Ⅰ|Ⅱ|II?|[12])?|p[12]|역학과에너지|고급물리학)$/.test(String(s||'').replace(/\s/g,''));

const actions=[
  ['위치 자료',/위치|좌표|변위|거리.*시간/],
  ['방향 판별',/방향|부호|반발|되돌|역방향/],
  ['실험 해석',/센서|실험|측정|기록/],
  ['조건 비교',/비교|두 상황|각각.*경우/],
  ['사건 복원',/연속|순서|두 번|순차/],
  ['비례 추론',/질량비|속력비|비례|비율/],
  ['그래프 해석',/그래프|기울기|넓이/],
  ['에너지 관계',/에너지|일의 양|일과/]
];
const tags=text=>actions.filter(([,r])=>r.test(text)).map(([name])=>name);
const norm=s=>String(s||'').replace(/\s/g,'');
const momentum=s=>/운동량|충돌|충격량/.test(s)&&!/각운동량/.test(s);
const shorten=(s,n=125)=>String(s||'').replace(/\s+/g,' ').slice(0,n);

// 거리·속력·위치가 같아도 다른 단원의 문제는 교사의 첫 기출 후보로 쓰지 않는다.
// 소재가 겹치면 구체적인 개념부터 판별한다. 자료 전체를 받아도 초기 연도에 치우치지 않게 한다.
const conceptGroups=[
  /물질파|드브로이|전자현미경/,/광전효과|광전자|광양자/,/에너지준위|선스펙트럼|전자전이|방출선|흡수선|원자스펙트럼/,
  /에너지띠|띠간격|원자가띠|전도띠/,/렌즈|초점거리/,/간섭|광로차/,/굴절|전반사/,
  /전자기유도|유도전류|유도기전력|자기선속/,/축전기|전기용량/,/자성체|강자성|상자성|반자성/,
  /전자석|전동기|전류의자기작용|전류에의한자기장/,/전기장|전기력선/,/소비전력|저항의연결|전기회로/,
  /돌림힘|토크|역학적평형|힘의평형|받침점|막대의평형/,/충돌|충격량|운동량보존/,/등가속도/,
  /열기관|열효율/,/열에너지|열역학|내부에너지/,/역학적에너지|마찰손실/,/운동에너지|퍼텐셜에너지|위치에너지/
];
const topicOf=s=>conceptGroups.find(r=>r.test(norm(s)));
const reasoningChecks='두 시점의 값이 같다는 이유만으로 사이 구간이 일정하다고 가정하지 않는다. 일의 부호와 에너지 감소량을 구분한다. 비교하는 지점 간 공통 조건과 부호 판단에 필요한 기준량의 양수 조건을 명시한다. 에너지띠가 겹칠 때 전자의 점유가 가능한지 검토한다. 잔류 자기, 저속 근사, 매질 속 파장처럼 결론에 필요한 전제만 지문에 쓴다. 표의 값 하나를 가리고도 같은 답이면 그 자료가 필요한지 재검토한다.';

// 먼저 개념과 자료의 역할을 비교한다. 같은 배점은 동점에 가까운 경우에만 우대한다.
export function selectPhysics(cards,row,{ideas=false,limit=2}={}){
  const goal=[row.unit,row.twist].join(' '),wanted=tags(goal);
  const terms=String(row.unit||'').split(/[\s·,]+/).filter(t=>t.length>=2&&!['물리학','법칙','보존','운동','관계'].includes(t));
  const topic=topicOf(row.unit)||topicOf(goal);
  const candidates=[];
  for(const [index,c] of cards.entries()){
    if(!/^p[12]_/.test(c?.id||''))continue;
    const core=[...(c.concepts||[]),c.template,c.keyIdea].join(' ');
    if(topic&&!topic.test(norm(core)))continue;
    if(/돌림힘|받침점|막대의?\s*평형/.test(goal)&&!/돌림힘|받침|토크|막대/.test(core))continue;
    if(/마찰/.test(goal)&&/전기장|전기력/.test(core)&&!/전기장|전기력/.test(goal))continue;
    if(!topic&&momentum(goal)&&!momentum(core))continue;
    if(!topic&&/운동량\s*보존/.test(goal)&&!/운동량\s*보존|충돌/.test(core))continue;
    const exact=topic&&topic.test(norm((c.concepts||[]).join(' ')))?3:0;
    const match=terms.filter(t=>norm(core).includes(norm(t))).length;
    if(!topic&&!momentum(goal)&&terms.length&&!match)continue;
    const focus=c.template+' '+c.skeleton,features=tags(focus);
    const hits=wanted.filter(t=>features.includes(t));
    const primary=topic&&topic.test(norm(c.concepts?.[0]))?5:0;
    const score=primary+exact+match*3+hits.length*4+(row.difficulty&&c.diff===row.difficulty?2:0)
      +(row.points&&Number(c.points)===Number(row.points)?0.5:0)-Math.min(index,20)/20;
    candidates.push({c,features,hits,score});
  }
  const taken=new Set(),out=[];
  while(candidates.length&&out.length<limit){
    const weight=x=>x.score+(ideas?5:1)*x.features.filter(t=>!taken.has(t)).length;
    candidates.sort((a,b)=>weight(b)-weight(a));
    const {c,features,hits}=candidates.shift();
    if(out.some(x=>x.ref===c.id||(c.skeleton&&x.flow===shorten(c.skeleton,180))))continue;
    const focus=hits.find(t=>!taken.has(t))||features.find(t=>!taken.has(t))||hits[0]||features[0]||c.template;
    taken.add(focus);
    out.push({ref:c.id,title:c.title,focus,flow:shorten(c.skeleton,180),idea:shorten(c.keyIdea),
      reason:shorten(c.diffWhy),trap:shorten(c.trap),difficulty:c.diff,style:shorten(c.style?.[0],80)});
  }
  return out;
}

export const physicsDialogue=`
[물리 출제 대화 — 문항 하나 자동 작성 순서보다 먼저 의도를 구별]
· 2022 개정 물리학을 요청한 경우 과목은 물리학으로 유지한다. 물리학Ⅰ·Ⅱ 기출은 발상만 참고하고 성취기준은 find_standard(edition 2022, subject 물리학)에서 확인한다. 물리학 실험·고급 물리학·전자기와 양자의 기준을 대신 붙이지 않는다. 요청과 해당 과목의 범위가 다르면 차이를 한 줄로 설명하고 확인한다.
· 교사가 표만 원하면 상의부터 카드까지 표에 필요한 값을 모두 주고 그래프를 읽으라고 하지 않는다. 과목과 자료 형식은 선택 후에도 유지한다.
· 바로 출제: 이미 알려 준 과목·범위는 다시 묻지 않는다. 빠진 필수 조건이나 답을 바꾸는 모순만 묶어 확인한다. 나머지는 가정으로 짧게 알리고 출제한다.
· 기출 탐색은 상의하거나 기출을 요구할 때 한다. 이미 자료와 목표가 정해진 단일 문항의 바로 출제는 불필요한 기출 통계 검색을 생략하고 put_question 한 번에 모든 칸을 넣는다. 같은 문항을 write_questions와 중복 작성하지 않는다. 먼저 이번 차례 find_standard의 실제 ref로 확인한다. 표는 rows에 머리글과 값을, 합답형은 별도의 bogi 블록 lines에 각 진술을 넣는다. 해설은 한글 그대로, 줄마다 실제 줄바꿈을 쓴다.
· 상의 중 제시한 수치도 검산한다. 등간격 간섭무늬에서 중심부터 같은 거리를 정수배 했을 때의 명암이 모순되지 않는지, 차수가 유일한지 확인한다. 전자기 유도에서는 한 바퀴당 선속과 감은 수를 구분하고 순간값이면 구간별 선형 변화를 명시한다. 요청한 성취기준과 문항이 평가하는 내용에 차이가 있으면 짧게 알린다.
· 성취기준 해설이 기술 활용을 강조하면 장치 이름만 붙인 계산 문항은 피한다. 교사가 특정 계산을 명시하면 그 요구를 보존하고, 해설에 맞는 자료 해석 대안도 한 줄 제시한다.
· 빛의 간섭에서 전기장의 순간 진동과 스크린에서 관측하는 평균 밝기를 구분한다. 무늬 간격이나 경로차의 비를 이용할 때는 필요한 근사 조건을 밝힌다.
· ${reasoningChecks}
· 방향 탐색: find_kice의 physicsIdeas에서 서로 다른 사고 3~4개를 고른다. 각 [기출:ref]의 실제 발상과 새로운 제안, 예상 난도를 분리해 짧게 비교한다. 분석 카드만 봤으면 원문 확인으로 말하지 않는다. 부족하면 창작이라고 밝힌다.
· 교사 발상: 발상과 고정 조건을 먼저 확인하고 그대로 살린 변주와 성립 조건을 제안한다. 기출의 소재로 대체하지 않는다. 유사 기출이 없어도 가능하며 최초라고 단정하지 않는다.
· 선택·조합·구체화: 고른 안의 상황, 자료에서 줄 정보와 숨길 정보, 필요한 추론, ㄱ·ㄴ·ㄷ 또는 선지별 평가 내용과 빠진 조건을 상의한다. 상의 중에는 설계표와 카드를 바꾸지 않는다.
· 마찰 없는 수평면에서 두 수레가 한 번 충돌하는 수치형이고 교사 조건과 정확히 맞을 때만 set_plan의 physicsPattern을 고른다. 원문 변형, 다른 소재, 고정된 보기·수치나 별도 조건이 있는 경우 생략한다.
· 실제 출제를 요청받으면 합의한 발상·자료·금지 조건을 set_plan의 twist에 보존한다. 원문 변형 요청은 기존 변형 절차를 따른다.`;

export function physicsGuidance(row,refs){
  const goal=row.unit+' '+row.twist;
  return [
    '물리 설계: 교사가 정한 상황·자료·금지 조건을 유지한다. intent에는 자료에서 읽을 정보 → 필수 중간 판단 → 결론을 한 줄로 쓴다. 이 과정과 오답의 근거를 먼저 설계하고 문제를 쓴다.',
    '목표 난도 '+(row.difficulty||'기본')+'. 배점은 난도 판정 근거가 아니다. 추론을 생략해도 답이 나오는 단서, 지문 반복 보기, 정답만 긴 선지를 제거한다. 계산은 간단하게. 선택지는 실제 오개념에 대응시킨다.',
    ...refs.map(c=>'기출 분석(소재·숫자 복제 금지) '+c.title+' / '+c.focus+' / '+c.idea+' / '+c.flow+' / 예상 난도 근거 '+c.reason+' / 함정 '+c.trap+' / 문체 '+c.style),
    refs.length?'현재 교육과정과 맞는 사고만 참고한다. 교사 아이디어를 우선한다.':'적합한 기출 미확인. 기출을 지어내지 않는다.',
    '간결한 JSON으로 답한다. reply 한 문장, 검색과 메타정보 반복 없이 proposal.draft, solve, review에 집중한다. 추가 검색 불필요 시 evidenceRequests는 비운다.',
    physicsChecks(goal)
  ].filter(Boolean).join('\n');
}

export function physicsChecks(goal){
  return [reasoningChecks,
    '학생에게 보이는 자료만으로 가장 짧은 풀이와 반례를 확인한다. 방향·부호·기준계·단위를 명시하고 풀이에 불필요한 자료를 빼되 교사의 평가 목표는 유지한다.',
    momentum(goal)?'충돌은 외부 충격량 무시 조건과 양의 방향을 명시한다. 질량과 충돌 전후 부호 있는 속도로 운동량 합을 대조한다. 일반 충돌이면 운동 에너지가 증가하지 않고, 충돌 전 접근·후 분리 또는 결합해야 한다. 가능한 부호 조합을 모두 확인한다. 방향 추론이 목표인 합답형은 방향을 몰라도 나머지 보기만으로 선택지가 하나 남지 않게 한다.':'',
    /위치|좌표/.test(goal)&&momentum(goal)?'충돌 전후 각각 최소 두 시점의 위치를 제공한다. 충돌을 걸친 구간의 평균 속도를 쓰지 않는다. 같은 충돌 시각과 위치에서 두 궤적이 만나고 질량비가 양수인지 확인한다.':'',
    /센서|측정 오류/.test(goal)?'센서가 무엇을 측정하는지, 오류 규칙과 정상인 값이 무엇인지 명시한다. 일정한 덧셈 오차는 전후 차에서 상쇄된다. 모든 후보를 모든 실험에 대입하여 오직 하나만 가능해야 한다. 같은 고장이 매 실험에 적용된다.':''
  ].filter(Boolean).join('\n');
}

// 1차원 수동 충돌의 수치 후보만 구성한다. 최종 문항의 검수 결과와 구분한다.
// A가 왼쪽, B가 오른쪽. t=0에서 접촉하는 점입자이고 외부 충격량이 없다.
export function passiveImpact({a,b,u,v,x,y}){
  return [a,b,u,v,x,y].every(Number.isFinite)&&a>0&&b>0&&u>v&&x<=y
    &&Math.abs(a*(u-x)-b*(y-v))<1e-8&&a*x*x+b*y*y<=a*u*u+b*v*v+1e-8;
}

function candidates(){
  const all=[];
  for(let a=1;a<=4;a++)for(let b=1;b<=4;b++){
    if(a===b||a%2===0&&b%2===0)continue;
    for(let u=2;u<=6;u++)for(let v=-3;v<=0;v++)for(let x=-3;x<=2;x++){
      const y=v+a*(u-x)/b,h={a,b,u,v,x,y};
      if(Number.isInteger(y)&&x&&y>0&&y<=5&&x<y&&passiveImpact(h))all.push(h);
    }
  }
  return all;
}
export const impactPool=candidates();

export function collisionSeed(goal,rand=Math.random){
  goal=goal.replace(/[0-9]+지선다형?|[0-9]+점/g,'');
  if(!/충돌/.test(goal)||!/두\s*(물체|수레)/.test(goal)||
    /결합|붙어|한 덩어리|탄성|연속|용수철|발사|폭발|[0-9]|정지|질량이 같은|같은 질량/.test(goal))return '';
  const mode=/센서/.test(goal)?'sensor':/위치/.test(goal)?'position':/방향/.test(goal)?'direction':'';
  if(!mode)return '';
  const options=mode==='direction'?impactPool.filter(({a,b,u,v,x,y})=>x<0&&a*u+b*v!==0&&-x!==y):impactPool;
  if(!options.length)return '';
  const {a,b,u,v,x,y}=options[Math.floor(rand()*options.length)];
  const prefix='수치 후보(교사 조건 우선, 학생에게 미지량 공개 금지): 왼쪽 A, 오른쪽 B, 오른쪽 양(+), 마찰 없는 수평선, 외부 충격량 무시. ';
  if(mode==='position'){
    const positions=(before,after)=>[10-2*before,10-before,10+after,10+2*after];
    return prefix+'크기 무시. 2초에 위치 10 m에서 순간 충돌. 시간 0,1,3,4초의 위치(m)는 A '+positions(u,x)+' / B '+positions(v,y)+'. 질량비 A:B='+a+':'+b+'는 풀이에만 쓴다.';
  }
  if(mode==='sensor'){
    const trials=options.filter(h=>h.a===a&&h.b===b&&h.u!==u&&h.y-h.v!==y-v);
    if(!trials.length)return '';
    const faulty=rand()<0.5?'A':'B';
    const measured=h=>[h.u,h.v,h.x,h.y].map((n,i)=>n*((i%2===0)===(faulty==='A')?2:1));
    return prefix+'질량(kg) A,B='+a+','+b+'. 각 수레마다 속도 센서 1개. 둘 중 하나만 항상 실제 속도의 2배를 기록한다고 명시. 표에 넣을 측정 속도(m/s) 순서 A전,B전,A후,B후: '+measured({u,v,x,y})+' / '+measured(trials[Math.floor(rand()*trials.length)])+'. 고장 난 센서 '+faulty+'와 특정 실제 속도를 짝으로 묻는다. 가능한 두 가설을 모두 실험별로 검산한다.';
  }
  return prefix+'질량(kg) A,B='+a+','+b+'. 부호 있는 실제 속도(m/s) 전 '+u+','+v+' 후 '+x+','+y+'. 충돌 후에는 속력만 제시한다. 부호를 알아야 판별할 수 있는 보기를 넣는다.';
}

// 보기 문구로 추정한 경고다. 물리 오류로 단정하거나 독립 풀이 요청에 정답을 넣지 않는다.
export function directionShortcut(q,goal=''){
  if(!/방향|부호/.test(goal)||!/충돌/.test(goal))return '';
  const lines=q.blocks?.find(b=>b.kind==='bogi')?.lines;
  if(lines?.length!==3||q.choices?.length!==5||!q.choices[q.answer])return '';
  const plain=lines.filter(l=>!/방향|왼쪽|오른쪽|부호|충격량|변화량|운동량의?\s*합/.test(l.text));
  if(!plain.length||plain.length===3)return '';
  const sets=q.choices.map(c=>String(c.text||'').match(/[ㄱㄴㄷ]/g)||[]);
  if(sets.some(s=>!s.length)||lines.some(l=>!['ㄱ','ㄴ','ㄷ'].includes(l.label)))return '';
  const same=sets.filter(s=>plain.every(l=>s.includes(l.label)===sets[q.answer].includes(l.label)));
  return same.length===1?plain.map(l=>l.label).join('·')+'만 판단해도 선택지가 하나 남는다. 충돌 후 방향을 추론하지 않아도 풀리는지 확인하고 보기와 선택지를 재설계한다.':'';
}

// 과목을 명확히 지정한 경우에만 다른 과목의 성취기준 연결을 막는다.
export function physicsCourseMismatch(subject,refs){
  if(norm(subject)!=='물리학')return false;
  return [].concat(refs||[]).some(ref=>/^(?:kr-20(?:15|22):)?\[?12(?!물리[0-9]{2}-)[가-힣]/.test(norm(ref)));
}
