// 원본 PDF의 문항 영역을 그대로 표시한다. 전역 PDF 공급자를 바꾸지 않는다.
// 12-14: 문항 아래 빈 공간·「확인 사항」 상자·쪽 번호·저작권 줄은 잘라 내고, 같은 문항은 다시 받지 않는다.
const blobCache=new Map(),pdfCache=new Map();
const compact=s=>String(s||'').normalize('NFKC').replace(/\s+/g,'');
const FOOTER=/확인사항|저작권은|^\d{1,2}$|^\d{1,2}\/\d{1,2}$|^-\d{1,2}-$|^[홀짝]수형$/;

// 글자 위치로 자를 높이(상자 위쪽부터 잰 쪽 단위). items: [{str,x,top,bottom}] (쪽 좌표, 위가 0)
export function footerCut(items,box,pageHeight){
  const [x,y,right,bottom]=box;let cut=bottom-y;
  // 글자 조각이 낱말마다 나뉘어 오므로 같은 줄(밑선이 2 이내)끼리 이어 붙여 본다
  const lines=[];
  for(const it of [...(items||[])].filter(it=>it.x>=x-24&&it.x<=right).sort((a,b)=>a.bottom-b.bottom||a.x-b.x)){
    const line=lines.find(l=>Math.abs(l.bottom-it.bottom)<=2);
    if(line){line.str+=it.str;line.x=Math.min(line.x,it.x);line.top=Math.min(line.top,it.top);}else lines.push({...it});
  }
  for(const it of lines){
    const s=compact(it.str);if(!s||!FOOTER.test(s))continue;
    if(it.x<x-24||it.x>right||it.bottom<=y||it.top>=bottom)continue;
    const big=/확인사항|저작권은/.test(s);
    if(!big&&it.top<pageHeight*.88)continue;// 숫자 하나는 쪽 맨 아래(쪽 번호)일 때만
    if(it.top-y<(bottom-y)*.25)continue;// 문항 머리 근처는 건드리지 않는다
    cut=Math.min(cut,it.top-y-(big?(it.bottom-it.top)*1.4:4));
  }
  return Math.max(1,cut);
}
// 맨 아래 잉크 줄(+여백)까지의 높이. data: RGBA 배열
export function inkBottom(data,width,height,pad=16){
  for(let row=height-1;row>=0;row--){
    const o=row*width*4;
    for(let i=0;i<width;i++){const p=o+i*4;if(data[p+3]>16&&data[p]*.3+data[p+1]*.59+data[p+2]*.11<200)return Math.min(height,row+1+pad);}
  }
  return height;
}
function pageItems(text,viewport){
  return text.items.filter(it=>it.str).map(it=>{
    const [vx,vy]=viewport.convertToViewportPoint(it.transform[4],it.transform[5]);const h=Math.hypot(it.transform[2],it.transform[3])||10;
    return {str:it.str,x:vx,top:vy-h,bottom:vy};
  });
}
async function pdfBytes(url,signal,path){
  if(!pdfCache.has(url)){
    const p=(async()=>{
      try{
        const response=await fetch(url,{signal:AbortSignal.any([AbortSignal.timeout(12000),...(signal?[signal]:[])])});
        if(response.ok)return await response.arrayBuffer();
      }catch{signal?.throwIfAborted();}
      const {driveLink}=await import('../exampool/convert/es/drive-source.mjs');
      const fallback=driveLink(path);
      if(!fallback)throw new Error('원문 경로가 없습니다.');
      const r=await fetch(fallback,{signal:AbortSignal.any([AbortSignal.timeout(18000),...(signal?[signal]:[])])});
      if(!r.ok)throw new Error('원문 PDF를 받지 못했습니다.');
      return r.arrayBuffer();
    })();
    pdfCache.set(url,p);p.catch(()=>pdfCache.delete(url));
    while(pdfCache.size>3)pdfCache.delete(pdfCache.keys().next().value);
  }
  // PDF.js가 워커에 소유권을 넘겨도 원본 캐시는 보존한다.
  return new Uint8Array(await pdfCache.get(url)).slice();
}
export async function citationImage(item,{signal}={}){
  if(!item?.pdfFile||!Array.isArray(item.box)||item.box.length!==4||!item.box.every(Number.isFinite))throw new Error('원문 위치가 없습니다.');
  const [x,y,right,bottom]=item.box;
  if(right<=x||bottom<=y||right-x>2000||bottom-y>2000)throw new Error('원문 영역이 올바르지 않습니다.');
  const key=[item.pdfFile,item.page,...item.box].join('|');
  if(blobCache.has(key))return URL.createObjectURL(blobCache.get(key));
  const response=await fetch(new URL('../pdf-library/catalog-bootstrap.json',import.meta.url),{signal});
  if(!response.ok)throw new Error('원문 목록을 받지 못했습니다.');
  const bootstrap=await response.json();
  const entry=bootstrap.payload.catalog.documents.find(d=>d.title===item.pdfFile);
  const path=entry?.source?.locator?.replace(/^5e\.shared\.drive\//,'');
  if(!path||!/^기출문제\//.test(path))throw new Error('원문 파일을 찾지 못했습니다.');
  const {staticLink}=await import('../exampool/convert/es/drive-source.mjs');
  const pdfjs=await import('../exampool/convert/es/vendor/pdfjs/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('../exampool/convert/es/pdf-worker.mjs',import.meta.url).href;
  const data=await pdfBytes(staticLink(path),signal,path);
  const task=pdfjs.getDocument({data,
    cMapUrl:new URL('../exampool/convert/es/vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,
    standardFontDataUrl:new URL('../exampool/convert/es/vendor/pdfjs/standard_fonts/',import.meta.url).href,
    wasmUrl:new URL('../../vendor/pdfjs/wasm/',import.meta.url).href});
  const abort=()=>{void task.destroy();};signal?.addEventListener('abort',abort,{once:true});
  try{
    signal?.throwIfAborted();const pdf=await task.promise;const page=await pdf.getPage(Number(item.page));
    const base=page.getViewport({scale:1});let cut=bottom-y;
    try{cut=footerCut(pageItems(await page.getTextContent(),base),item.box,base.height);}catch{}
    const S=2,canvas=document.createElement('canvas');canvas.width=Math.ceil((right-x)*S);canvas.height=Math.ceil(cut*S);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    await page.render({canvasContext:ctx,viewport:page.getViewport({scale:S}),transform:[1,0,0,1,-x*S,-y*S],background:'#fff'}).promise;
    signal?.throwIfAborted();
    const h=inkBottom(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,12*S);
    let outCanvas=canvas;
    if(h<canvas.height){outCanvas=document.createElement('canvas');outCanvas.width=canvas.width;outCanvas.height=h;outCanvas.getContext('2d').drawImage(canvas,0,0);}
    const blob=await new Promise(resolve=>outCanvas.toBlob(resolve,'image/png'));
    signal?.throwIfAborted();if(!blob)throw new Error('원문 이미지를 만들지 못했습니다.');
    blobCache.set(key,blob);while(blobCache.size>40)blobCache.delete(blobCache.keys().next().value);
    return URL.createObjectURL(blob);
  }finally{signal?.removeEventListener('abort',abort);await task.destroy();}
}
