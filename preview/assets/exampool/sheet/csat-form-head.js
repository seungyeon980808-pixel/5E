// 수능 과학탐구 양식(csat_science_first_page.hwp)의 머리 빈칸(학년도·시험명·과목명)과
// 홀짝 쪽머리(masterpage) 과목명을 시험지 코드(예: p1_2027_11)에 맞춰 채운다.
// 양식 안 빈칸: 「\\」(이름 없는 칸, 차례대로 시험지 머리 문구 → 영역(과목) 제목) 또는 「\이름\」. 「\본문\」은 지운다.
const SUBJ = { p: '물리학', c: '화학', b: '생명과학', e: '지구과학' };
const ROMAN = { '1': 'Ⅰ', '2': 'Ⅱ' };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const textOf = p => [...p.matchAll(/<hp:t>([\s\S]*?)<\/hp:t>/g)].map(m => m[1].replace(/<hp:fwSpace\/>/g, ' ').replace(/<[^>]+>/g, '')).join('');
const noSeg = p => p.replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '');

export function csatHeadValues(code) {
  const m = /^([pcbe])([12])_(\d{4})_(\d{2})$/i.exec(String(code || '').trim());
  if (!m) return null;
  const subject = (SUBJ[m[1].toLowerCase()] || '') + (ROMAN[m[2]] || '');
  const year = Number(m[3]), month = Number(m[4]);
  const exam = month === 11 ? '대학수학능력시험'
    : (month === 6 || month === 9) ? `대학수학능력시험 ${month}월 모의평가`
    : `${month}월 전국연합학력평가`;
  return { subject, area: '과학탐구 영역', head: `${year}학년도 ${exam} 문제지`, title: `과학탐구 영역(${subject})` };
}

export async function fillCsatFormHead(bytes, code, JSZip, values = null) {
  const v = values || csatHeadValues(code);
  if (!v || !JSZip) return bytes;
  const zip = await JSZip.loadAsync(new Uint8Array(bytes));
  const byName = { '시험지머리문구': v.head, '머리문구': v.head, '영역과목명': v.title, '영역': v.area, '과목': v.subject, '과목명': v.subject };
  const unnamed = [v.head, v.title];
  let k = 0, anyChanged = false;
  for (const name of Object.keys(zip.files).filter(n => /^Contents\/(section\d+|masterpage\d+)\.xml$/.test(n)).sort()) {
    let xml = await zip.file(name).async('string'), changed = false;
    if (values?.b4) {
      // A3 수능 양식의 종이 기준 절대 위치만 이동한다. 단 안의 상대 좌표는 보존한다.
      xml = xml.replace(/<hp:pos\b[^>]*>/g, pos => {
        if (!pos.includes('horzRelTo="PAPER"') || !pos.includes('horzAlign="LEFT"')) return pos;
        return pos.replace(/horzOffset="(\d+)"/, (_, x) => `horzOffset="${Math.max(0,+x-5669)}"`);
      }).replace(/<hp:polygon\b[^>]*>[\s\S]*?<\/hp:polygon>/g, poly =>
        poly.includes('horzOffset="36427"') ? poly.replace(/(height|y)="(8\d{4}|9\d{4})"/g,
          (_,attr,n)=>`${attr}="${+n-15871}"`) : poly);
      changed = true;
    }
    xml = xml.replace(/<hp:p\b[^>]*>(?:(?!<hp:p\b)[\s\S])*?<\/hp:p>/g, p => {
      const t = textOf(p);
      if (/\\본문\\/.test(t)) { changed = true; return noSeg(p.replace(/\\본문\\/, '')); }
      if (/^(\s*)\\([0-9A-Za-z가-힣_]{0,20})\\\s*$/.test(t)) {
        const nm = t.match(/\\([0-9A-Za-z가-힣_]{0,20})\\/)[1], val = nm ? byName[nm] : unnamed[k++];
        if (val == null) return p;
        changed = true;
        return noSeg(p.replace(/\\[0-9A-Za-z가-힣_]{0,20}\\/, esc(val)));
      }
      if (/^masterpage/.test(name.split('/')[1]) && /^\(\s*[^()]+\s*\)$/.test(t.trim()) && v.subject && t.replace(/[\s()]/g, '') !== v.subject) {
        const runs = [...p.matchAll(/<hp:run charPrIDRef="(\d+)">[\s\S]*?<\/hp:run>/g)];
        const body = runs.find(r => /<hp:t>[^<(]*[가-힣]/.test(r[0])) || runs[0];
        if (!body) return p;
        const open = p.slice(0, p.indexOf(runs[0][0])), close = p.slice(p.lastIndexOf(runs.at(-1)[0]) + runs.at(-1)[0].length);
        changed = true;
        return noSeg(`${open}<hp:run charPrIDRef="${body[1]}"><hp:t>(${esc(v.subject)})</hp:t></hp:run>${close}`);
      }
      return p;
    });
    if (changed) { zip.file(name, xml); anyChanged = true; }
  }
  if (!anyChanged) return bytes;
  const z2 = new JSZip();
  if (zip.file('mimetype')) z2.file('mimetype', await zip.file('mimetype').async('string'), { compression: 'STORE' });
  for (const [n, f] of Object.entries(zip.files)) {
    if (n !== 'mimetype' && !f.dir) z2.file(n, await f.async('uint8array'), { date: f.date, createFolders: false });
  }
  return z2.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

// 원본 과목·시험명은 보존하고 머리글에서만 교육과정 괄호와 중복 부제를 뺀다.
export function csatHeading(title, value) {
  const raw = String(value || '').trim();
  const subject = raw.replace(/\s*[（(]\s*\d{4}\s*개정(?:\s*교육과정)?\s*[)）]$/, '')
    .replace(/^(?:중학교|고등학교)\s+(?=.+)/, '').trim();
  let name = String(title || '').trim().replace(/\s*문제지$/, '');
  if (raw && name.endsWith(' · ' + raw)) name = name.slice(0, -raw.length-3).trim();
  const area = /과학|물리|화학|생명|지구|생물/.test(subject) ? '과학탐구 영역' : '탐구 영역';
  return {subject, area, head:(name || '모의평가') + ' 문제지'};
}
