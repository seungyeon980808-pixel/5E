/* 11-20 밤: 맥 단축키 옆에 윈도우 키를 함께(⌘C → ⌘C / Ctrl+C, ⇧⌘G → ⇧⌘G / Ctrl+Shift+G, ⌥⌘1 → ⌥⌘1 / Ctrl+Alt+1). 프로그램 platform.js 규칙대로.
   12-07: ⌘ 없이 ⌥만 쓰는 키(클립보드 ⌥V)도 → ⌥V / Alt+V. */
(function(){
  'use strict';
  const RE=/(⌥⇧⌘|⇧⌥⌘|⌥⌘|⇧⌘|⌘|⌥)(Enter|[A-Z0-9])(?! \/ (?:Ctrl|Alt))/g;
  const win=(m,k)=>(m.includes('⌘')?'Ctrl+':'')+(m.includes('⌥')?'Alt+':'')+(m.includes('⇧')?'Shift+':'')+k;
  const conv=t=>t.replace(RE,(all,m,k)=>`${all} / ${win(m,k)}`);
  window.__5eKbd=conv;
  const ROOTS='#manif,.feat__text,.group,#arch,#faq,#download,#hx,.wcap';
  function walk(root){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){const v=n.nodeValue;if(v&&/[⌘⌥]/.test(v)){const c=conv(v);if(c!==v)n.nodeValue=c}}}
  let busy=false;const all=()=>{busy=true;document.querySelectorAll(ROOTS).forEach(walk);busy=false};
  const mo=new MutationObserver(()=>{if(busy)return;clearTimeout(mo.t);mo.t=setTimeout(all,60)});
  const start=()=>{all();document.querySelectorAll('#arch,#faq,.wcap').forEach(r=>mo.observe(r,{childList:true,subtree:true,characterData:true}))};
  if(document.readyState==='complete')setTimeout(start,300);else addEventListener('load',()=>setTimeout(start,300));
  setTimeout(all,2500);
})();
