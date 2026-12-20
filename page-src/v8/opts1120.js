/* 11-20 시안: 경계 A·B·C(?edge=a|b|c), 역사 1·2·3(?hist=1|2|3). 날짜·이름은 GitHub 저장소·릴리스 기록 그대로. */
(function(){
  'use strict';
  const q=new URLSearchParams(location.search),R=document.documentElement;
  const edge=q.get('edge'),hist=q.get('hist')||'1'; // 11-20: 역사는 세 갈래 선(1안)이 기본
  R.dataset.edge=edge||'a'; // 11-20: 장면 뒤 조명 없앤 A를 기본으로(?edge=0이면 예전 그대로)
  if(!hist)return;
  const old=document.getElementById('history');if(!old)return;
  const sec=document.createElement('section');sec.className='wrap hx hx'+hist;sec.id='hx';
  const head='<div class="group"><b>history</b><span>세 도구가 모인 5E에 출제 스킬이 합류했습니다.</span></div>';
  // 기록: [갈래, 날짜, 이름, 설명]
  const LANES={image:'5E_image',exam:'5E_exam',hwp:'5E_hwp'};
  if(hist==='1'){
    // 날짜(1년 중 날)→x. 일이 몰린 7월은 넓게, 조용한 9·10월은 좁게(달 눈금이 그대로 보이게).
    const A=[[152,70],[182,180],[213,470],[244,640],[274,760],[305,900],[324,990],[335,1052],[342,1086]];
    const X=d=>{for(let i=1;i<A.length;i++)if(d<=A[i][0]){const[a,b]=[A[i-1],A[i]];return Math.round(b[1]-(b[0]-d)/(b[0]-a[0])*(b[1]-a[1]))}return 1000};
    const Y={image:84,exam:222,hwp:360};
    // [갈래, 날, 날짜, 이름, 설명, 큰 점이면 'u'(위)/'d'(아래), 작은 점이면 짧은 이름표, 출처]
    const N=[
      ['image',167,'06.16','5E 시작','시험 문제용 그림 편집기','u','','5E 저장소'],
      ['image',194,'07.13','1.0','기출 그림을 끝까지','d','','5E v1.0.0'],
      ['image',196,'07.15','1.0.1','곡선이 점을 지나갑니다','','1.0.1','5E 릴리스'],
      ['image',199,'07.18','1.1','원본을 띄워 놓고 작업하기','','1.1','5E 릴리스'],
      ['image',204,'07.23','1.2','그래프 위에 원하는 걸 얹기','','1.2','5E 릴리스'],
      ['image',207,'07.26','1.3','입체로 그리고, 줄 세워 정리하기','','1.3','5E 릴리스'],
      ['image',212,'07.31','1.4','MCP 연결 · 이미지 라이브러리','u','','5E 릴리스'],
      ['image',221,'08.09','1.5','그림을 가져오고, 고치고, 다시 쓰기','d','','5E 릴리스'],
      ['image',225,'08.13','1.5.8','교과서 PDF 검색·자르기 · AI 그래프','','1.5.8','5E 릴리스'],
      ['image',272,'09.29','1.6','어떤 그림이든 시험용 그림으로','u','','5E 릴리스'],
      ['image',280,'10.07','1.6.3','웹 정비 · 라이브러리 즉시 표시','','1.6.3','5E 릴리스'],
      ['exam',203,'07.22','ExamPool','근거 있는 출제 — 명제 은행','u','','ExamPool v0.1.0'],
      ['exam',220,'08.07~09','문서 색인 · 조판','PDF 외 14종 문서 색인, 시험지 조판 내장','','색인','ExamPool 커밋'],
      ['exam',227,'08.15','PDF → 한글','PDF 시험지를 한글 시험지로 다시 짜기','','PDF→한글','ExamPool 커밋'],
      ['exam',236,'08.24','HWP 변환기','PDF 시험지를 고칠 수 있는 한글로','d','','ExamPool HWP 변환기 v0.1.0'],
      ['exam',268,'09.25','기출 탐색기','수능·모평·학평 기출 검색','u','','exam-search 저장소'],
      ['exam',293,'10.19~22','기출 복원 엔진 · 학교 양식','5E 안에서 기출을 한글 문항으로, 원안지 한글 파일로 조판 기준','','복원·양식','5E 커밋'],
      ['hwp',186,'07.05','HwpPalette','한글 반복 작업을 블럭 하나로','u','','HwpPalette 저장소'],
      ['hwp',207,'07.26','0.1','첫 공개','','0.1','HwpPalette 0.1.0'],
      ['hwp',212,'07.31','0.3','한글 창 도킹 · 문항 엑셀','d','','HwpPalette v0.3.0'],
      ['hwp',225,'08.13','rhwp','브라우저에서 한글 파일을 읽고 쓰는 엔진','u','','rhwp 저장소'],
      ['hwp',281,'10.08','5E 안으로','5E 안에 한글 작업 공간(rhwp)','','5E 안으로','5E 커밋'],
      ['hwp',289,'10.16','5E_hwp','이름이 5E_hwp로','','5E_hwp','5E 커밋','b']];
    const MX=X(319),M0=X(300);
    const lane=k=>{const s=Math.min(...N.filter(n=>n[0]===k).map(n=>n[1]));const y=Y[k],x0=X(s);
      return y===Y.exam?`M${x0} ${y} H${MX}`:`M${x0} ${y} H${M0} C${M0+45} ${y} ${MX-45} ${Y.exam} ${MX} ${Y.exam}`};
    const esc=s=>s.replace(/"/g,'&quot;');
    let svg=`<svg class="hx-map" viewBox="0 0 1410 445" role="group" aria-label="5E_image, 5E_exam, 5E_hwp 세 갈래가 2026년 11월 1.7에서 합쳐지고 12월 20일 exam-maker가 1.8.0 프리뷰에 합류한 뒤 1.9.0과 2.0.0으로 이어지는 계획">`;
    [['6월',152],['7월',182],['8월',213],['9월',244],['10월',274],['11월',305],['12월',335]].forEach(([t,d])=>svg+=`<line class="hx-tick" x1="${X(d)}" y1="22" x2="${X(d)}" y2="415"/><text class="hx-mo" x="${X(d)+4}" y="436">${t}</text>`);
    svg+=`<text class="hx-mo" x="1180" y="436">12.20</text><text class="hx-mo" x="1312" y="436">향후 계획</text>`;
    Object.keys(Y).forEach(k=>{svg+=`<path class="hx-line hx-${k}" d="${lane(k)}" pathLength="1"/><text class="hx-lane" x="4" y="${Y[k]+4}">${k}</text>`});
    svg+=`<path class="hx-line hx-one" d="M${MX} ${Y.exam} H1197" pathLength="1"/><path class="maker" d="M995 360 H1080 C1164 360 1125 222 1197 222"/>`;
    N.forEach(([k,d,dt,t,s,pos,tag,src,side],i)=>{const x=X(d),y=Y[k],det=esc(`${dt} · ${t} — ${s} (${src})`);
      if(pos){const ty=pos==='u'?y-30:y+30;
        svg+=`<g class="hx-node" style="--i:${i}" data-d="${det}" tabindex="0"><circle cx="${x}" cy="${y}" r="5.5"/><text x="${x}" y="${ty-(pos==='u'?12:0)}" class="hx-t"><tspan class="hx-dt">${dt}</tspan> ${t}</text><text x="${x}" y="${ty+(pos==='u'?2:14)}" class="hx-s">${s}</text></g>`}
      else svg+=`<g class="hx-node hx-min" style="--i:${i}" data-d="${det}" tabindex="0"><circle cx="${x}" cy="${y}" r="3.6"/><text x="${x}" y="${side==='b'?y+19:y-11}" class="hx-tag">${tag}</text></g>`});
    svg+=`<g class="hx-node hx-big" style="--i:26" data-d="11.15 · 1.7 — 출제를 한 곳에서: 5E_image · 5E_exam · 5E_hwp + 클립보드 (5E 릴리스)" tabindex="0"><circle cx="${MX}" cy="${Y.exam}" r="10"/><line class="hx-lead" x1="${MX}" y1="${Y.exam-12}" x2="965" y2="${Y.image-4}"/><text x="965" y="${Y.image-30}" class="hx-t"><tspan class="hx-dt">11.15</tspan> 1.7 — 셋이 한 창으로</text><text x="965" y="${Y.image-14}" class="hx-s">5E_image · 5E_exam · 5E_hwp + 클립보드</text></g>`;
    svg+=`<g class="hx-node hx-min" style="--i:27" data-d="11.19 · 1.7.1 — 덜어내고 고친 판 (5E 릴리스)" tabindex="0"><circle cx="${X(323)}" cy="${Y.exam}" r="3.6"/><text x="${X(323)}" y="${Y.exam+22}" class="hx-tag">1.7.1</text></g>`;
    svg+=`<g class="hx-node hx-min" style="--i:28" data-d="11.28 · 1.7.2 — 말로 그리기 · 앱 안 업데이트 (5E 릴리스)" tabindex="0"><circle cx="${X(332)}" cy="${Y.exam}" r="3.6"/><text x="${X(332)}" y="${Y.exam-11}" class="hx-tag">1.7.2</text></g>`;
    svg+=`<g class="hx-node hx-min" style="--i:29" data-d="12 · 1.7.3 — 손에 붙는 5E: AI 작업대 한 틀로 · 자르기 · 단축키 정리 (5E 릴리스)" tabindex="0"><circle cx="${X(341)}" cy="${Y.exam}" r="4.5"/><text x="${X(341)}" y="${Y.exam+22}" class="hx-tag">1.7.3</text></g>`;

    svg+=`<path class="hx-future" d="M1212 222 H1370"/>
      <g class="hx-node hx-fut" tabindex="0" data-d="1.9.0 계획 · 출제스킬 정교화">
        <circle cx="1280" cy="222" r="6"/><text class="hx-t" x="1280" y="257">1.9.0</text>
        <text class="hx-s" x="1280" y="274">출제스킬 정교화</text></g>
      <g class="hx-node hx-fut" tabindex="0" data-d="2.0.0 계획 · 교육과정과 교과서, 기출 근거를 대조하는 출제 검토">
        <circle cx="1370" cy="222" r="6"/><text class="hx-t" x="1360" y="177">2.0.0</text>
        <text class="hx-s" x="1360" y="194">근거 기반 검토</text></g>`;
    svg+=`<g class="hx-node" tabindex="0" data-d="11.21 · exam-maker 0.1.0 — 교사와 함께 학교 정기고사를 만드는 독립 출제 스킬">
      <circle cx="995" cy="360" r="6"/><text class="hx-t" x="995" y="331" style="font-size:16px">exam-maker</text>
      <text class="hx-s" x="995" y="347">11.21 · 학교 시험 출제 스킬</text></g>
      <g class="hx-node hx-big" tabindex="0" data-d="12.20 · 5E 1.8.0 프리뷰 — exam-maker의 출제 절차와 검토 기준을 5E에 통합">
      <circle cx="1197" cy="222" r="14" style="fill:none;stroke-width:1"/><circle cx="1197" cy="222" r="8"/>
      <path d="M1197 201 V156" class="hx-lead" fill="none"/>
      <text class="hx-t" x="1160" y="105" style="font-size:17px">1.8.0 프리뷰</text>
      <text class="hx-s" x="1160" y="125" style="font-size:13px">대화로 시험지 만들기</text>
      <text class="hx-dt" x="1160" y="143" text-anchor="middle">2026.12.20</text></g>`;
    svg+='</svg>';
    sec.innerHTML=head+`<div class="hx-wrap">${svg}</div>`;
    const pop=document.createElement('div');
    pop.className='hx-pop';pop.hidden=true;
    pop.innerHTML='<img alt=""><span></span><small></small>';
    sec.append(pop);
    let active=null;
    const close=()=>{active?.classList.remove('cur');active=null;pop.hidden=true};
    const shots={image:'mont/s1v3-chrome-on',exam:'mont/s4v3-09',hwp:'mont/s7v4-a02',preview:'preview/start'};
    sec.querySelectorAll('.hx-node').forEach((g,i)=>{
      const text=g.dataset.d.replace(/ \([^()]+\)$/,'');
      const lane=N[i]?.[0]||(/11\.21|12\.20|1\.9\.0/.test(text)?'preview':/1\.7\.2/.test(text)?'image':'exam');
      const open=()=>{
        close();active=g;g.classList.add('cur');
        pop.querySelector('img').src='img/'+shots[lane]+'.jpg';
        pop.querySelector('span').textContent=text;
        pop.querySelector('small').textContent=g.classList.contains('hx-fut')?'향후 계획 · 현재 기능 예시':'대표 화면 · '+({image:'그림 편집',exam:'문항 카드',hwp:'한글 조판',preview:'1.8.0 프리뷰'})[lane];
        pop.hidden=false;
        const r=g.querySelector('circle').getBoundingClientRect(),h=pop.offsetHeight;
        pop.style.left=Math.max(10,Math.min(innerWidth-pop.offsetWidth-10,r.left+r.width/2-pop.offsetWidth/2))+'px';
        pop.style.top=Math.max(8,r.top>h+18?r.top-h-12:Math.min(innerHeight-h-8,r.bottom+12))+'px';
      };
      g.setAttribute('role','button');g.setAttribute('aria-label',text);
      g.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')open()});
      g.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&active===g)close()});
      g.addEventListener('focus',open);g.addEventListener('blur',()=>{if(active===g)close()});
      g.addEventListener('click',open);
      g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});
    });
    document.addEventListener('pointerdown',e=>{if(!e.target.closest('.hx-node'))close()});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
    addEventListener('scroll',close,true);addEventListener('resize',close);
  }
  if(hist==='2'){
    const C=[['image','img/hist/5e-v100.jpg','5E 1.0 · 2026.07','그림 편집기 하나','img/mont/s1v3-chrome-on.jpg','5E_image · 1.7'],
      ['exam','img/hist/exampool-poster-s.jpg','ExamPool · 2026.07','근거 있는 출제 도구(따로 만든 프로그램)','img/mont/s4v3-09.jpg','5E_exam · 1.7'],
      ['hwp','img/hist/hwppalette-main.jpg','HwpPalette v0.3.0 · 2026.07','한글 옆에 띄우는 Windows 팔레트','img/mont/s7v4-a02.jpg','5E_hwp · 1.7']];
    sec.innerHTML=head+`<div class="hx-cols">${C.map(c=>`<figure class="hx-cmp" style="--cut:50%"><div class="hx-cmp-box"><img class="hx-now" src="${c[4]}" alt="${c[5]} 실제 화면" loading="lazy"><div class="hx-then"><img src="${c[1]}" alt="${c[2]} 실제 화면" loading="lazy"></div><span class="hx-h"><i></i></span><em class="hx-ta">그때</em><em class="hx-tb">지금</em></div><figcaption><b>${c[0]}</b><span>${c[2]} — ${c[3]}</span><span>→ ${c[5]}</span></figcaption></figure>`).join('')}</div><p class="hx-merge"><b>11.15 · 1.7</b> 따로 있던 셋이 한 창으로 — 손잡이를 끌어 그때와 지금을 비교해 보세요</p>`;
    sec.querySelectorAll('.hx-cmp-box').forEach(b=>{const f=b.parentNode;const mv=e=>{const r=b.getBoundingClientRect();f.style.setProperty('--cut',Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100))+'%')};
      b.addEventListener('pointerdown',e=>{b.setPointerCapture(e.pointerId);mv(e);b.onpointermove=mv;b.onpointerup=()=>{b.onpointermove=null}})});
  }
  if(hist==='3'){
    const C={image:[['06.16','5E 시작','시험 문제용 그림 편집기'],['07','1.0','기출 그림 한 장을 끝까지'],['07.31','1.4','가져온 그림을 흑백 선화로'],['08','1.5','라이브러리 · AI 작업대 · 교과서 PDF'],['09.29','1.6','AI 변환 + 고칠 수 있는 라벨']],
      exam:[['07.22','ExamPool','근거 있는 출제 — 명제를 근거와 함께 모아 문항으로'],['09.25','기출 탐색기','수능·모평·학평 기출 검색']],
      hwp:[['07.05','HwpPalette','한글 반복 작업을 블럭 하나로 · Windows'],['08.13','rhwp','브라우저에서 한글 파일을 읽고 쓰는 엔진']]};
    sec.innerHTML=head+`<div class="hx-three">${Object.keys(C).map(k=>`<div class="hx-col"><h4>${k}</h4><ol>${C[k].map(r=>`<li><span>${r[0]}</span><b>${r[1]}</b><em>${r[2]}</em></li>`).join('')}</ol></div>`).join('')}</div><div class="hx-join"><svg viewBox="0 0 900 70" preserveAspectRatio="none" aria-hidden="true"><path d="M150 0 C150 40 450 30 450 70 M450 0 V70 M750 0 C750 40 450 30 450 70"/></svg><div class="hx-one-box"><span>11.15</span><b>1.7 — 셋이 한 창으로</b><em>5E_image · 5E_exam · 5E_hwp + 클립보드</em></div><p class="hx-next">1.7.1 → 1.7.2 → 1.7.3 → 1.8.0 프리뷰 · exam-maker 합류 → 1.9.0 · 2.0.0 계획</p></div>`;
  }
  old.parentNode.insertBefore(sec,old);old.style.display='none';

  sec.classList.add('hx-in');
  const wrap=sec.querySelector('.hx-wrap');
  if(wrap)wrap.scrollLeft=wrap.scrollWidth;
})();
