const compact = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/gu, "");

export function groupReadings(items, query, selectedId = null) {
  const terms = query.trim().split(/\s+/u).map(compact).filter(Boolean);
  const groups = new Map(), ordered = [];
  for (const item of items) {
    const reading = item.reading;
    let shared = false;
    if (reading?.group && terms.length) {
      const body = compact(item.matchText);
      const own = compact(reading.own);
      const split = own ? body.lastIndexOf(own) : -1;
      const passage = split < 0 ? "" : body.slice(0,split);
      const title = compact(item.title);
      shared = terms.some(term => !title.includes(term) && passage.includes(term))
        && !terms.some(term => own.includes(term) && !passage.includes(term) && !title.includes(term));
    }
    const key = shared ? reading.group : reading?.pair;
    if (!key) { ordered.push([item]); continue; }
    if (!groups.has(key)) {
      const bucket = [];
      groups.set(key,bucket);
      ordered.push(bucket);
    }
    groups.get(key).push(item);
  }
  return ordered.map(members => {
    if (members.length === 1) return members[0];
    members.sort((a,b) => a.metadata.itemNumber - b.metadata.itemNumber || Number(a.reading.form === "even") - Number(b.reading.form === "even"));
    return readingSelection(members,members.find(member => member.id === selectedId) ?? members[0]);
  });
}

export function readingSelection(members, item) {
  const numbers = [...new Set(members.map(r => r.metadata.itemNumber))];
  const contiguous = numbers.at(-1)-numbers[0] === numbers.length-1;
  const range = contiguous ? numbers[0]+"~"+numbers.at(-1) : numbers.join(", ");
  const title = numbers.length > 1 ? item.title.replace(/(공통 )?(홀수형 |짝수형 )?\d+번$/u, range+"번 공통 지문") : item.title;
  return {...item,title,members};
}

export function readingRanges(result) {
  const reading = result?.reading;
  if (reading?.passage) return [{id:"passage",label:"지문"},{id:"question",label:"문항"}];
  return reading?.parts?.map(([page],i) => ({id:"region:"+i,label:(i+1)+"영역",page})) ?? [];
}

export function readingParts(result, mode) {
  const {parts,passage = []} = result.reading;
  const source = result.variants.full.source;
  const decode = ([pageNumber,...rect]) => ({documentId:source.documentId,pageNumber,rect,fullPageFallback:false});
  const question = parts ? parts.map(decode) : [source];
  if (mode === "full") return [...passage.map(decode),...question];
  if (mode === "passage" && passage.length) return passage.map(decode);
  if (mode === "question") return question;
  if (mode.startsWith("region:") && question[mode.slice(7)]) return [question[mode.slice(7)]];
  throw new TypeError("원문에 없는 영역입니다.");
}

// 자르기는 합성 이미지가 아닌 선택한 영역의 원문 쪽에서 시작한다.
export function readingCropTarget(result,mode) {
  if (!result?.reading) return result;
  const figure = mode.startsWith("figure:") && result.variants.figures?.[Number(mode.slice(7))]?.source;
  if (!figure && !(mode === "passage" || mode.startsWith("region:"))) return result;
  const source = figure || readingParts(result,mode)[0];
  return {...result,provenance:{...result.provenance,...source},preview:{...result.preview,source},
    variants:{full:{source},content:{source},figures:[]}};
}
