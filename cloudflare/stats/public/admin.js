const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = n => Math.round(n).toLocaleString('ko-KR');
const count = n => (n === null ? '5 미만' : `${fmt(n)}번`);
const percent = r => `${(r * 100).toFixed(1)}%`;
const label = day => `${+day.slice(5, 7)}월 ${+day.slice(8, 10)}일`;
const total = (list, key) => list.reduce((sum, x) => sum + (key ? x[key] : x.web + x.app), 0);
const within = s => (s === null ? '–' : s > 300 ? '5분 이상' : `${time(s)} 이내`);
const time = s => (s < 60 ? `${s}초` : `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}`);

const featureNames = { save: '시험지 저장', hwp: '한글 내보내기', image: 'AI 이미지 변환', graph: 'AI 그래프 변환', pdf: 'PDF 내보내기' };
const reasonNames = { timeout: '응답 시간 초과', connection: 'AI 연결 끊김이나 로그인 필요', convert: '문서를 만들지 못함', folder: '파일을 저장하지 못함', other: '그 밖' };
const clickNames = { web: '웹에서 바로 쓰기', install: '설치 파일 내려받기', github: '깃허브', maker: '만든 사람', review: '후기 남기기' };
const stateNames = { new: '새 신고', investigating: '확인 중', 'needs-info': '추가 정보 필요', fixed: '해결됨' };
// screen.png(1440×900)에서 잰 단추 자리: 이름, x, y, 너비, 높이
const places = {
  undo: ['실행 취소', 156, 6, 32, 32],
  redo: ['다시 실행', 190, 6, 32, 32],
  file: ['파일', 247, 6, 32, 32],
  share: ['AI 작업 링크 공유', 281, 6, 32, 32],
  page: ['페이지 메뉴', 1019, 6, 80, 32],
  zoom: ['화면 배율', 1105, 6, 47, 32],
  more: ['메뉴', 1394, 6, 32, 32],
  select: ['선택', 180, 819, 36, 34],
  erase: ['지우개 · 자르기', 218, 819, 36, 34],
  text: ['글자', 267, 819, 36, 34],
  line: ['선', 305, 819, 36, 34],
  shape: ['도형', 343, 819, 36, 34],
  angle: ['각도', 381, 819, 36, 34],
  anchor: ['앵커', 419, 819, 36, 34],
  objects: ['오브젝트', 468, 819, 88, 34],
  graph: ['그래프', 561, 819, 77, 34],
  'ai-image': ['AI 이미지', 642, 819, 94, 34],
  photo: ['사진 가져오기', 749, 819, 36, 34],
  arrange: ['정렬', 787, 819, 44, 34],
  writing: ['글자 방향', 844, 819, 44, 34],
  halign: ['가로 정렬', 890, 819, 44, 34],
  valign: ['세로 정렬', 936, 819, 44, 34],
  objectify: ['이미지 객체화', 1173, 829, 124, 32],
  clipboard: ['클립보드에 담기', 1305, 829, 124, 32],
};

const store = {
  get: key => { try { return sessionStorage.getItem(key) || ''; } catch { return ''; } },
  set: (key, value) => { try { sessionStorage.setItem(key, value); } catch { /* 저장을 막은 브라우저에서는 이 창에서만 유지된다 */ } },
};
const clientId = '564031795783-brd7qimvovapdvt48obkbr3k0314gp38.apps.googleusercontent.com';
let token = store.get('google'), google;
let period = 30, heat = 'time', pick = 'image', data = null, reviews = null, removed = null, request = 0;

const nums = list => `<dl class="nums">${list.map(([k, v, s]) => `<div><dt>${k}</dt><dd><b>${v}</b><span>${s}</span></dd></div>`).join('')}</dl>`;
const box = (title, lead, body) => `<div class="box"><h2>${title}</h2><p>${lead}</p>${body}</div>`;
const waiting = text => `<p class="empty">${text}</p>`;
const later = '아직 모인 자료가 없습니다. 기능 통계가 들어간 5E가 나온 뒤, 동의한 분들의 자료부터 쌓입니다.';
const current = () => data.days.slice(-period);
const change = field => {
  const before = data.days.slice(0, period);
  const since = field === 'app' ? null : data.webSince;
  const was = total(before, field);
  if (!was || (since && since > before[0].day)) return '앞 기간 자료 없음';
  const r = Math.round((total(current(), field) / was - 1) * 100);
  return `앞 ${period}일${r === 0 ? '과 비슷함' : `보다 ${Math.abs(r)}% ${r > 0 ? '늘었음' : '줄었음'}`}`;
};

