import { examQuestionJsonUrl } from "./image-hosts.js?v=1.7.0-four-session-integration";

// 과학탐구의 기존 분리 이미지와 나머지 교과의 PDF 좌표를 같은 목록에서 사용한다.
const assets = new Map();
const missing = new Set();
const indexed = new Set();
const papers = new Set();
let indexTask;
export function prepareGallery(items) {
  if (!items.some(item => scienceKey(item))) return;
  return indexTask ??= import("../ai-figure/retrieve.js").then(module=>module.loadFigureIndex()).then(({tags})=>{
    for (const {id} of tags) {
      const key = id.split("-")[0];
      indexed.add(key);
      papers.add(key.slice(0,-3));
    }
  }).catch(()=>{ indexTask = null; }); // 색인이 없으면 문항 태그와 실제 분리 이미지를 대조한다.
}
export function missingFigure(key) { return missing.has(key); }
export function scienceKey(item) {
  if (item?.metadata?.referenceExam || item?.provenance?.provider !== "pdf") return "";
  if (!/^(5e[.]shared[.]drive|5e[.]hakpyeong)\//.test(item.provenance.locator || "") && item.provenance.sourceKind !== "pack") return "";
  const file = String(item.provenance.displayName || item.provenance.locator || "").split("/").pop();
  const match = /^([pcbe][12]_\d{4}_(?:03|04|05|06|07|09|10|11))\.pdf$/i.exec(file);
  const no = item.metadata?.itemNumber;
  return match && Number.isInteger(no) && no>0 ? match[1]+"_"+String(no).padStart(2,"0") : "";
}

export function galleryRows(items, tagsOf) {
  const rows = [];
  for (const item of items) {
    if (item.cropType !== "question") continue;
    const key = scienceKey(item);
    if (key && !item.variants?.manual) {
      if (missing.has(key)) continue;
      if (papers.has(key.slice(0,-3)) ? !indexed.has(key) : !tagsOf(item)?.figure) continue;
      rows.push(withScienceImages(item,key,1));
    } else if (item.variants?.manual || item.variants?.figures?.length) rows.push(item);
  }
  return rows;
}

export function withScienceImages(item,key,count) {
  const figures = Array.from({length:count},(_,index)=>({id:key+"-"+(index+1),label:"그림 "+(index+1)}));
  return {...item,scienceGallery:key,variants:{...item.variants,figures}};
}

export function scienceImages(key) {
  if (assets.has(key)) return assets.get(key);
  const src = /_(06|09|11)_\d+$/.test(key) ? "kice" : "hak";
  const task = fetch(examQuestionJsonUrl(key,src),{signal:AbortSignal.timeout(12000)}).then(async response=>{
    if (!response.ok) throw new Error("도판을 불러오지 못했습니다.");
    const [json, {isUsableReferenceImage}] = await Promise.all([response.json(), import("../ai-figure/reference-images.js")]);
    if (json.id !== key) throw new Error("문항 번호가 일치하지 않습니다.");
    const images = new Map();
    function collect(value) {
      if (!value || typeof value !== "object") return;
      if (typeof value.name === "string" && value.name.startsWith(key+"-") && isUsableReferenceImage(value.data)) {
        images.set(value.name,value.data);
      }
      for (const child of Object.values(value)) collect(child);
    }
    collect(json.question);
    if (!images.size) missing.add(key);
    return [...images.values()];
  });
  assets.set(key,task);
  task.catch(()=>{ if (assets.get(key)===task) assets.delete(key); });
  if (assets.size>24) assets.delete(assets.keys().next().value);
  return task;
}
