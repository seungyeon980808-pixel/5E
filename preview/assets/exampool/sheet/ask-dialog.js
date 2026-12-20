// 11-12: 5E_exam 안에 남아 있던 맥 기본 확인창(window.confirm)을 5E 창으로 바꾼다.
// 1.7.3: 5E 본 창과 같은 공용 확인 창 모양·키(js/confirm-dialog.js, css/confirm-dialog.css).
// ask(message,{title,ok,cancel,tone,icon,doc}) → Promise<boolean>. Esc·바깥 누르기·취소는 false.
// askChoice(message,{title,buttons,tone,icon,doc}) → Promise<value>. buttons: [{label,value,role}], cancel 단추 값이 Esc 값이다.
import {attachConfirmKeys,confirmContentHtml,ensureConfirmCss,CONFIRM_ICONS} from '../../../js/confirm-dialog.js?v=1.7.0-four-session-integration';

if(typeof document!=='undefined')ensureConfirmCss(document);

export function askChoice(message,{title='확인',buttons,tone='primary',icon,iconTone,className='',doc=document,preselect}={}){
  ensureConfirmCss(doc);
  return new Promise(resolve=>{
    const dialog=doc.createElement('dialog');dialog.className=`ask-dialog cd-dialog ${className}`.trim();
    dialog.setAttribute('role','alertdialog');
    const id='ask-'+Math.random().toString(36).slice(2,8);
    dialog.setAttribute('aria-labelledby',id+'-t');dialog.setAttribute('aria-describedby',id+'-d');
    dialog.innerHTML=confirmContentHtml({tone,icon,iconTone,title,message,buttons,titleId:id+'-t',descriptionId:id+'-d',messageClass:'ask-message'});
    const btns=[...dialog.querySelectorAll('.cd-btn')];
    // 예전 이름(data-ask="no|yes", .ask-ok)도 남긴다 — 검사와 다른 화면이 이 이름으로 찾는다.
    btns.forEach(b=>{const role=b.dataset.role;if(role==='cancel')b.dataset.ask='no';if(role==='confirm'){b.dataset.ask='yes';b.classList.add('ask-ok');}});
    const cancelValue=buttons.find(b=>b.role==='cancel')?.value;
    const opener=doc.activeElement;
    let answer=cancelValue,keys=null;
    const finish=value=>{answer=value;if(dialog.open)dialog.close();};
    btns.forEach(b=>b.addEventListener('click',()=>finish(buttons[Number(b.dataset.i)].value)));
    // 바깥(뒤 흐림) 누르기는 취소.
    dialog.addEventListener('mousedown',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish(cancelValue);});
    dialog.addEventListener('cancel',e=>{e.preventDefault();});// Esc는 attachConfirmKeys가 맡는다(열린 직후·길게 누름 무시).
    dialog.addEventListener('close',()=>{keys?.dispose();dialog.remove();if(opener?.isConnected)opener.focus?.({preventScroll:true});resolve(answer);},{once:true});
    doc.body.append(dialog);dialog.showModal();
    const preferred=preselect===undefined?null:btns.find(b=>buttons[Number(b.dataset.i)].value===preselect);
    keys=attachConfirmKeys(dialog,{buttons:btns,preselected:preferred,onCancel:()=>finish(cancelValue)});
  });
}

export function ask(message,{title='확인',ok='확인',cancel='취소',tone='primary',icon,doc=document}={}){
  return askChoice(message,{title,tone,icon,doc,buttons:[{label:cancel,value:false,role:'cancel'},{label:ok,value:true,role:'confirm'}]});
}

/* 화면에 미리 있는 <dialog>(휴지통으로 옮기기·불러오기 확인)를 같은 키로 연다.
 * openStaticConfirm(dialog,{confirm:실행 단추,cancel:()=>닫기}). 닫히면 키가 저절로 풀린다. */
export function openStaticConfirm(dialog,{confirm,cancel}){
  ensureConfirmCss(dialog.ownerDocument);
  for(const tile of dialog.querySelectorAll('[data-cd-icon]:empty'))tile.innerHTML=CONFIRM_ICONS[tile.dataset.cdIcon]||'';
  const opener=dialog.ownerDocument.activeElement;
  if(!dialog.open)dialog.showModal();
  const keys=attachConfirmKeys(dialog,{buttons:()=>[...dialog.querySelectorAll('.cd-btn')],preselected:confirm,onCancel:cancel||(()=>dialog.close())});
  const onCancel=e=>e.preventDefault();
  dialog.addEventListener('cancel',onCancel);
  dialog.addEventListener('close',()=>{keys.dispose();dialog.removeEventListener('cancel',onCancel);if(opener?.isConnected)opener.focus?.({preventScroll:true});},{once:true});
  return keys;
}
