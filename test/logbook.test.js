// Логіка LogBook без вікон: підбір імен, пари, кристали, порядок збереження, повтор і збої.
const { plan, send, match, sameGroup } = require('../master/logbook'), { create } = require('./lb-mock'), content = require('../shared/content');
let bad = 0; const ok = (c, t) => { console.log(c ? '  ✓' : '  ✖', t); if (!c) bad++; };
const P = [['1', 'Іваненко Марія Олегівна'], ['2', 'Петренко Дар’я Ігорівна'], ['3', 'Коваль Іван Петрович'], ['4', 'Коваль Іван Сергійович'], ['5', 'Мельник Олег'], ['6', 'Шевчук Анна']].map(([id, fio]) => ({ id, fio }));
const st = (id, name, score, o = {}) => ({ id, key: name.toLowerCase(), name, late: false, star: false, sum: { score, grade: Math.max(1, Math.round((score * 12) / 100)), tasks: Array.from({ length: 14 }, (_, i) => ({ done: i < (score * 14) / 100, ms: 1000 })) }, ...o });
(async () => {
  ok(match('Марія Іваненко', P) === '1' && match('дар\'я петренко', P) === '2', 'ім’я в будь-якому порядку, різні апострофи'); ok(match('Іван Коваль', P) === null && match('Хтось', P) === null, 'неоднозначні й чужі імена не вгадуються'); ok(sameGroup('C0001', 'С0001') && !sameGroup('С0001', 'Н0002'), 'латинська й кирилична C — одна група');
  const M = create({ students: P }), base = await M.listen(), api = async (m, p, b) => { const r = await fetch(base + '/v1/logbook/testcity' + p, { method: m, headers: { authorization: 'Bearer T1' }, body: b && JSON.stringify(b) }); return { status: r.status, data: await r.json() }; };
  const S = { at: Date.now(), group: 'C0001', lesson: 1, students: Object.fromEntries([st('a', 'Марія Іваненко', 100, { star: true }), st('b', 'Дар\'я Петренко', 40, { late: true }), st('c', 'Іван Коваль', 92), st('d', 'Мельник Олег', 0)].map((x) => [x.id, x])) }, L = content.get(1), o = { session: S, lesson: L, hwText: 'Опис ДЗ' };
  let p = await plan(api, o); const R = (n) => p.rows.find((r) => r.name.includes(n));
  ok(p.lenta === 1 && !p.wrongGroup && p.left === 5, 'вибрано пару, що йде зараз; група збіглась'); ok(R('Марія').sid === '1' && R('Марія').prize === 3 && R('Коваль').sid === null && R('Дар').comment.length >= 10 && R('Олег').empty, 'план: імена, кристали позначеним, коментар до низької оцінки'); ok(!M.db.log.length, 'план нічого не змінює в журналі');
  const S1 = { at: S.at - 90 * 60e3 }; if (new Date(S1.at).getDate() === new Date().getDate()) ok((await plan(api, { ...o, session: { ...S, ...S1 } })).lenta === 0, 'для першого уроку — перша пара');
  ok(await plan(api, { ...o, session: { ...S, at: S.at - 864e5 } }).then(() => false, (e) => /завуч/.test(e.message)), 'вчорашній урок: пояснення про запит завучу');
  const rows = [R('Марія'), R('Дар'), { ...R('Коваль'), sid: '3', prize: 2 }], pick = { lenta: p.lenta, theme: p.newTheme, rows, hw: { theme: p.hw.theme, descr: p.hw.descr, deadline: p.hw.deadline } };
  M.db.failMark = 9013; let r = await send(api, { at: S.at, pick }); ok(r.done.length === 2 && r.failed.length === 1 && /збій/.test(r.failed[0].why) && r.hw === 'new', 'збій в одного не зупиняє решту й потрапляє у звіт'); const V = M.db.pairs[1].visits;
  ok(V[1].mark4 === '12' && V[1].prize === '3' && V[2].mark4 === '5' && V[2].was === '2' && !V[5].was && !V[6].mark4, 'оцінки, кристали, запізнення; решту групи не зачеплено'); ok(M.db.pairs[0].theme === null && /^1\. /.test(M.db.pairs[1].theme), 'тема лише на своїй парі');
  M.db.failMark = null; const n = M.db.log.length; r = await send(api, { at: S.at, pick }); const again = M.db.log.slice(n).map((x) => x[0]); ok(r.done.length === 3 && r.same === 2 && r.hw === 'was' && again.join() === 'set-mark,set-prize', 'повтор довиставляє лише те, чого бракує: ' + again);
  p = await plan(api, { ...o, map: { '77|іван коваль': '3' } }); ok(p.rows.find((x) => x.name === 'Іван Коваль').sid === '3' && p.hw.exists && p.left === 0, 'вибір викладача запам’ятовується; наявне ДЗ видно');
  ok(await send(api, { at: S.at, pick: { ...pick, rows: [rows[0], { ...rows[1], sid: '1' }] } }).then(() => false, () => true), 'двох на одного студента не відправляє');
  r = await send(api, { at: S.at, pick: { ...pick, hw: null, rows: [{ ...rows[0], prize: 1 }, { ...rows[1], prize: 2 }] } }); ok(r.done.length === 2 && !r.failed.length, 'перерозподіл кристалів у межах ліміту');
  await M.close(); console.log(bad ? `ПОМИЛОК: ${bad}` : 'LOGBOOK ГАРАЗД'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
