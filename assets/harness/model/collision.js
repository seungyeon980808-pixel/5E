// 설계표에서 명시한 경우만 사용한다. 글과 수치가 따로 작성되지 않도록 한 상태에서 모두 도출한다.
import {impactPool as pool} from './physics.js';

const choose=(rows,rand)=>rows[Math.floor(rows.length*rand())];
const labels=['①','②','③','④','⑤'];
const combos=['ㄱ','ㄷ','ㄱ, ㄴ','ㄴ, ㄷ','ㄱ, ㄴ, ㄷ'];
const stem='마찰이 없는 수평 직선 궤도에서 수레 A와 B가 한 번 충돌한다. 오른쪽을 양(+)의 방향으로 한다.';
const row=items=>items.join(' | ').replace(/-(?=\d)/g,'−');

function finish(draft,answer,explanation){
  return {...draft,answer,explanation:explanation+' 따라서 정답은 '+labels[answer-1]+'이다.'};
}
function byPosition({a,b,u,v,x,y},target){
  const positions=(name,i,f)=>row([name+'의 위치(m)',12-2*i,12-i,12+f,12+2*f]);
  // 작은 정수비를 우선하고 정답 자리를 유지하면서 오름차순으로 배열한다.
  const ratios=[[b,a],[1,1],[1,2],[2,1],[1,3],[3,1],[2,3],[3,2],[1,4],[4,1],
    ...[5,6,7,8].flatMap(n=>[[1,n],[n,1]])]
    .filter(([m,n],i,all)=>all.findIndex(([p,q])=>m*q===n*p)===i);
  const options=[...ratios.filter(([m,n])=>m*b<n*a).slice(0,target-1),[a,b],
    ...ratios.filter(([m,n])=>m*b>n*a).slice(0,5-target)].sort(([m,n],[p,q])=>m*q-n*p);
  const ratio=(y-v)+' : '+(u-x),simple=a+' : '+b;
  return finish({
    type:'객관식',intent:'충돌 전후의 위치 변화에서 각각의 속도 변화를 구하고 두 수레의 질량비를 추론한다.',
    passage:[stem+' 표는 시간에 따른 두 수레의 위치이다. 충돌은 1초와 3초 사이에 일어났으며, 충돌 시간과 수레의 크기는 무시한다.',
      row(['시간(s)',0,1,3,4]),positions('A',u,x),positions('B',v,y)].join('\n'),
    ask:'A와 B의 질량을 각각 $m_A$, $m_B$라 할 때, $m_A:m_B$는?',choices:options.map(([m,n])=>m+' : '+n)
  },target,
  '충돌 전 A, B의 속도는 각각 '+u+', '+v+' m/s이고, 충돌 후에는 각각 '+x+', '+y+' m/s이다. 충돌을 포함한 구간의 평균 속도는 쓰지 않는다. A가 잃은 운동량과 B가 얻은 운동량이 같으므로 질량의 비는 속도 변화량의 크기의 역비인 '+ratio+(ratio===simple?'':' = '+simple)+'이다.');
}

function byDirection({a,b,u,v,x,y},target){
  const p=a*u+b*v;
  const truth=['ㄱ','ㄴ','ㄷ'].map(k=>combos[target-1].includes(k));
  const impulse=a*(u-x);
  const statements=[
    '충돌 후 A는 '+(truth[0]?'왼쪽':'오른쪽')+'으로 운동한다.',
    '충돌 과정에서 B가 받은 충격량의 크기는 '+(truth[1]?impulse:b*(y+v))+' N·s이다.',
    '충돌 후 두 수레의 운동량의 합은 '+(truth[2]?(p>0?'오른쪽':'왼쪽'):(p>0?'왼쪽':'오른쪽'))+'을 향한다.'
  ];
  return finish({
    type:'합답형',intent:'전체 운동량과 각 속력으로 충돌 후 운동 방향을 알아내고, 속력 차이와 속도 변화량을 구별한다.',
    passage:stem+' 질량이 각각 '+a+' kg, '+b+' kg인 A, B는 충돌 전 각각 오른쪽으로 '+u+' m/s, 왼쪽으로 '+(-v)+' m/s의 속력으로 운동한다. 충돌 후 A와 B의 속력은 각각 '+(-x)+' m/s, '+y+' m/s이다.',
    ask:'이에 대한 설명으로 옳은 것만을 <보기>에서 있는 대로 고른 것은?',bogi:statements,choices:combos
  },target,'충돌 전 전체 운동량은 '+(a*u)+' − '+(-b*v)+' = '+p+' kg·m/s이다. 충돌 후 운동량의 크기가 각각 '+(-a*x)+', '+(b*y)+' kg·m/s이므로 합이 '+p+' kg·m/s가 되려면 A는 왼쪽, B는 오른쪽으로 운동해야 한다. B가 받은 충격량의 크기는 '+b+' × ('+y+' + '+(-v)+') = '+impulse+' N·s이다. 전체 운동량의 방향은 '+(p>0?'오른쪽':'왼쪽')+'이다.');
}

