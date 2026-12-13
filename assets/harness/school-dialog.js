export function openSchoolForm(bundle=null){
  const modal=document.createElement('dialog'), frame=document.createElement('iframe');
  modal.style.cssText='padding:0;background:#10161e;border:1px solid #394555;border-radius:10px;width:96vw;height:96vh;max-width:96vw;max-height:96vh';
  frame.title='시험지 양식';
  frame.style.cssText='display:block;border:0;width:100%;height:100%';
  frame.examBundle=bundle;
  frame.src=new URL('./school-form.html',import.meta.url).href;
  modal.append(frame);
  document.body.append(modal);
  modal.onclose=()=>modal.remove();
  modal.showModal();
}