function bars() {
  const list = current();
  const max = Math.max(1, ...list.map(x => x.web + x.app));
  const w = 100 / list.length, gap = w * (list.length > 40 ? .12 : .2);
  const shape = (i, y, h, color) => `<rect x="${i * w + gap / 2}" width="${w - gap}" y="${y}" height="${h}" fill="var(--${color})"/>`;
  return `<p class="read" data-read>막대를 짚으면 그날 숫자가 보입니다.</p>
    <svg class="chart" data-bars viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="하루 이용 수, 가장 많은 날 ${max}">${list.map((x, i) => {
      const a = x.app / max * 98, b = x.web / max * 98;
      return shape(i, 100 - a, a, 'heat') + shape(i, 100 - a - b, b, 'heat2');
    }).join('')}</svg>
    <div class="axis"><span>${label(list[0].day)}</span><span>${label(list[list.length >> 1].day)}</span><span>${label(list.at(-1).day)}</span></div>
    <ul class="key"><li><i class="c1"></i>설치판</li><li><i class="c2"></i>웹</li></ul>`;
}

const reliable = () => data.features.filter(f => f.tries >= 20);
function busiest() {
  let best = null;
  data.hours.forEach((row, d) => row.forEach((n, h) => { if (n && (!best || n > best.n)) best = { d, h, n }; }));
  return best;
}
function notes() {
  const list = [];
  const worst = reliable().filter(f => f.fail).sort((a, b) => b.fail / b.tries - a.fail / a.tries)[0];
  const best = busiest();
  const open = data.reports.filter(r => r.status === 'new').length;
  if (open) list.push(['새 신고가 있습니다', `최근 신고 가운데 ${open}건을 아직 확인하지 않았습니다.`]);
  if (worst) list.push([`${featureNames[worst.name]} 실패 비율이 가장 높습니다`, `${fmt(worst.tries)}번 중 ${fmt(worst.fail)}번 실패. 가장 흔한 이유는 ‘${reasonNames[worst.reasons[0][0]]}’입니다.`]);
  if (best) list.push([`${weekdays[best.d]}요일 ${best.h}시에 가장 많이 씁니다`, '업데이트는 이때를 피하는 편이 좋습니다.']);
  return list.length ? `<ul class="notes">${list.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ul>` : waiting('지금은 따로 볼 것이 없습니다.');
}

const weekdays = '일월화수목금토';
function heatTime() {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const best = busiest();
  if (!best) return box('요일과 시간대', '한 시간에 한 번만 셉니다.', waiting(later));
  return box('요일과 시간대', `가장 붐비는 때는 ${weekdays[best.d]}요일 ${best.h}시입니다. 업데이트는 이때를 피하면 됩니다.`,
    `<p class="read" data-read>칸을 누르면 숫자가 보입니다.</p><div class="hours"><span></span>${Array.from({ length: 24 }, (_, h) => `<span>${h}</span>`).join('')}${
      order.map(d => `<span>${weekdays[d]}</span>` + data.hours[d].map((n, h) => {
        const say = `${weekdays[d]}요일 ${h}시 · ${n ? fmt(n) : '5 미만'}`;
        return `<button type="button" ${n ? `style="--v:${Math.round(n / best.n * 100)}%"` : 'class="few"'} data-say="${say}" aria-label="${say}"></button>`;
      }).join('')).join('')}</div><div class="scale">적음<i></i>많음<i class="f"></i>5 미만</div>`);
}

