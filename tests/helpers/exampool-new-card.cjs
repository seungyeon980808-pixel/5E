// 12-11 개편-E: 「새 문항 카드」는 유형 고르기 창 없이 기본 틀(합답형 · 자료 2개)로 바로 열린다.
// 다른 틀이 필요한 검사는 카드 머리 틀 단추 → 「자료 구조·학교 틀 바꾸기…」 창(같은 #new-dialog)에서 고른다.
async function newCard(sheet,{form='combo',struct='two',open=true}={}){
  if(open){await sheet.evaluate(()=>document.querySelector('.pool-nav [data-pool="drafting"]')?.click());await sheet.click('[data-lv-new]');}
  await sheet.waitForSelector('#card-view:not([hidden]) .cv-writer .cv-shape');
  if(form==='combo'&&struct==='two')return;
  await reshape(sheet,{form,struct});
}
async function reshape(sheet,{form,struct}){
  await sheet.click('#card-view .cv-shape');await sheet.click('#card-view [data-cvreshape]');await sheet.waitForSelector('#new-dialog[open]');
  const pick=async(step,k)=>{const o=sheet.locator(`#new-dialog .nq-opt[data-step="${step}"][data-k="${k}"]`);if(await o.getAttribute('aria-pressed')!=='true')await o.click();};
  await pick('form',form);await pick('struct',struct);await sheet.click('#new-dialog [data-nq="go"]');
  await sheet.waitForFunction(()=>!document.querySelector('#new-dialog[open]'));
}
module.exports={newCard,reshape};
