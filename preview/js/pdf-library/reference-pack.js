import { kiceSearchText } from "./kice-search-text.js?v=1.7.0-four-session-integration";
import { isExcludedExam } from "../library/exam-filters.js?v=1.7.0-four-session-integration";
import {expansionHosts,ACADEMIC_BASE,ADVANCED_BASE,loadReading} from "./reading-pack.js?v=1.7.0-four-session-integration";
import { createDocumentRecord } from "./contract.js?v=1.7.0-four-session-integration";
import { sha256Hex } from "./pack-store.js?v=1.7.0-four-session-integration";

export const REFERENCE_BASE = "https://5e-library-reference.5e-desktop.workers.dev/";
const SUPPLEMENT_BASE = "https://5e-library-supplements.5e-desktop.workers.dev/";
const hashes = {
  civil:"efc1ea3f40d27a57847a2ebfc581a9d5f9c18144f76e8e01868cec68d1eeb79b",
  extra:"0152fbb8bab3560d75b5a67de1fefc7e04b6fd4372890499c6d996d3649a84bb",
  older:"5524810b232e747425c2b1168ef0a40404fe0aedf095deb2566f0768f795149f",
  cert:"cea2fa93d0d5921050663f1aa5b0c78c232af8214e395745afa099980b42bd9f",
  academic:"72825d7e30c2acfdecbe19b08e84622a451c81fca6ade4c855f9f90c3fbfcdb4",
  advanced:"840ae0a2f3af88da79b2efd9150489ca9b46c05da7822c925cd0669873b9fbe1",
  answers: "d44c17f4f1530cc1308928e928276c42b03702fbd7d3510375bce7f88d2e3270",
  science: "9b1c8922890ac543af26e6e648253336e7d8100ac26846a58720c9ba50fb36cf",
  kice: "015b930dc0f5ffbbc9264f8cf065a840f5f762436ac2305aa2b3927fb79edf72",
  imyong: "42298a08f8a99fca808ffda82aa31997ddc896848691d4acc7f0ccdc14e4e6c3",
};
const tracks = {common:"공통", ga:"가형", na:"나형", hwajak:"화법과 작문", eonmae:"언어와 매체",
  probability_statistics:"확률과 통계", calculus:"미적분", geometry:"기하"};
const variants = {even:"짝수형", odd:"홀수형"};
const families = {t_physics:"물리학", t_chemistry:"화학", t_biology:"생명과학", t_earth:"지구과학",
  east_asia_history:"역사", world_history:"역사", korea_geography:"지리", world_geography:"지리",
  economics:"일반사회", law_politics:"일반사회", politics_law:"일반사회", society_culture:"일반사회",
  life_ethics:"윤리", ethics_thought:"윤리"};

