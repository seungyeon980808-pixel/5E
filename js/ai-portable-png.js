import {embedEditablePng,readEditablePng,EDITABLE_PNG_MAX_BYTES} from './editable-png.js?v=1.7.0-four-session-integration';
import {prepareLoadedProject} from './project-io.js?v=1.7.0-four-session-integration';
import {validateWorkbenchGraph} from './graph/workbench-validate.js?v=1.7.0-four-session-integration';
import {editableClipObjects,clipImageEdit} from './editable-label-clip.js?v=1.7.0-four-session-integration';

function url(bytes){
  let s='';
  for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return 'data:image/png;base64,'+btoa(s);
}

export async function plainPng(data){
  const img=new Image();
  img.src=data;await img.decode();
  const c=document.createElement('canvas');
  c.width=img.naturalWidth;c.height=img.naturalHeight;
  if(c.width*c.height>16777216)throw Error('이미지 출력 크기를 확인하세요.');
  c.getContext('2d').drawImage(img,0,0);
  return c.toDataURL('image/png');
}

export function restorePng(bytes){
  const figure=readEditablePng(bytes,prepareLoadedProject);
  if(!figure)return null;
  const source=figure.source;
  const page=source.pages.find(p=>p.id===source.activePageId);
  if(!page)return null;
  if(figure.workbench){
    const graphResult={...figure.workbench,objects:page.objects};
    validateWorkbenchGraph(graphResult);
    return {graphResult};
  }
  const edit=clipImageEdit(page);
  if(!edit)return null;
  if(!/^data:image\/(png|jpeg|webp);base64,/i.test(edit.data)||!Array.isArray(edit.labelPlan.labels))throw Error('배경 또는 라벨 형식 오류');
  return edit;
}

export async function portablePng(png,{bitmap,plan,artboard,graphResult}){
  if(!graphResult&&!plan?.labels?.length)return png;
  if(!png.startsWith("data:image/png;"))png=await plainPng(png);
  const id=crypto.randomUUID();
  let objects,workbench;
  if(graphResult){
    validateWorkbenchGraph(graphResult);
    const {schema,source,plan,groups}=graphResult;
    workbench={schema,source,plan,groups};
    objects=graphResult.objects;
  }else{
    const img=new Image();img.src=bitmap;await img.decode();
    const clean={version:4,frozen:true,status:'ready',labels:plan.labels,relationGroups:plan.relationGroups||[],paperGrowAuto:plan.paperGrowAuto};
    objects=editableClipObjects({data:bitmap,labelPlan:clean},img.naturalWidth,img.naturalHeight,artboard);
  }
  const frame=objects.find(o=>o.type==='coordplane'||o.type==='image');
  const page={id,name:'그림',artboard:{w:frame.w,h:frame.h},guides:[],objects:objects.map(o=>({...o,layerId:1}))};
  const figure={id,name:'그림',version:1,source:{version:'0.17',activePageId:id,pages:[page]},workbench};
  const bytes=embedEditablePng(await (await fetch(png)).arrayBuffer(),figure,prepareLoadedProject);
  const check=restorePng(bytes);
  if(!check||JSON.stringify(readEditablePng(bytes))!==JSON.stringify(figure))throw Error('PNG 원본 검증 실패');
  return url(bytes);
}

export async function inspectPng(file){
  if(file.type!=='image/png'||file.size>EDITABLE_PNG_MAX_BYTES)return null;
  try{return restorePng(await file.arrayBuffer())}catch{return {damaged:true}}
}