function bySensor(first,second,fault,target){
  const {a,b}=first;
  const sensor=fault?'B':'A',other=fault?'A':'B';
  const readings=h=>[h.u,h.v,h.x,h.y].map((v,k)=>k%2===fault?2*v:v);
  const [u,v,x,y]=readings(first);
  const [, ,lastA,lastB]=readings(second);
  const left=a*(u-x),right=b*(y-v);
  const pA=a*lastA/2+b*lastB,pB=a*lastA+b*lastB/2;
  const raw=a*lastA+b*lastB;
  const actual=fault?pB:pA;
  const choices=[other+' · '+pA,other+' · '+pB,sensor+' · '+(fault?pA:pB),sensor+' · '+raw];
  choices.splice(target-1,0,sensor+' · '+actual);
  return finish({
    type:'객관식',intent:'첫 실험의 운동량 변화로 고장 난 센서를 식별하고 다른 실험의 기록을 보정해 전체 운동량을 역추론한다.',
    passage:['마찰이 없는 수평 직선 궤도에서 질량이 각각 '+a+' kg, '+b+' kg인 수레 A, B를 두 차례 충돌시켰다. 오른쪽을 양(+)의 방향으로 한다. 수레마다 속도 센서를 하나씩 달았다. 한 센서는 항상 실제 속도의 2배를, 다른 하나는 실제 속도를 기록한다. 표는 센서의 기록이며, –는 기록이 없는 경우이다.',
      row(['실험','A 충돌 전(m/s)','B 충돌 전(m/s)','A 충돌 후(m/s)','B 충돌 후(m/s)']),
      row([1,u,v,x,y]),row([2,'–','–',lastA,lastB])].join('\n'),
    ask:'고장 난 센서가 달린 수레와 실험 2에서 충돌 직전 두 수레의 운동량의 합(kg·m/s)을 옳게 짝 지은 것은?',choices
  },target,'실험 1의 기록으로 구한 A, B의 운동량 변화량의 크기는 각각 '+left+', '+right+' kg·m/s이다. 실제 크기는 같아야 하므로 '+sensor+'의 기록을 절반으로 줄여야 한다. '+other+'의 값을 절반으로 줄이면 4배 차이가 난다. 실험 2에서 충돌 직후 실제 속도는 각각 '+second.x+', '+second.y+' m/s이다. 운동량이 보존되므로 충돌 직전에도 전체 운동량은 '+a+' × ('+second.x+') + '+b+' × '+second.y+' = '+actual+' kg·m/s이다.');
}

// 명시적 유형과 설계 형태가 일치하지 않거나 수치가 고정된 경우 일반 작성으로 돌려보낸다.
export function collisionDraft(plan,rand=Math.random){
  const {physicsPattern:kind,twist='',form,figure,answerTarget=1}=plan;
  if(!kind||figure!=='none'||!Number.isInteger(answerTarget)||!labels[answerTarget-1]||
      !/충돌/.test(twist)||!/두\s*(물체|수레)/.test(twist)||
      /[0-9]|정지|정해진|탄성|붙어|결합|세 물체|같은 질량|질량이 같|용수철|발사|폭발|연속/.test(twist.replace(/[0-9]+지선다형?|[0-9]+점/g,'')))return null;
  if(kind==='position'&&form==='single'&&/위치/.test(twist)&&/질량비/.test(twist))return byPosition(choose(pool,rand),answerTarget);
  if(kind==='direction'&&form==='combo'&&/방향/.test(twist)&&/속력/.test(twist)){
    const valid=pool.filter(({a,b,u,v,x,y})=>x<0&&v<0&&y+v>0&&a*u+b*v!==0&&-x!==y);
    return byDirection(choose(valid,rand),answerTarget);
  }
  if(kind==='sensor'&&form==='single'&&/고장/.test(twist)&&/센서/.test(twist)){
    const first=choose(pool,rand);
    // 선지에 두 가설을 모두 남길 수 있도록 보정한 전체 운동량이 서로 다른 조합만 고른다.
    const pairs=pool.filter(h=>h.a===first.a&&h.b===first.b&&h.u!==first.u&&h.y-h.v!==first.y-first.v
      &&h.a*h.x!==2*h.b*h.y&&2*h.a*h.x!==h.b*h.y);
    const opposite=pairs.filter(h=>h.x<0);
    const rest=opposite.length?opposite:pairs;
    if(rest.length)return bySensor(first,choose(rest,rand),rand()<0.5?0:1,answerTarget);
  }
  return null;
}
