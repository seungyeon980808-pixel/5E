/* 11-20: 내려받기 아래 「웹 · 설치판」 사양표 + 낱말로 찾는 FAQ. 내용은 1.7.0~1.7.3 릴리스 노트에 적힌 것만. */
(function(){
  'use strict';
  const dl=document.getElementById('download');if(!dl)return;
  // ① 사양표
  const ROWS=[
    ['시작','www.5e.ai.kr 열기','내려받아 설치 · Mac .dmg · Windows .exe'],
    ['돌아가는 곳','브라우저(크롬 · 사파리) · 넓은 화면(PC)','Mac(Apple 칩 · 인텔) · Windows 64비트'],
    ['세 프로그램','image · exam · hwp','image · exam · hwp'],
    ['한글 파일','한글 프로그램 없이 HWP · HWPX 열고 저장','같음'],
    ['저장','「저장(.5e)」 → 내려받기','처음 저장할 때 이름 · 자리 고름(처음 자리 「문서」)'],
    ['자동 저장 · 백업','브라우저 안 보관함','+ ~/Documents/5E/출제 에 자동 저장 · 10분마다 백업'],
    ['.5e 두 번 눌러 열기','—','됨 · 이미 떠 있으면 그 창에서'],
    ['AI 작업 끝 알림','위쪽 줄 알림','+ 5E가 뒤에 있으면 맥 알림'],
    ['새 버전','열 때마다 최신','시작 창 [업데이트] → 다시 시작하면 바뀜(1.7.2부터)'],
    ['처음 열 때','—','한 번 허락 필요(Apple 공증 · Windows 코드 서명을 아직 받지 않음)']];
  const cmp=document.createElement('div');cmp.className='spec';
  cmp.innerHTML=`<h3 class="spec-h">웹과 설치판</h3><table><thead><tr><th></th><th>웹</th><th>설치판</th></tr></thead><tbody>${ROWS.map(r=>`<tr><th scope="row">${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table>
    <p class="spec-n">웹과 설치판의 출제 자료는 따로 저장됩니다. 옮길 때는 .5e 파일로.</p>`;
  dl.appendChild(cmp);
  // ② FAQ
  // [분류, 질문, 답] — 1.7.0~1.7.3 릴리스 노트에 적힌 것만
  const Q=[
    ['시작','웹과 설치판 중 무엇을 쓰면 되나요?','세 프로그램은 같습니다. 설치판은 「문서」 폴더 자동 저장 · 백업, .5e 두 번 눌러 열기, 맥 알림이 더 있습니다.'],
    ['시작','어떤 컴퓨터에서 되나요?','웹은 크롬 · 사파리 같은 브라우저, 설치판은 Mac(Apple 칩 · 인텔)과 64비트 Windows입니다. 넓은 화면(PC) 기준입니다.'],
    ['시작','휴대폰이나 태블릿에서도 되나요?','지금은 넓은 화면(PC) 기준입니다. 좁은 화면과 모바일은 다음 버전에서 다룹니다.'],
    ['설치','내 Mac이 Apple 칩인지 인텔인지 모르겠어요','왼쪽 위 사과 메뉴 › 「이 Mac에 관하여」에 「칩」이 보이면 Apple 칩, 「프로세서」가 보이면 인텔입니다.'],
    ['설치','Mac에서 「손상되었기 때문에 열 수 없습니다」가 떠요','1.7.1부터 설치 파일 전체를 임시 서명으로 묶어 이 창이 뜨지 않습니다. 처음 열 때 막히면 응용 프로그램 폴더에서 5E를 Control-클릭 → 열기.'],
    ['설치','Windows에서 「PC 보호」 창이 떠요','설치 파일에 아직 코드 서명이 없어서입니다. 추가 정보 → 실행을 누르세요.'],
    ['설치','받은 설치 파일이 맞는지 확인하려면?','릴리스에 함께 올린 SHA256SUMS.txt로 확인할 수 있습니다.'],
    ['설치','새 버전은 어떻게 받나요?','웹은 열 때마다 최신입니다. 설치판은 1.7.2부터 시작 창 왼쪽 아래에 「1.7.2 → 새 버전 [업데이트]」가 뜹니다. 1.7.1 이하에서는 1.7.2를 한 번 직접 설치하세요.'],
    ['설치','자동 업데이트가 되나요?','1.7.2부터 앱 안에서 됩니다. [업데이트]를 누르면 뒤에서 받고, 「다시 시작해 업데이트」를 누르거나 5E를 끌 때 바뀝니다. 저절로 받지는 않고, 인터넷이 없으면 지금 모습 그대로입니다.'],
    ['파일','내 시험지는 어디에 저장되나요?','웹은 브라우저 안 보관함에 두고 「저장(.5e)」으로 파일을 내려받습니다. 설치판은 처음 저장할 때 자리를 고르고(처음 자리 「문서」), ~/Documents/5E/출제 에도 자동 저장합니다.'],
    ['파일','.5e 파일은 무엇인가요?','그림 · 한글 시험지 · 문항 · 시험지를 모두 담는 5E 파일 하나입니다. 어느 프로그램에서 열든 맞는 프로그램으로 넘겨 엽니다.'],
    ['파일','웹에서 만든 것을 설치판으로 옮기려면?','웹과 설치판의 출제 자료는 따로 저장됩니다. .5e로 저장해서 다른 쪽에서 여세요.'],
    ['파일','예전 버전에서 만든 파일이 열리나요?','1.6.3 · 1.7.0에서 만든 파일은 그대로 열립니다. 1.7.0의 .exampool도 열립니다.'],
    ['파일','자동 백업은 얼마나 남나요?','설치판은 10분마다 백업하고, 최근 24개와 최근 30일 동안 날마다 마지막 하나를 남깁니다. 나머지는 바로 지우지 않고 휴지통으로 옮깁니다.'],
    ['파일','.5e 파일을 두 번 눌러 열 수 있나요?','설치판에서 됩니다. 이미 5E가 떠 있으면 그 창에서 엽니다.'],
    ['파일','엑셀로 주고받을 수 있나요?','문항 목록은 「엑셀로 내보내기」로 내보내고, 「불러오기」로 엑셀도 엽니다.'],
    ['한글','한글(한컴오피스)이 없어도 되나요?','됩니다. 5E_hwp가 한글 프로그램 없이 HWP · HWPX를 열고, 고치고, 저장합니다.'],
    ['한글','시험지를 한글 파일로 받을 수 있나요?','시험지를 HWPX로 저장하거나 5E_hwp로 보내 인쇄 전 조판을 마칩니다.'],
    ['한글','한글 단축키를 그대로 쓸 수 있나요?','5E_hwp는 한컴 한글 Windows 키 조합과 같은 단축키를 씁니다.'],
    ['한글','5E_hwp는 무엇을 하나요?','「인쇄 전 조판(모양만)」을 맡습니다. 시험지 머리 · 문항 간격 · 단 채우기 · 용지 · 쪽 번호 · 〈보기〉 · ㄱㄴㄷ 선지 · 인쇄 · PDF. 문항 내용은 5E_exam이 맡습니다.'],
    ['한글','5E_hwp 모드는 무엇이 있나요?','세 가지입니다 — ⌥⌘4 기본 · ⌥⌘5 집중 · ⌥⌘6 없음.'],
    ['시험지','학교 시험지 양식을 쓸 수 있나요?','원안지 한글 파일을 등록하면 머리 표 · 꼬리말 · 단 · 쪽 번호를 그대로 두고 그 위에 문항을 조판합니다.'],
    ['시험지','A4로 인쇄해도 되나요?','시험지는 수능 형태(B4 2단)가 기준입니다. A4로 뽑으면 쪽 전체가 약 82%로 줄어 그대로 들어갑니다.'],
    ['시험지','기본 수능 틀은 어떤 모양인가요?','B4 원본 지면, 단 폭 112mm, 본문 11.5pt, 장평 95%, 자간 −3%, 줄 간격 145%입니다.'],
    ['시험지','어떤 문항 유형을 만들 수 있나요?','합답형 · 정답형 · 짝 고르기 · 대화·발표 · 서술형. 고르면 평가원 문항 틀로 시작합니다.'],
    ['시험지','〈보기〉 정답은 어떻게 정하나요?','ㄱ · ㄴ · ㄷ에 ○ · ×를 정하면 정답 선지가 정해지고, 기출에서 자주 쓰인 조합으로 선지를 채웁니다.'],
    ['시험지','수식은 어떻게 쓰나요?','글 속에서 ⌘E로 씁니다. 문자만 기울이고 기호 · 숫자는 바로 세웁니다.'],
    ['시험지','표는 어떻게 만드나요?','한글처럼 F5 칸 고르기 · M 합치기 · S 나누기로 만듭니다.'],
    ['시험지','인쇄 전에 빠뜨린 곳을 찾아 주나요?','넓은 그림 · 번호 빠짐 · 나뉜 문항 · 글꼴 섞임 · 수식 크기 · 숫자·단위 띄어쓰기 · 부정 표현 밑줄을 찾아 한 번에 고칩니다.'],
    ['시험지','문항 순서와 여백을 바꾸려면?','실제 한글 쪽에서 문항을 끌어 순서를 바꾸고, 여백은 「새로 조판」(⌘Enter)으로 한 번에 반영합니다.'],
    ['기출','기출 변형은 얼마나 정확한가요?','평가원 원본 PDF를 AI 없이 편집할 수 있는 한글 문항으로 바꿉니다. 1,440문항 시험에서 95.7%가 제자리에 복원됐습니다.'],
    ['기출','어떤 기출이 들어 있나요?','라이브러리에 평가원 · 학평이 있습니다. 학평 과학탐구도 들어 있습니다. 교과서는 1.7.3부터 기본으로 넣지 않고(저작권), 가진 교과서 PDF를 연결하면 같이 찾을 수 있습니다.'],
    ['기출','기출을 낱말로 찾을 수 있나요?','라이브러리에서 낱말로 찾으면 그 낱말이 든 기출만 원본 위에 형광으로 보여 줍니다.'],
    ['기출','기출 변형은 오래 걸리나요?','미리 변환해 둔 문항은 1초 안에 열리고, 원본은 근거로 자동 연결됩니다.'],
    ['그림','사진이나 교과서 그림을 시험용 그림으로 바꿀 수 있나요?','잘라 넣고 「변환하기」를 누르면 흑백 선화로 다시 그리고, 글자는 고칠 수 있는 라벨로 얹습니다. 실물 사진은 물체만 선화로, 명암은 회색 몇 단계로 그립니다(1.7.3).'],
    ['그림','기출 그림의 글자를 고칠 수 있나요?','라벨 복원(베타)이 글자를 지우고 원본 크기 · 위치 그대로 고칠 수 있는 라벨로 다시 얹습니다.'],
    ['그림','그래프 사진을 고칠 수 있게 되나요?','「그래프 복원」이 축 · 눈금 · 곡선을 읽어 편집할 수 있는 그래프로 다시 그립니다. 곡선은 식으로 고칠 수 있습니다.'],
    ['그림','그림의 일부만 고칠 수 있나요?','부분 수정이 원본 · 지금 그림 · 지정한 영역을 함께 읽고 그 부분만 고칩니다.'],
    ['그림','그림만 따로 받을 수 있나요?','PNG로 저장하거나 이미지 복사로 가져갈 수 있습니다.'],
    ['AI','AI를 쓰려면 무엇이 필요한가요?','로그인한 ChatGPT 계정의 기능과 이용 한도 안에서 실행됩니다.'],
    ['AI','AI 없이도 쓸 수 있나요?','기출 변형 · 조판 · 점검은 AI를 쓰지 않습니다.'],
    ['AI','AI가 마음대로 바꾸지는 않나요?','변경은 「적용」을 눌러야 들어갑니다.'],
    ['AI','AI가 실패하면 어떻게 되나요?','실패로 끝나지 않도록 자동 재시도와 대체 모델을 둡니다. 작업이 끝나면 위쪽 줄에 알림이 뜹니다.'],
    ['clipboard','세 프로그램 사이에 그림을 옮기려면?','5E 클립보드에 담으면 세 프로그램 어디서든 꺼낼 수 있습니다. 맥 · 윈도우 클립보드의 캡처 그림도 들어옵니다.'],
    ['clipboard','세 프로그램을 빨리 오가려면?','맨 위 이름 줄로 오가고, ⌥⌘1 · ⌥⌘2 · ⌥⌘3으로 바로 넘어갑니다.'],
    ['기타','문제를 찾으면 어디에 알리나요?','문제 신고 게시판(www.5e.ai.kr/bug/)에 로그인 없이 남기고, 처리 상태와 답변을 볼 수 있습니다.'],
    ['기타','소스를 볼 수 있나요?','GitHub 저장소에서 볼 수 있습니다.']];
  const KEYS=['설치','Mac','Windows','저장','.5e','한글','인쇄','양식','기출','그래프','AI','수식','신고'];
  const TOP=['웹과 설치판 중 무엇을 쓰면 되나요?','한글(한컴오피스)이 없어도 되나요?','내 시험지는 어디에 저장되나요?','학교 시험지 양식을 쓸 수 있나요?','기출 변형은 얼마나 정확한가요?','AI를 쓰려면 무엇이 필요한가요?','Mac에서 「손상되었기 때문에 열 수 없습니다」가 떠요','어떤 컴퓨터에서 되나요?'].map(q=>Q.findIndex(x=>x[1]===q));
  const sec=document.createElement('section');sec.className='wrap faq';sec.id='faq';
  sec.innerHTML=`<div class="group"><b class="faq-t">FAQ</b><span>궁금한 건 여기서.</span></div>
    <div class="faq-s"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.4 10.4l3.6 3.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><input type="search" placeholder="낱말로 찾기" aria-label="자주 묻는 것 찾기"><span class="faq-c"></span></div>
    <div class="faq-k">${KEYS.map(k=>`<button type="button">${k}</button>`).join('')}</div>
    <div class="faq-l">${Q.map((x,i)=>`<details class="faq-i" data-i="${i}"><summary><small>${x[0]}</small>${x[1]}</summary><p>${x[2]}</p></details>`).join('')}</div>
    <button type="button" class="faq-more">질문 모두 보기 · ${Q.length}개</button>
    <p class="faq-none" hidden>맞는 질문이 없어요. <a href="https://www.5e.ai.kr/bug/" target="_blank" rel="noopener">문제 신고 게시판</a>에 물어 주세요.</p>`;
  dl.parentNode.insertBefore(sec,dl.nextSibling);
  const inp=sec.querySelector('input'),cnt=sec.querySelector('.faq-c'),none=sec.querySelector('.faq-none'),items=[...sec.querySelectorAll('.faq-i')];
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  let all=false;const more=sec.querySelector('.faq-more');
  function run(){const w=inp.value.trim().split(/\s+/).filter(Boolean);let n=0;
    const re=w.length?new RegExp('('+w.map(esc).join('|')+')','gi'):null,mk=s=>re?s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(re,'<mark>$1</mark>'):s;
    items.forEach((el,i)=>{const [c,q,a]=Q[i],hay=(c+' '+q+' '+a).toLowerCase(),hit=w.every(x=>hay.includes(x.toLowerCase()));
      const show=w.length?hit:(all||TOP.includes(i));el.hidden=!show;if(w.length&&hit)n++;
      el.querySelector('summary').innerHTML=`<small>${c}</small>`+mk(q);el.querySelector('p').innerHTML=mk(a);el.open=!!(w.length&&hit&&n<=2)});
    cnt.textContent=w.length?`${n}개`:'';none.hidden=!(w.length&&!n);more.hidden=!!w.length;more.textContent=all?'접기':`질문 모두 보기 · ${Q.length}개`;
    sec.querySelectorAll('.faq-k button').forEach(b=>b.classList.toggle('on',w.length===1&&w[0]===b.textContent))}
  more.addEventListener('click',()=>{all=!all;run();if(!all)sec.scrollIntoView({behavior:'smooth'})});
  sec.querySelectorAll('.faq-k button').forEach(b=>b.addEventListener('click',()=>{inp.value=b.classList.contains('on')?'':b.textContent;run();inp.focus()}));
  run();
  inp.addEventListener('input',run);
})();
