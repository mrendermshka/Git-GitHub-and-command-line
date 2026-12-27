// LogBook академії: план виставлення та відправка. Без залежності від Electron: api(method, path, body, city) і api.cities() дає logbook-window.js або тест.
// Порядок і поля такі самі, як на сторінці «Відвідуваність»: тема → присутність → оцінка → кристали → ДЗ.
const crypto = require('crypto');
const MARK_CLASS = 4, WAS = { absent: '0', was: '1', late: '2' }, HW = 0, MAX_PRIZE = 3;

const day = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const mins = (t) => { const [h, m] = String(t).split(':'); return +h * 60 + +m; };
const hm = (t) => String(t || '').slice(0, 5);
// Латинські двійники кирилиці й апострофи не мають заважати порівнянню: «C0001» і «С0001», «Дар’я» і «Дар'я»
const TWIN = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', i: 'і', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };
const flat = (s) => String(s || '').toLowerCase().replace(/[’'`ʼ"]/g, '').replace(/ё/g, 'е');
const cyr = (s) => flat(s).replace(/[a-z]/g, (c) => TWIN[c] || c);
const words = (s) => cyr(s).split(/[^\p{L}\d]+/u).filter(Boolean);
const sameGroup = (a, b) => words(a).join('') === words(b).join('');

/** Хто з журналу цей студент: id або null, якщо збіг не єдиний. Прізвище та ім'я можуть стояти в будь-якому порядку. */
function match(name, people) {
  const w = words(name); if (!w.length) return null;
  const hit = people.filter((p) => { const f = words(p.fio); return w.every((x) => f.includes(x)); });
  return hit.length === 1 ? hit[0].id : null;
}
const body = (r, what) => {
  const e = r.data && typeof r.data === 'object' && r.data.error; if (r.status >= 200 && r.status < 300 && !e) return r.data;
  const m = r.data?.message || (typeof e === 'string' ? e : e?.message); const x = new Error(`${what}: ${m || 'LogBook відповів помилкою ' + r.status}`); x.status = r.status; throw x;
};

// Сайт віддає назви міст російською, а показує українською
const CITY = { lt: 'Луцьк', cherniv: 'Чернівці', mk: 'Миколаїв', cherk: 'Черкаси', virt: 'Хмарна', sum: 'Суми', khmel: 'Хмельницький', zhitomir: 'Житомир', kherson: 'Херсон' };
const inCity = (api, city) => (m, p, b) => api(m, p, b, city);
const presents = (api, b) => api('POST', '/presents/get-presents', b).then((r) => body(r, 'Розклад'));

/** Шукає пару уроку в усіх містах викладача: сайт сам відкриває лише одне, і воно може бути не те. Спершу збіг групи, потім час. */
async function locate(api, { at, name, city, lenta = null, group = null }) {
  const date = day(at), look = async (c) => { const x = { id: c.id, name: CITY[c.id] || c.name || '', schedule: [] }; try { await allowed(inCity(api, c.id), date); x.schedule = (await presents(inCity(api, c.id), { date, group: null, time_line: null }))?.schedule || []; } catch (e) { if (e.status === 401 || e.login) throw e; x.error = e; } return x; };
  // Перше місто окремо: якщо вхід застарів, сторінка оновить його один раз, а не для кожного міста
  const [first, ...rest] = await api.cities(), all = [await look(first), ...(await Promise.all(rest.map(look)))], open = all.filter((c) => c.schedule.length), dead = all.filter((c) => c.error);
  if (!open.length) { if (dead.length === all.length) throw dead[0].error; throw new Error(`У LogBook на сьогодні немає твоїх пар${all.length > 1 ? `. Перевірено міст: ${all.length - dead.length}` : ''}.${dead.length ? ` Не відповіли: ${dead.map((c) => c.name).join(', ')}.` : ''}`); }
  const cities = all.map((c) => ({ id: c.id, name: c.name, n: c.schedule.length })), want = open.find((c) => c.id === city); if (want && lenta != null && want.schedule[lenta]) return { city: want.id, cities, lenta, group };
  const now = new Date(at), m = now.getHours() * 60 + now.getMinutes(), can = (want ? [want] : open).flatMap((c) => c.schedule.map((s, i) => ({ c, i, s, far: Math.abs(mins(s.l_start) - m), hit: null })));
  if (can.length > 1) await Promise.all(can.map(async (x) => { try { const p = await presents(inCity(api, x.c.id), { date, time_line: { l_start: x.s.l_start, l_end: x.s.l_end } }), g = (p?.groups || []).find((y) => sameGroup(y.name_tgroups, name)); if (g) { x.hit = true; if (String(g.id_tgroups) !== String(p.cur_group)) x.group = String(g.id_tgroups); } } catch (e) { if (e.status === 401 || e.login) throw e; } }));
  const x = can.sort((a, b) => !!b.hit - !!a.hit || a.far - b.far)[0]; return { city: x.c.id, cities, lenta: x.i, group: x.group || null };
}
/** За іншу дату LogBook пускає лише після дозволу завуча */
async function allowed(api, date) {
  if (date !== day()) {
    const q = body(await api('GET', '/presents/get-data-request-zavuch'), 'Дозвіл завуча');
    if (!(q?.requests || []).some((x) => x.date_req === date && +x.can_set === 1)) throw new Error('Цей урок був не сьогодні. LogBook дозволяє виставляти за іншу дату лише після запиту завучу: «Відвідуваність» → «Відмітити за іншу дату».');
  }
}
/** Поточний стан пари в журналі */
async function read(api, { at, lenta = null, group = null }) {
  const date = day(at), post = (b) => presents(api, b); await allowed(api, date);
  const d0 = await post({ date, group: null, time_line: null }), schedule = d0?.schedule || [];
  if (!schedule.length) throw new Error('У LogBook на сьогодні немає твоїх пар.');
  const now = new Date(at), m = now.getHours() * 60 + now.getMinutes();
  let i = lenta; if (i == null || !schedule[i]) i = schedule.reduce((b, s, k) => (Math.abs(mins(s.l_start) - m) < Math.abs(mins(schedule[b].l_start) - m) ? k : b), 0);
  const l = schedule[i], p = await post({ date, time_line: { l_start: l.l_start, l_end: l.l_end }, ...(group ? { group } : {}) });
  if (!p?.cur_group || !p.cur_spec?.id_spec) throw new Error('LogBook не показав групу цієї пари. Спробуй, коли пара почнеться.');
  return { p, date, i, l, schedule };
}
const themeOf = (p) => (p.students || []).find((s) => s.theme);

/** Що саме буде виставлено. Нічого не змінює в журналі. */
async function plan(all, { session, lesson, map = {}, city, lenta, group, hwText }) {
  const at = await locate(all, { at: session.at, name: session.group, city, lenta, group }), api = inCity(all, at.city);
  const { p, date, i, l, schedule } = await read(api, { at: session.at, lenta: at.lenta, group: at.group }), gid = String(p.cur_group), manual = p.grading_mode === 'manual', max = +p.max_lesson_points || 0;
  const people = (p.students || []).map((s) => ({ id: String(s.id_stud), fio: s.fio_stud })), byId = new Map((p.students || []).map((s) => [String(s.id_stud), s]));
  const gname = (p.groups || []).find((g) => String(g.id_tgroups) === gid)?.name_tgroups || '';
  const left = Math.max(0, (+p.totalPoints || 0) - (p.students || []).reduce((a, s) => a + (+s.prize || 0), 0));
  const rows = Object.values(session.students).sort((a, b) => a.name.localeCompare(b.name, 'uk')).map((x) => {
    const saved = map[`${at.city}:${gid}|${x.key}`], sid = saved && byId.has(saved) ? saved : match(x.name, people), T = x.sum?.tasks || [], score = x.sum?.score ?? 0, mark = x.draft ?? x.grade ?? x.sum?.grade ?? 1;
    const r = { key: x.key, id: x.id, name: x.name, sid, score, mark, late: !!x.late, star: !!x.star, prize: 0, ms: T.reduce((a, t) => a + (t.ms || 0), 0), empty: !T.some((t) => t.done), comment: x.comment || '' };
    if (mark < 7 && r.comment.trim().length < 10) r.comment = `${r.comment ? r.comment + '. ' : ''}Виконано ${T.filter((t) => t.done).length} із ${T.length || lesson.tasks.length} завдань, ${score} балів зі 100.`;
    return r;
  });
  // двоє з GitQuest не можуть бути одним студентом журналу
  for (const r of rows) if (r.sid && rows.some((o) => o !== r && o.sid === r.sid)) r.twin = true; for (const r of rows) if (r.twin) r.sid = null;
  const stars = rows.filter((r) => r.star), best = (stars.length ? stars : rows.filter((r) => r.score >= 90)).sort((a, b) => b.score - a.score || a.ms - b.ms).slice(0, stars.length || 3);
  for (let k = left, turn = 0; k > 0 && best.length && turn < MAX_PRIZE; turn++) for (const r of best) if (k > 0) { r.prize++; k--; }
  const hw = body(await api('POST', '/presents/get-homework', { group: p.cur_group, lenta: { l_start: l.l_start, l_end: l.l_end }, date, cur_schedule: p.cur_schedule, ospr: HW }), 'Домашнє завдання');
  const old = Array.isArray(hw) ? hw[0] : hw, cur = themeOf(p);
  return {
    date, city: at.city, cities: at.cities, lenta: i, pairs: schedule.map((s, k) => ({ i: k, label: `${hm(s.l_start)}–${hm(s.l_end)}${s.name_spec ? ' · ' + s.name_spec : ''}` })), gid, group: gname, groups: (p.groups || []).map((g) => ({ id: String(g.id_tgroups), name: g.name_tgroups })), wrongGroup: !!gname && !sameGroup(gname, session.group), spec: p.cur_spec.name_spec || '',
    theme: cur?.theme || '', newTheme: `${lesson.n}. ${lesson.title}`, canTheme: p.can_set_theme !== false, left, manual, max,
    people: people.map((q) => { const s = byId.get(q.id); return { ...q, mark: +s.mark4 || null, prize: +s.prize || 0, was: s.was == null ? null : String(s.was) }; }), rows,
    hw: { exists: old?.id_domzad ? old.dz_theme || 'без назви' : '', theme: `Урок ${lesson.n}. ${lesson.hw.t}`.slice(0, 300), descr: hwText.slice(0, 1000), deadline: day(Date.now() + 7 * 864e5) },
  };
}

/** Відправка вибраного. pick = { city, lenta, group, theme, rows: [{ key, id, sid, mark, prize, comment, late, score }], hw: null | { theme, descr, deadline } } */
async function send(all, { at, pick, onStep = () => {} }) {
  const api = inCity(all, pick.city);
  const out = { marks: 0, prizes: 0, same: 0, hw: '', failed: [], done: [] }, seen = new Set();
  for (const r of pick.rows) { if (!r.sid || seen.has(r.sid)) throw new Error(`${r.name}: не вибрано студента з LogBook або його вибрано двічі.`); seen.add(r.sid); if (!(r.mark >= 1 && r.mark <= 12) || !(r.prize >= 0 && r.prize <= MAX_PRIZE)) throw new Error(`${r.name}: неправильна оцінка або кристали.`); }
  const sel = { at, lenta: pick.lenta, group: pick.group }, total = pick.rows.length + 2; let n = 0; const step = (t) => onStep({ i: ++n, n: total, t });
  let { p, date, l } = await read(api, sel); const pid = () => crypto.randomUUID(), find = (sid) => (p.students || []).find((s) => String(s.id_stud) === String(sid));
  step('Тема й присутність'); let cur = themeOf(p);
  if (!cur && (pick.rows.length || pick.hw)) {
    if (p.can_set_theme === false) throw new Error('LogBook ще не дозволяє задати тему цієї пари. Спробуй, коли вона почнеться.');
    const theme = String(pick.theme || '').trim(); if (!theme) throw new Error('Впиши тему заняття.');
    body(await api('POST', '/presents/set-theme', { date, lenta: l, group: p.cur_group, theme, spec: p.cur_spec.id_spec, schedule: p.cur_schedule, teach_type: 0 }), 'Тема');
    ({ p } = await read(api, sel)); cur = themeOf(p) || { theme, primary_teach: 0 };
  }
  // Присутність потрібна для оцінки. Уже відмічених як «був» чи «запізнився» не чіпаємо.
  let moved = false;
  for (const r of pick.rows) {
    const s = find(r.sid); if (!s) { r.bad = 'немає в цій групі LogBook'; continue; } if (s.was != null && String(s.was) !== WAS.absent) continue;
    try { body(await api('POST', '/presents/set-was', { schedule: p.cur_schedule, visits: { [pid()]: { was: r.late ? WAS.late : WAS.was, vizit: s.id_vizit ?? null, id_stud: s.id_stud, id_schedule: p.cur_schedule, primary_teach: +cur.primary_teach || 0, theme: cur.theme, was_type: +s.was_type || 1 } } }), 'Присутність'); moved = true; } catch (e) { if (e.status === 401) throw e; r.bad = e.message; }
  }
  if (moved) ({ p } = await read(api, sel));
  // Спершу зменшуємо кристали, потім додаємо: на групу діє спільний ліміт
  const order = [...pick.rows].sort((a, b) => a.prize - (+find(a.sid)?.prize || 0) - (b.prize - (+find(b.sid)?.prize || 0)));
  const manual = p.grading_mode === 'manual', max = +p.max_lesson_points || 0;
  for (const r of order) {
    step(r.name); const s = find(r.sid);
    try {
      if (r.bad) throw new Error(r.bad); if (!s?.id_vizit) throw new Error('LogBook не створив запис про відвідування');
      const pts = manual ? Math.round((r.score / 100) * max * 10) / 10 : null, same = manual ? s.points != null && +s.points === pts : +s.mark4 === r.mark;
      if (manual && !max) throw new Error('у групі бальна система, а максимум за урок у LogBook не задано');
      if (same) out.same++; else { body(await api('POST', '/presents/set-mark', { marks: { [pid()]: { type: MARK_CLASS, id_vizit: s.id_vizit, ...(manual ? { points: pts } : { mark: String(r.mark) }), comment: String(r.comment || '').trim() } } }), 'Оцінка'); out.marks++; }
      if ((+s.prize || 0) !== r.prize) { body(await api('POST', '/presents/set-prize', { prizes: { [pid()]: { id: s.id_vizit, reward: r.prize } } }), 'Кристали'); out.prizes++; }
      out.done.push(r);
    } catch (e) { if (e.status === 401) throw Object.assign(e, { out }); out.failed.push({ name: r.name, why: e.message }); }
  }
  step('Домашнє завдання');
  if (pick.hw) try {
    const lenta = { l_start: l.l_start, l_end: l.l_end }, get = async () => { const h = body(await api('POST', '/presents/get-homework', { group: p.cur_group, lenta, date, cur_schedule: p.cur_schedule, ospr: HW }), 'ДЗ'); return Array.isArray(h) ? h[0] : h; };
    if ((await get())?.id_domzad) out.hw = 'was';
    else {
      if (!/^\d{4}-\d\d-\d\d$/.test(pick.hw.deadline) || pick.hw.deadline <= day()) throw new Error('дедлайн має бути не раніше завтра');
      body(await api('POST', '/presents/new-homework', { dz_theme: String(pick.hw.theme).slice(0, 300), descr: String(pick.hw.descr).slice(0, 1000), is_autotest: 0, type: HW, deadline: pick.hw.deadline, filename: null, img_cover: null, unit_language: null, unit_type: null, unit_test: null, cur_schedule: p.cur_schedule, ...lenta, date, group: p.cur_group, spec: p.cur_spec.id_spec, recommended: false, recommended_material: null, recommended_material_uuid: null }), 'ДЗ');
      if (!(await get())?.id_domzad) throw new Error('LogBook прийняв ДЗ, але не показує його. Перевір вручну'); out.hw = 'new';
    }
  } catch (e) { if (e.status === 401) throw Object.assign(e, { out }); out.failed.push({ name: 'Домашнє завдання', why: e.message }); }
  // Перечитуємо журнал: звітуємо лише про те, що там справді є
  ({ p } = await read(api, sel));
  out.done = out.done.filter((r) => { const s = find(r.sid), ok = s && (manual || +s.mark4 === r.mark) && (+s.prize || 0) === r.prize; if (!ok) out.failed.push({ name: r.name, why: 'після збереження LogBook показує інше значення. Перевір вручну' }); return ok; });
  return out;
}
module.exports = { plan, send, match, sameGroup, day };