function heatApp() {
  const title = '5E 화면에서 많이 누른 단추';
  const lead = '실제 편집 화면 위에 표시합니다. 정해 둔 단추를 누른 횟수만 세고, 누른 위치나 그림 내용은 받지 않습니다.';
  const list = [...data.spots].sort((a, b) => (b[1] ?? 1) - (a[1] ?? 1));
  const max = list[0][1];
  if (!max) return box(title, lead, waiting(later));
  return box(title, lead, `<div class="shot"><div><img src="screen.png" alt="5E 편집 화면">${list.map(([id, n]) => {
    const [name, x, y, w, h] = places[id];
    return `<button type="button" data-spot="${id}" aria-label="${name} ${count(n)}" style="left:${x / 14.4}%;top:${y / 9}%;width:${w / 14.4}%;height:${h / 9}%;--a:${(.04 + .8 * (n || 0) / max).toFixed(2)}"></button>`;
  }).join('')}</div></div><ol class="rank">${list.map(([id, n]) => `<li><button type="button" data-spot="${id}"><span>${places[id][0]}</span><span>${count(n)}</span><span class="track"><i style="width:${(n || 0) / max * 100}%"></i></span></button></li>`).join('')}</ol>`);
}

function heatPage() {
  const reach = new Map(data.reach);
  const visits = reach.get('top');
  if (!visits) return box('소개 페이지를 어디까지 보는지', '방문할 때마다 구역별로 한 번만 셉니다.', waiting('아직 모인 자료가 없습니다. 소개 페이지에 집계를 붙인 뒤부터 쌓입니다.'));
  const share = n => (n === null ? '5 미만' : `${Math.round(n / visits * 100)}%`);
  return box('소개 페이지를 어디까지 보는지', `최근 ${period}일 방문 ${fmt(visits)}번 기준입니다. 내려받기까지 오는 비율이 낮으면 단추를 위로 올릴 근거가 됩니다.`,
    `<ul class="reach">${data.reach.map(([name, n]) => `<li><b>${name === 'top' ? '첫 화면' : name}</b><span class="track"><i style="width:${(n || 0) / visits * 100}%"></i></span><span>${share(n)}</span><small>${count(n)}</small></li>`).join('')}</ul>`) +
    box('직접 누른 단추', '저절로 넘어가는 시연은 빼고, 방문한 사람이 직접 누른 것만 셉니다.',
      `<div class="scroll"><table><thead><tr><th>단추</th><th class="r">누른 횟수</th><th class="r">방문 100번당</th></tr></thead><tbody>${data.clicks.map(([name, n]) =>
        `<tr><td>${clickNames[name]}</td><td class="r">${count(n)}</td><td class="r">${n === null ? '–' : Math.round(n / visits * 100)}</td></tr>`).join('')}</tbody></table></div>`);
}

function split(list) {
  const sum = list.reduce((s, x) => s + x[1], 0);
  return `<div class="split">${list.map(([, n, c]) => `<i style="flex:${n};background:${c}"></i>`).join('')}</div>
    <ul class="key">${list.map(([name, n, c]) => `<li><i style="background:${c}"></i>${name} ${Math.round(n / sum * 100)}%</li>`).join('')}</ul>`;
}