async function verified(path, hash) {
  const expansion = expansionHosts[path.split("/")[0]];
  if (expansion) path = "expansion/" + path.split("/").slice(1).join("/");
  const base = expansion || (path.startsWith("academic/") ? ACADEMIC_BASE : path.startsWith("advanced/") ? ADVANCED_BASE
    : path === "corrections.json" || /^(science|answers)\//.test(path) ? SUPPLEMENT_BASE : REFERENCE_BASE);
  const response = await fetch(base + path, {signal: AbortSignal.timeout(/^(advanced|academic|expansion)\//.test(path) ? 120000 : 45000)});
  if (!response.ok) throw new Error("자료 요청 실패 (" + response.status + ")");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (await sha256Hex(bytes) !== hash) throw new Error("기출 자료의 원본 해시가 다릅니다.");
  return bytes;
}

export async function loadReferencePack(exam) {
  const [compressed, extra] = await Promise.all([verified(exam + "/index.json.gz", hashes[exam]),
    ["kice","imyong"].includes(exam) ? loadReading() :
      ["advanced","academic"].includes(exam) ? import("./expanded-regions.js?v=1.7.0-four-session-integration").then(m => m.default[exam]) : []]);
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
  return referencePack(exam, await new Response(stream).json(),extra);
}

export function referencePack(exam, files, [readings={},figures={},continuation={},patches={}] = []) {
  const packId = "5e.reference." + exam;
  const teacher = exam === "imyong";
  const entries = [];
  // 일부 학평 정답표는 같은 시험 해설지와 동일하다. 두 이름으로 검색하되 파일은 한 번만 표시한다.
  const unique = new Map();
  for (const file of files) {
    if (isExcludedExam(file.exam) || isExcludedExam(file.session) || isExcludedExam(file.group)) continue;
    const key = file.sha + "/" + file.name;
    const prev = unique.get(key);
    unique.set(key, prev ? {...file,kind:[prev.kind,file.kind].join("·")} : file);
  }
  const documents = Array.from(unique.values(), file => {
    const advanced = Boolean(expansionHosts[exam]) || exam === "advanced" || exam === "academic";
    const examKind = advanced ? file.exam : teacher ? "imyong" : [6,9,11].includes(file.month) ? "kice" : "hak";
    const id = packId + "::" + file.sha + (file.kind ? "::" + file.name : "");
    const administration = String(file.month).padStart(2,"0");
    const session = advanced ? file.session : teacher ? "임용" + (file.paper === "single" ? "" : " 전공 " + file.paper)
      : file.month === 11 ? "수능" : file.month + (examKind === "hak" ? "월 학평" : "월 모평");
    const label = ({society_culture:"사회·문화", ethics_thought:"윤리와 사상", life_ethics:"생활과 윤리", politics_law:"정치와 법", law_politics:"법과 정치"})[file.subject] || file.label;
    const family = advanced ? file.family : families[file.subject] || label;
    const suffix = [...new Set(file.rows.flatMap(row => [tracks[row[5]],variants[row[6]]]).filter(Boolean))];
    const form = file.kind && file.name.match(/[가나]형|홀수형|짝수형/)?.[0];
    const yearLabel = file.year + (expansionHosts[exam] || ["patent","tech"].includes(examKind) ? "년" : "학년도");
    const heading = [yearLabel, session, label, form, file.kind].filter(Boolean).join(" ");
    const title = [heading, ...(suffix.length > 2 ? [] : suffix)].join(" ");
    const folders = [family, !teacher && family !== label && label, yearLabel].filter(Boolean);
    const relativePath = [...folders, file.name].join("/");
    const metadata = {...(advanced ? {sourceUrl:file.sourceUrl, scanned:file.scanned, advanced:exam, pageOnly:!file.rows.length} : {}), referenceExam:examKind, resourceKind:file.kind, subject:file.subject, subjectLabel:file.subjectLabel || label, family,
      academicYear:file.year, administration, category:"past-exams", documentCode:file.name.slice(0,-4), title};
    const document = createDocumentRecord({
      id, title, pageCount:file.sizes.length, status:"indexed",
      source:{kind:"pack", locator:packId+"/"+file.sha+(file.kind ? "/"+file.name : ".pdf"), displayName:title+".pdf", relativePath, sha256:file.sha},
      pages:file.sizes.map(([widthPoints,heightPoints],i) => ({
        documentId:id,pageNumber:i+1,widthPoints,heightPoints,text:file.text[i],
      })),
    });
    for (const [qid,itemNumber,pageNumber,originalBox,originalBody,track,variant] of file.rows) {
      const correction = patches[qid];
      const [x,y,right,bottom] = correction?.box ?? originalBox;
      const body = correction?.text ?? (exam === "kice" && !originalBody?.trim() && Object.hasOwn(kiceSearchText, qid)
        ? kiceSearchText[qid] : originalBody);
      const domain = examKind === "patent" ? ["물리학","화학","생명과학","지구과학"][Math.floor((itemNumber-1)/10)] : "";
      const text = [domain,tracks[track],variants[variant],body].filter(Boolean).join(" ");
      const figureCandidates = (file.regions?.[qid] ?? figures[qid] ?? []).flatMap(([page,left,top,w,h,kind],i) => {
        const a = Math.max(x,left), b = Math.max(y,top);
        const width = Math.min(right,left+w)-a, height = Math.min(bottom,top+h)-b;
        if (page !== pageNumber || width <= 0 || height <= 0) return [];
        const rect = [a,b,width,height];
        return [{id:qid+":"+i,kind,rect,source:{documentId:id,pageNumber,rect,fullPageFallback:false}}];
      });
      const continuationFigures = [];
      for (const [p,left,top,w,h,kind] of file.extras?.[qid] ?? continuation[qid] ?? []) {
        const rect = [left,top,w,h];
        continuationFigures.push({id:qid+":extra:"+continuationFigures.length,kind,rect,continuation:true,
          source:{documentId:id,pageNumber:p,rect,fullPageFallback:false}});
      }
      entries.push({trackLabel:tracks[track],reading:file.parts?.[qid] ? {parts:file.parts[qid]} : correction?.box ? {...readings[qid],repaired:true} : readings[qid] || {},figureCandidates,continuationFigures,documentId:id,documentTitle:title,pageNumber,itemNumber,itemId:packId+"::"+qid,
        referenceTitle:[heading,tracks[track],variants[variant],itemNumber+"번"].filter(Boolean).join(" "),
        text,normalized:text.normalize("NFKC").toLocaleLowerCase("ko"),words:[],metadata,
        source:{documentId:id,pageNumber,rect:[x,y,right-x,bottom-y],fullPageFallback:false}});
    }
    return {...document,packId,metadata,driveFolder:{id:"5e.reference."+examKind,title:"5E 공유 자료"}};
  });
  const downloadDocument = async document => ({
    bytes:await verified(exam+"/"+document.source.sha256+".pdf",document.source.sha256),
    fileName:document.source.displayName,mimeType:"application/pdf",
  });
  return {documents,searchIndex:{schemaVersion:"pdf-search-index-v1",entries},downloadDocument,
    async openDocument(runtime,document) {
      const {bytes} = await downloadDocument(document);
      return runtime.openDocumentResource({id:document.id,title:document.title,source:document.source,metadata:document.metadata,data:bytes},document);
    }};
}

// PDF 원본이 같은 경우에만 문항 색인과 대조한다. 전체 쪽 검색 항목은 유지한다.
export function reconcileQuestions(index, documents, corrections) {
  const byDocument = new Map();
  for (const doc of documents) {
    const patch = corrections[doc.source.displayName];
    if (patch && doc.source.sha256 === patch.sha) {
      byDocument.set(doc.id, new Map(patch.items.map(item => [item[0], item])));
    }
  }
  const seen = new Set();
  const entries = index.entries.filter(entry => {
    const item = byDocument.get(entry.documentId)?.get(entry.itemNumber);
    if (!item || entry.source?.fullPageFallback) return true;
    if (entry.pageNumber !== item[1] || seen.has(item)) return false;
    seen.add(item);
    return true;
  });
  for (const [documentId, items] of byDocument) {
    const doc = documents.find(candidate => candidate.id === documentId);
    for (const item of items.values()) {
      if (seen.has(item)) continue;
      const [itemNumber,pageNumber,rect,text] = item;
      entries.push({documentId,documentTitle:doc.title,pageNumber,itemNumber,
        itemId:documentId+":p"+pageNumber+":q"+itemNumber,
        text,normalized:text.normalize("NFKC").toLocaleLowerCase("ko"),words:[],
        source:{documentId,pageNumber,rect,fullPageFallback:false}});
    }
  }
  return {...index,entries};
}

export async function loadReconciledIndex(pack) {
  const [index,corrections] = await Promise.all([pack.loadSearchIndex(),
    verified("corrections.json","f6a0bc530c65c27b1e3f1e686cdf399150bb926dac8596b01b89bdd8b2c6b72e")
      .then(bytes => JSON.parse(new TextDecoder().decode(bytes)))
      .catch(error => { console.warn("과학 보완 색인 연결 실패",error); return {}; })]);
  return reconcileQuestions(index,pack.documents,corrections);
}
