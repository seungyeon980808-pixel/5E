// 초안 교정 뒤 근거 보존(12-14). 화면 없이 시험하는 순수 함수.
// 예전에는 교정으로 글이 한 글자라도 바뀌면 첫 검토의 근거(evidenceUsed)를 통째로 버려 문항마다 「근거 없음」이 남았다.
// 이제: 실제 검색 결과(evidence 맵)에 있는 출처만, 그 근거가 가리키는 칸이 교정 뒤에도 그대로인 것만 남긴다.
// 교정 응답이 스스로 든 근거는 교정 뒤 문항을 기준으로 쓴 것이라 칸이 있으면 받는다. 출처 확인은 recordReview가 다시 한다.
import {resolveTarget} from '../../exampool/authoring/contract.js';

// recordReview(resolveTarget)가 다시 찾을 수 있는 이름: 칸 id 그대로(block:·line:·choice: 머리 뗌)
const targetName=key=>/^(block|line|choice):/.test(key)?key.slice(key.indexOf(':')+1):key;
// 칸 하나의 내용(그림 바이트는 빼고 비교)
export function cellValue(q,key){
  if(!q||!key)return undefined;
  if(key==='ask')return q.ask??'';
  if(key==='answer')return q.type==='서술형'?q.modelAnswer??'':q.answer??null;
  if(key==='explanation')return q.explanation??'';
  const [kind,id]=String(key).split(':');
  if(kind==='block'){const b=(q.blocks||[]).find(x=>x.id===id);if(!b)return undefined;const {figure,...rest}=b;return JSON.stringify([rest,figure?.data?figure.data.length:null]);}
  if(kind==='line'){for(const b of q.blocks||[])for(const l of b.lines||[])if(l.id===id)return l.text??'';return undefined;}
  if(kind==='choice'){const c=(q.choices||[]).find(x=>x.id===id);return c?c.text??'':undefined;}
  return undefined;
}
// 교정 전 문항(before)에 대해 쓴 근거 가운데 교정 뒤(after)에도 같은 칸·같은 내용인 것. 문항 전체(question)·성취기준(meta)은 내용이 바뀌면 버린다.
export function keptEvidenceUsed(before,after,used,{evidence=new Map()}={}){
  const out=[];
  for(const e of Array.isArray(used)?used:[]){
    if(!e||!evidence.has(String(e.ref)))continue;// 실제 출처만
    const key=resolveTarget(before,e.target);
    if(!key||key==='question'||key==='meta')continue;
    const a=cellValue(before,key),b=cellValue(after,key);
    if(a===undefined||b===undefined||a!==b)continue;
    out.push({...e,target:targetName(key)});
  }
  return out;
}
// 교정 뒤 문항에 남길 근거 목록: 첫 검토 중 유효한 것 + 교정 응답이 든 것(출처가 있고 칸이 있는 것). 같은 (출처, 칸)은 한 번만.
export function carriedEvidence(before,after,firstUsed,correctionUsed,{evidence=new Map()}={}){
  const seen=new Set(),out=[];
  const add=e=>{const k=String(e.ref)+'|'+e.target;if(seen.has(k))return;seen.add(k);out.push(e);};
  for(const e of keptEvidenceUsed(before,after,firstUsed,{evidence}))add(e);
  for(const e of Array.isArray(correctionUsed)?correctionUsed:[]){
    if(!e||!evidence.has(String(e.ref)))continue;
    const key=resolveTarget(after,e.target);if(!key)continue;
    add({...e,target:targetName(key)});
  }
  return out;
}