const views = {
  overview: ['오늘 5E가 어떻게 쓰이는지 한 번에 봅니다.', () => {
    const [yesterday, today] = data.days.slice(-2);
    const known = data.features.filter(f => f.tries);
    const tries = known.reduce((s, f) => s + f.tries, 0), done = known.reduce((s, f) => s + f.tries * f.rate, 0);
    return nums([['오늘 이용', fmt(total([today])), `어제는 ${fmt(total([yesterday]))}`],
      [`최근 ${period}일 이용`, fmt(total(current())), change()],
      ['작업 성공률', tries ? percent(done / tries) : '–', tries ? `${fmt(tries)}번 중 ${fmt(done)}번` : '아직 자료 없음'],
      ['새 후기', fmt(data.newReviews), '최근 7일']]) +
      `<div class="two">${box('하루 이용 수', '한 사람이 웹과 설치판을 모두 쓰면 각각 한 번씩 셉니다.', bars())}${box('먼저 볼 것', '숫자에서 고칠 거리를 골라 보여 줍니다.', notes())}</div>`;
  }],
  usage: ['얼마나 자주, 어디에서 쓰는지 봅니다.', () => {
    const list = current();
    const most = list.reduce((a, b) => (b.web + b.app > a.web + a.app ? b : a));
    const days = data.webSince ? list.filter(x => x.day >= data.webSince).length : 0;
    return nums([['설치판', fmt(total(list, 'app')), change('app')], ['웹', fmt(total(list, 'web')), change('web')],
      ['하루 평균', days ? fmt(total(list) / days) : '–', `자료가 있는 ${days}일`], ['가장 많은 날', fmt(most.web + most.app), label(most.day)]]) +
      box('하루 이용 수', '한 사람이 웹과 설치판을 모두 쓰면 각각 한 번씩 셉니다.', bars()) +
      box('다시 오는 비율', '웹에서 처음 쓴 주를 기준으로 다음 주에도 쓴 비율입니다.', data.returning.length
        ? `<div class="scroll"><table><thead><tr><th>처음 쓴 주</th><th class="r">처음 쓴 수</th><th class="r">1주 뒤</th><th class="r">2주 뒤</th><th class="r">3주 뒤</th></tr></thead><tbody>${data.returning.map(r =>
          `<tr><td>${label(r.week)}</td><td class="r">${r.size === null ? '5 미만' : fmt(r.size)}</td>${r.later.map(v => `<td class="r">${v === null ? '–' : `${Math.round(v * 100)}%`}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
        : waiting('최근 4주 안에 처음 온 분이 아직 없습니다.'));
  }],
  heatmap: ['언제, 어느 기능을, 소개 페이지의 어디까지 보는지 색으로 봅니다.', () =>
    `<div class="seg kinds" role="group" aria-label="히트맵 종류">${[['time', '시간대'], ['app', '5E 화면'], ['page', '소개 페이지']].map(([k, t]) =>
      `<button type="button" data-heat="${k}" aria-pressed="${heat === k}">${t}</button>`).join('')}</div>` + { time: heatTime, app: heatApp, page: heatPage }[heat]()],
  performance: ['기능마다 얼마나 잘 되는지, 왜 실패하는지 봅니다.', () => {
    const lead = `최근 ${period}일. 기능 이름을 누르면 실패한 이유가 나옵니다. 문제 내용이나 파일 이름은 모으지 않습니다.`;
    if (!data.features.some(f => f.tries)) return box('기능별 결과', lead, waiting(later));
    const x = data.features.find(f => f.name === pick);
    const row = f => {
      const name = `<td><button type="button" data-pick="${f.name}" aria-pressed="${f.name === pick}">${featureNames[f.name]}</button></td>`;
      if (!f.tries) return `<tr ${f.name === pick ? 'data-on' : ''}>${name}<td class="r">${f.tries === null ? '5 미만' : '0'}</td><td class="r">–</td><td class="r">–</td><td></td><td class="r">–</td><td class="r">–</td></tr>`;
      return `<tr ${f.name === pick ? 'data-on' : ''}>${name}<td class="r">${fmt(f.tries)}</td><td class="r">${percent(f.rate)}</td><td class="r">${count(f.fail)}</td>
        <td><div class="stack">${f.share.map((v, i) => `<i class="c${i + 1}" style="flex:${v}"></i>`).join('')}</div></td><td class="r">${within(f.usual)}</td><td class="r">${within(f.most)}</td></tr>`;
    };
    return box('기능별 결과', lead, `<div class="scroll"><table><thead><tr><th>기능</th><th class="r">시도</th><th class="r">성공률</th><th class="r">실패</th><th class="g">결과</th><th class="r">보통 걸린 시간</th><th class="r">열 번 중 아홉 번</th></tr></thead><tbody>${data.features.map(row).join('')}</tbody></table></div>
      <ul class="key"><li><i class="c1"></i>바로 성공</li><li><i class="c2"></i>다시 시도해 성공</li><li><i class="c3"></i>직접 취소</li><li><i class="c4"></i>실패</li></ul>
      <div class="why"><h3>${featureNames[pick]} · 실패한 이유</h3>${x.reasons?.length ? `<ul>${x.reasons.map(([r, n]) => `<li><span>${reasonNames[r]}</span><span>${count(n)}</span></li>`).join('')}</ul>` : '<p>실패한 기록이 없습니다.</p>'}</div>`);
  }],
  versions: ['어떤 컴퓨터에서 어느 버전을 쓰는지 봅니다.', () => {
    const colors = { win: 'var(--heat)', mac: 'var(--heat2)', web: 'var(--line2)' }, names = { win: 'Windows 설치판', mac: '맥 설치판', web: '웹' };
    const used = data.versions.reduce((s, v) => s + v.used, 0);
    return box('운영체제', `최근 ${period}일 동안 쓴 시간 기준입니다.`, data.systems.some(s => s[1]) ? split(data.systems.map(([os, n]) => [names[os], n, colors[os]])) : waiting(later)) +
      box('설치판 버전', '옛 버전에서만 실패가 많다면 고칠 필요 없이 업데이트 안내로 풀 수 있습니다.', used
        ? `<div class="scroll"><table><thead><tr><th>버전</th><th class="r">쓰는 비율</th><th class="r">작업 성공률</th></tr></thead><tbody>${data.versions.map(v =>
          `<tr><td>${esc(v.version)}</td><td class="r">${Math.round(v.used / used * 100)}%</td><td class="r">${v.rate === null ? '자료 부족' : percent(v.rate)}</td></tr>`).join('')}</tbody></table></div>`
        : waiting(later));
  }],
  reviews: ['소개 페이지에 올라온 후기를 관리합니다.', () => box('최근 후기', '삭제하면 바로 비공개되고, 24시간 안에는 되돌릴 수 있습니다.',
    (removed ? `<p class="read" role="status">후기를 삭제했습니다. <button type="button" class="pill" data-undo="${esc(removed)}">되돌리기</button></p>` : '') +
    (!reviews ? waiting('후기를 불러오는 중입니다.') : reviews.reviews.length ? `<div class="cards">${reviews.reviews.map(r =>
      `<article><p>${esc(r.text)}</p><footer><span>${[r.nick || '익명', reviews.offices[r.edu], r.subject].filter(Boolean).map(esc).join(' · ')}</span><button type="button" class="pill" data-del="${esc(r.id)}">삭제</button></footer></article>`).join('')}</div>`
      : waiting('아직 올라온 후기가 없습니다.')))],
  feedback: ['버그 신고와 의견을 처리 상태별로 봅니다.', () => box('들어온 신고', '5E의 버그 신고 창으로 들어온 최근 글 50개입니다.', data.reports.length
    ? `<div class="scroll"><table><thead><tr><th>날짜</th><th>내용</th><th>버전</th><th>상태</th></tr></thead><tbody>${data.reports.map(r =>
      `<tr><td class="day">${label(new Date(Date.parse(r.created_at) + 32400000).toISOString().slice(0, 10))}</td><td>${esc(r.title)}</td><td>${esc(r.version) || '–'}</td><td><span class="state">${stateNames[r.status] || esc(r.status)}</span></td></tr>`).join('')}</tbody></table></div>`
    : waiting('들어온 신고가 없습니다.'))],
  privacy: ['모으는 것과 모으지 않는 것입니다.', () => box('모으는 것과 모으지 않는 것', '기능과 시간대 통계에서 5보다 작은 숫자는 관리자에게도 ‘5 미만’으로만 보입니다.',
    `<div class="lists"><div><h3>모으는 것</h3><ul><li>기능별 횟수와 성공 여부</li><li>걸린 시간 구간</li><li>요일과 시각</li><li>운영체제와 5E 버전</li></ul></div>
    <div><h3>모으지 않는 것</h3><ul><li>시험지, 문제, 정답, 그림</li><li>입력한 글과 AI 대화</li><li>파일 이름과 저장 위치</li><li>마우스 움직임과 화면 녹화</li></ul></div></div>`)],
};
const undated = ['reviews', 'feedback', 'privacy'];
const view = () => (location.hash.slice(1) in views ? location.hash.slice(1) : 'overview');

async function api(path, init = {}) {
  const response = await fetch(path, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${token}` } });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error || '통계를 불러오지 못했습니다.'), { status: response.status });
  return body;
}
const message = error => (error.name === 'TimeoutError' || error instanceof TypeError ? '서버에 연결하지 못했습니다. 인터넷을 확인하고 다시 시도해 주세요.' : error.message);

