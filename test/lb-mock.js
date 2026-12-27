// Імітація LogBook для перевірок: ті самі адреси, поля й обмеження, які видно в коді сторінки «Відвідуваність».
const http = require('http');
const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const hms = (min) => { const m = ((min % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`; };
// Сайт відкриває «emptycity», де пар немає; пара групи — у «testcity», а в «othercity» саме зараз чужа група
const CITIES = [{ id: 1, uuid: 'u1', alias: 'emptycity', name: 'Порожнє', is_test: 0 }, { id: 2, uuid: 'u2', alias: 'othercity', name: 'Сусіднє', is_test: 0 }, { id: 3, uuid: 'u3', alias: 'testcity', name: 'Тестове', is_test: 0 }];
function create({ students, total = 5, group = 'С0001', pairs = [-95, -5] } = {}) {
  const now = new Date(), n0 = now.getHours() * 60 + now.getMinutes();
  const db = { token: 'T1', log: [], expired: false, failMark: null, pairs: pairs.map((o, i) => ({ id_schedule: String(900 + i), l_start: hms(n0 + o), l_end: hms(n0 + o + 80), theme: null, hw: null, visits: {} })) };
  const list = (l) => students.map((s) => ({ id_stud: s.id, fio_stud: s.fio, photo_pas: null, was: null, was_type: null, id_vizit: null, mark2: null, mark3: null, mark4: null, prize: null, theme: l.theme, primary_teach: l.theme ? '0' : null, ...l.visits[s.id] }));
  const pairOf = (id) => db.pairs.find((x) => x.id_schedule === String(id)), vis = (id) => { for (const l of db.pairs) for (const v of Object.values(l.visits)) if (v.id_vizit === id) return { l, v }; };
  const need = (o, ...k) => { for (const x of k) if (o[x] === undefined || o[x] === null || o[x] === '') throw new Error('Поле обов’язкове: ' + x); };
  const H = {
    'POST get-presents': (b) => { if (b.date !== day()) throw new Error('чужа дата'); const l = b.time_line && db.pairs.find((x) => x.l_start === b.time_line.l_start); const base = { schedule: db.pairs.map(({ id_schedule, l_start, l_end }) => ({ id_schedule, l_start, l_end, name_spec: 'Предмет' })), cur_date: b.date, can_set_theme: true }; return l ? { ...base, cur_lenta: { l_start: l.l_start, l_end: l.l_end }, cur_group: 77, cur_schedule: l.id_schedule, cur_spec: { id_spec: 5, name_spec: 'Git і GitHub' }, groups: [{ id_tgroups: '77', name_tgroups: group }], totalPoints: String(total), students: list(l) } : base; },
    'POST set-theme': (b) => { need(b, 'date', 'lenta', 'group', 'theme', 'spec', 'schedule', 'teach_type'); const l = pairOf(b.schedule); l.theme = b.theme; for (const s of students) l.visits[s.id] = { id_vizit: +`${b.schedule}${s.id}` }; return { visits_id: [] }; },
    'POST set-was': (b) => { for (const v of Object.values(b.visits)) { need(v, 'was', 'id_stud', 'id_schedule', 'theme', 'was_type'); const l = pairOf(v.id_schedule); if (!l.theme) throw new Error('немає теми'); Object.assign(l.visits[v.id_stud], { was: v.was, was_type: v.was_type }); } return { success: true }; },
    'POST set-mark': (b) => { for (const m of Object.values(b.marks)) { need(m, 'type', 'id_vizit', 'mark'); const x = vis(m.id_vizit); if (!x || !+x.v.was) throw new Error('студента не було'); if (db.failMark === x.v.id_vizit) throw new Error('збій збереження'); if (m.type !== 4 || typeof m.mark !== 'string') throw new Error('тип'); if (+m.mark < 7 && (m.comment || '').length < 10) throw new Error('Потрібен коментар'); x.v.mark4 = m.mark; x.v.comment = m.comment; } return { message: 'ok' }; },
    'POST set-prize': (b) => { for (const m of Object.values(b.prizes)) { const x = vis(m.id); if (!+x.v.was) throw new Error('студента не було'); const o = Object.values(x.l.visits).reduce((a, v) => a + (v === x.v ? 0 : +v.prize || 0), 0); if (o + m.reward > total) throw new Error('ліміт кристалів'); x.v.prize = String(m.reward); } return {}; },
    'POST get-homework': (b) => pairOf(b.cur_schedule).hw,
    'POST new-homework': (b) => { need(b, 'dz_theme', 'descr', 'deadline', 'cur_schedule', 'l_start', 'l_end', 'date', 'group', 'spec'); const l = pairOf(b.cur_schedule); if (l.hw) throw new Error('вже задано'); l.hw = { id_domzad: 1, ...b }; return { success: true }; },
    'GET get-data-request-zavuch': () => ({ requests: [] }),
  };
  const near = { id_schedule: '1', l_start: hms(n0), l_end: hms(n0 + 80), name_spec: 'Інший предмет' };
  const OTHER = { 'POST get-presents': (b) => ({ schedule: [near], cur_date: b.date, can_set_theme: true, ...(b.time_line ? { cur_group: 77, cur_schedule: '1', cur_spec: { id_spec: 9, name_spec: 'Інший предмет' }, groups: [{ id_tgroups: '77', name_tgroups: 'Я9999' }], totalPoints: '5', students: [] } : {}) }), 'POST get-homework': () => null, 'GET get-data-request-zavuch': () => ({ requests: [] }) };
  const EMPTY = { 'POST get-presents': (b) => ({ schedule: [], cur_date: b.date }), 'GET get-data-request-zavuch': () => ({ requests: [] }) };
  const page = `<!doctype html><meta charset=utf-8><title>LogBook (імітація)</title><body><script>
    const go=()=>{if(!localStorage.access_token){history.pushState({},'','/auth/login');document.body.innerHTML='<button id=in>Увійти</button>';document.getElementById('in').onclick=()=>{localStorage.access_token='T1';history.pushState({},'','/timetable');go()}}else{document.body.textContent='Розклад';localStorage.branch_uuid='u1';fetch('/v1/logbook/emptycity/birthday/greetings')}};
    if(localStorage.access_token==='OLD'&&location.search!=='?keep')localStorage.access_token='T1';go()</script>`;
  const srv = http.createServer((q, r) => {
    if (q.url === '/v1/branches/list') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify([{ id: 50, branches: CITIES }])); }
    const at = q.url.match(/^\/v1\/logbook\/(\w+)\/presents\/([\w-]+)$/), m = at && [at[0], at[2]], city = at && CITIES.find((c) => c.alias === at[1]); if (!m) { r.setHeader('content-type', 'text/html'); return r.end(q.url.startsWith('/v1/') ? '{}' : page); }
    let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
      const out = (s, o) => { r.statusCode = s; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); }; if (q.headers.authorization !== 'Bearer ' + db.token || db.expired) { db.expired = false; return out(401, { message: 'Unauthorized' }); }
      const k = `${q.method} ${m[1]}`; b = b ? JSON.parse(b) : {}; if (!/get-/.test(k)) db.log.push([m[1], b]); try { if (q.headers['x-branch'] !== String(city.id)) throw new Error('місто в адресі й заголовку різне'); out(200, { testcity: H, othercity: OTHER, emptycity: EMPTY }[city.alias][k](b)); } catch (e) { out(422, { message: e.message }); }
    });
  });
  return { db, srv, listen: () => new Promise((res) => srv.listen(0, '127.0.0.1', () => res(`http://127.0.0.1:${srv.address().port}`))), close: () => new Promise((res) => { srv.closeAllConnections(); srv.close(res); }) };
}
/** api для перевірок без вікна: як у logbook-window.js */
const client = (base) => Object.assign(async (m, p, b, city) => { const r = await fetch(`${base}/v1/logbook/${city}${p}`, { method: m, headers: { authorization: 'Bearer T1', 'x-branch': String(CITIES.find((c) => c.alias === city)?.id) }, body: b && JSON.stringify(b) }); return { status: r.status, data: await r.json() }; }, { cities: async () => CITIES.map((c) => ({ id: c.alias, name: c.name })) });
module.exports = { create, client };