function loadGoogle() {
  return google ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = resolve;
    script.onerror = () => { script.remove(); google = undefined; reject(new TypeError('구글 로그인 연결 실패')); };
    document.head.append(script);
  }).then(() => window.google.accounts.id.initialize({
    client_id: clientId, auto_select: false,
    callback: ({ credential }) => { token = credential; load(); },
  }));
}

async function login(text = '') {
  $('#title').textContent = 'admin';
  $('#lead').textContent = '허용된 구글 계정으로 로그인하면 통계가 열립니다.';
  $('#menu').innerHTML = '';
  $('#seg').hidden = true;
  $('#main').innerHTML = `<div class="box login"><div id="google"></div><p role="alert">${esc(text)}</p></div>`;
  try {
    await loadGoogle();
    if ($('#google')) window.google.accounts.id.renderButton($('#google'), { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ko', width: 260 });
  } catch (error) {
    if ($('.login')) $('.login').innerHTML = `<p class="empty" role="alert">${esc(message(error))}</p><button type="button" class="pill" data-retry>다시 시도</button>`;
  }
}

function draw() {
  if (!data) return;
  const name = view();
  const [lead, body] = views[name];
  $('#title').textContent = name;
  $('#lead').textContent = lead;
  $('#main').innerHTML = body();
  $('#seg').hidden = undated.includes(name);
  $('#menu').innerHTML = Object.keys(views).map(k => `<a href="#${k}" ${k === name ? 'aria-current="page"' : ''}>${k}</a>`).join('');
  const on = $('#menu [aria-current]');
  $('#menu').scrollLeft = on.offsetLeft - $('#menu').offsetLeft - 60;
  for (const b of all('#seg button')) b.setAttribute('aria-pressed', String(+b.dataset.n === period));
}

async function load(days = period) {
  if (!token) return login();
  const mine = ++request;
  $('#main').setAttribute('aria-busy', 'true');
  try {
    const next = await api(`/api/admin/summary?days=${days}`);
    if (mine !== request) return;
    data = next;
    period = days;
    store.set('google', token);
    draw();
    if (view() === 'reviews') loadReviews();
  } catch (error) {
    if (mine !== request) return;
    if ([401, 403].includes(error.status)) {
      token = '';
      data = null;
      store.set('google', '');
      login(error.message);
    } else {
      $('#main').innerHTML = `<div class="box"><p class="empty" role="alert">${esc(message(error))}</p><button type="button" class="pill" data-retry>다시 시도</button></div>`;
    }
  } finally {
    if (mine === request) $('#main').removeAttribute('aria-busy');
  }
}
async function loadReviews() {
  try {
    reviews = await api('/api/reviews');
    if (view() === 'reviews') draw();
  } catch (error) {
    if (view() === 'reviews') $('#main').innerHTML = box('최근 후기', esc(message(error)), '<button type="button" class="pill" data-retry>다시 시도</button>');
  }
}
async function changeReview(button, id, restore) {
  button.disabled = true;
  try {
    await api(`/api/reviews/${id}${restore ? '/restore' : ''}`, { method: restore ? 'POST' : 'DELETE' });
    removed = restore ? null : id;
    await loadReviews();
  } catch (error) {
    button.disabled = false;
    button.insertAdjacentHTML('afterend', `<span role="alert">${esc(message(error))}</span>`);
  }
}

function point(event) {
  const cell = event.target.closest('[data-say]');
  if (cell) $('[data-read]').textContent = cell.dataset.say;
  const spot = event.target.closest('[data-spot]');
  if (spot) for (const b of all('[data-spot]')) b.classList.toggle('on', b.dataset.spot === spot.dataset.spot);
  const chart = event.target.closest('[data-bars]');
  if (chart && event.clientX !== undefined) {
    const { left, width } = chart.getBoundingClientRect();
    const x = current()[Math.min(period - 1, Math.max(0, Math.floor((event.clientX - left) / width * period)))];
    $('[data-read]').textContent = `${label(x.day)} · 모두 ${x.web + x.app} · 설치판 ${x.app} · 웹 ${x.web}`;
  }
}
for (const type of ['pointermove', 'focusin', 'click']) $('#main').addEventListener(type, point);
$('#main').addEventListener('click', event => {
  const { heat: nextHeat, pick: nextPick, del, undo, retry } = event.target.closest('button')?.dataset || {};
  if (nextHeat) { heat = nextHeat; draw(); $(`[data-heat=${heat}]`).focus(); }
  if (nextPick) { pick = nextPick; draw(); $(`[data-pick=${pick}]`).focus(); }
  if (del) changeReview(event.target.closest('button'), del, false);
  if (undo) changeReview(event.target.closest('button'), undo, true);
  if (retry !== undefined) load();
});
$('#seg').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button) load(+button.dataset.n);
});
$('#thm').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  $('#thm').textContent = next === 'light' ? '어두운 화면' : '밝은 화면';
});
addEventListener('hashchange', () => {
  draw();
  scrollTo(0, 0);
  if (data && view() === 'reviews') loadReviews();
});
load();
