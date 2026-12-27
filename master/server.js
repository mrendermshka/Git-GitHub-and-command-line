// Сервер уроку: з'єднання студентів, стан заняття, журнал, автопозначки чеклиста. Без залежності від Electron.
const { WebSocketServer } = require('ws');
const dgram = require('dgram'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { EventEmitter } = require('events');
const { PORT, UDP, MAGIC, VERSION } = require('../shared/protocol');
const content = require('../shared/content');
const { Runner, gradeOf } = require('../shared/engine');

const ORDER = ['start', 'show', 'practice', 'quiz', 'results'];
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001a\u001c-\u001e\u007f]/g, '').slice(0, n);
const num = (v, max = 1e9) => (Number.isFinite(+v) ? Math.max(0, Math.min(max, +v)) : 0);

class LessonServer extends EventEmitter {
  constructor({ dir, port = PORT, udp = UDP }) {
    super(); Object.assign(this, { dir, port, udp }); this.socks = new Map(); this.S = null;
    fs.mkdirSync(path.join(dir, 'sessions'), { recursive: true });
    this.cfg = this.readJson('settings.json') || { teacher: '', group: '' };
  }
  readJson(f) { try { return JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')); } catch { return null; } }
  writeJson(f, d) { const p = path.join(this.dir, f); fs.writeFileSync(p + '.tmp', JSON.stringify(d)); fs.renameSync(p + '.tmp', p); }

  // ---------- мережа ----------
  listen() {
    return new Promise((res) => {
      this.wss = new WebSocketServer({ port: this.port, host: '0.0.0.0', maxPayload: 512 * 1024 });
      this.wss.on('listening', () => { this.netError = null; res(true); });
      this.wss.on('error', (e) => { this.netError = e.code === 'EADDRINUSE' ? 'Порт зайнятий: схоже, програму викладача вже запущено' : e.message; this.touch(); res(false); });
      this.wss.on('connection', (ws) => this.onSock(ws));
      this.beat = setInterval(() => { for (const ws of this.wss.clients) { if (ws.dead) { ws.terminate(); continue; } ws.dead = true; try { ws.ping(); } catch {} } }, 5000);
      this.sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.sock.on('message', (m, r) => { if (m.toString() !== MAGIC || !this.S || this.S.ended) return; const L = content.get(this.S.lesson); this.sock.send(JSON.stringify({ gq: VERSION, teacher: this.S.teacher, group: this.S.group, lesson: L.n, title: L.title, port: this.port }), r.port, r.address, () => {}); });
      this.sock.on('error', () => {}); this.sock.bind(this.udp, '0.0.0.0');
    });
  }
  async close() { clearInterval(this.beat); clearTimeout(this.st); this.flush(); try { this.sock.close(); } catch {} for (const c of this.wss?.clients || []) c.terminate(); await new Promise((r) => (this.wss ? this.wss.close(r) : r())); }
  addresses() {
    const o = []; for (const [name, l] of Object.entries(os.networkInterfaces())) for (const a of l) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) o.push({ name, ip: a.address, radmin: a.address.startsWith('26.') || /radmin/i.test(name), virtual: /virtualbox|vmware|vethernet|hyper-v|wsl/i.test(name) || a.address.startsWith('192.168.56.') });
    return o.sort((a, b) => b.radmin - a.radmin || a.virtual - b.virtual);
  }

  // ---------- заняття ----------
  sessions() { return fs.readdirSync(path.join(this.dir, 'sessions')).filter((f) => f.endsWith('.json')).map((f) => this.readJson('sessions/' + f)).filter(Boolean).sort((a, b) => b.at - a.at); }
  overview() {
    const all = this.sessions(), cur = all.find((s) => !s.ended && Date.now() - s.at < 12 * 3600e3);
    return { cfg: this.cfg, resume: cur ? { id: cur.id, lesson: cur.lesson, group: cur.group, phase: cur.phase, n: Object.keys(cur.students).length } : null, journal: all.map((s) => ({ id: s.id, lesson: s.lesson, group: s.group, at: s.at, ended: !!s.ended, students: Object.values(s.students).map((x) => ({ name: x.name, score: x.sum?.score ?? 0, grade: x.grade ?? null, late: x.late, core: !!x.sum?.core, star: x.star, repo: x.sum?.repo || '' })) })) };
  }
  roster(group, except) { const m = new Map(); for (const s of this.sessions()) if (s.group === group && s.id !== except) for (const x of Object.values(s.students)) if (!m.has(x.key)) m.set(x.key, x.name); return m; }
  /** Зворотний зв'язок за попередній урок: типові труднощі та кращі роботи */
  feedback(group, lesson) {
    const s = this.sessions().find((x) => x.group === group && x.lesson === lesson - 1 && Object.keys(x.students).length); if (!s) return null;
    const L = content.get(s.lesson), st = Object.values(s.students).filter((x) => x.sum); if (!st.length) return null;
    const hard = L.tasks.map((t, i) => { const r = st.map((x) => x.sum.tasks[i]).filter(Boolean); return { i, t: t.t, bonus: t.bonus, hints: r.filter((x) => x.hint).length, undone: r.filter((x) => !x.done).length, min: Math.round(r.reduce((a, x) => a + x.ms, 0) / Math.max(1, r.length) / 6000) / 10 }; }).filter((x) => !x.bonus).sort((a, b) => b.hints + b.undone - (a.hints + a.undone) || b.min - a.min).slice(0, 3);
    return { lesson: s.lesson, title: L.title, hw: L.hw, hard, n: st.length, avg: Math.round(st.reduce((a, x) => a + x.sum.score, 0) / st.length), best: st.sort((a, b) => b.sum.score - a.sum.score || sumMs(a) - sumMs(b)).slice(0, 3).map((x) => ({ name: x.name, score: x.sum.score, repo: x.sum.repo })) };
  }
  open({ lesson, group, teacher, planned }) {
    lesson = Math.min(8, Math.max(1, lesson | 0)); group = str(group, 40).trim() || 'Група'; teacher = str(teacher, 60).trim() || 'Викладач';
    if (this.S && !this.S.ended) this.finish();
    Object.assign(this.cfg, { group, teacher }); this.writeJson('settings.json', this.cfg);
    const now = Date.now();
    this.S = { id: `${new Date(now).toISOString().slice(0, 10)}-${lesson}-${crypto.randomBytes(3).toString('hex')}`, at: now, planned: planned || now, group, teacher, lesson, phase: 'start', phaseAt: now, extra: 0, spent: {}, slide: 0, seen: [0], polls: {}, reveal: {}, quiz: {}, students: {}, checks: {}, showcase: null, demo: null, breakEnds: 0, ended: 0, opened: [], helped: 0 };
    this.S.absent = [...this.roster(group, this.S.id)].map(([key, name]) => ({ key, name }));
    this.S.fb = this.feedback(group, lesson);
    if (Math.abs(now - this.S.planned) <= 5 * 60e3 || now < this.S.planned) this.S.checks.ontime = true;
    this.reattach(); this.touch(); return true;
  }
  resume(id) { const s = this.readJson(`sessions/${path.basename(String(id))}.json`); if (!s) return false; this.S = s; for (const x of Object.values(s.students)) x.online = false; if (s.demo) s.demo = null; this.reattach(); this.touch(); return true; }
  reattach() { for (const [ws, h] of [...this.socks]) this.hello(ws, h.hello); }
  finish() { const S = this.S; if (!S) return; this.mark(); S.spent[S.phase] = (S.spent[S.phase] || 0) + Date.now() - S.phaseAt; S.ended = Date.now(); S.phase = 'end'; this.touch(); this.flush(); }
  leave() { if (this.S && !this.S.ended) this.finish(); this.S = null; this.emit('change'); }

  setPhase(p) {
    const S = this.S; if (!S || !ORDER.includes(p) || S.phase === p) return;
    const now = Date.now(); S.spent[S.phase] = (S.spent[S.phase] || 0) + now - S.phaseAt; S.phase = p; S.phaseAt = now; S.extra = 0; S.breakEnds = 0;
    if (p === 'show') S.checks.screen = true;
    if (p === 'practice') { S.checks.min = now - S.at <= 32 * 60e3; this.lockDemo?.(); }
    if (p === 'quiz') S.checks.reflect = true;
    if (p === 'results') { S.checks.announce = true; for (const x of Object.values(S.students)) if (x.grade == null && x.sum) x.proposed = x.sum.grade; }
    this.mark(); this.touch();
  }
  addTime(min) { if (this.S) { this.S.extra += min * 60e3; this.touch(); } }
  startBreak(min = content.PLAN.breakMin) { this.S.breakEnds = Date.now() + min * 60e3; this.touch(); }
  stopBreak() { this.S.breakEnds = 0; this.touch(); }
  setSlide(i) { const S = this.S, n = content.get(S.lesson).slides.length; S.slide = Math.max(0, Math.min(n - 1, i | 0)); if (!S.seen.includes(S.slide)) S.seen.push(S.slide); this.mark(); this.touch(); }
  revealPoll() { this.S.reveal[this.S.slide] = true; this.mark(); this.touch(); }
  check(id, v) { this.S.checks[id] = !!v; this.touch(); }
  attendance() { this.S.att = Date.now(); this.S.checks.att = Date.now() - this.S.at <= 15 * 60e3; this.touch(); }
  show(o) { this.S.showcase = o ? { name: str(o.name, 60), text: str(o.text, 200), repo: str(o.repo, 200) } : null; if (o) this.S.checks.best = true; this.touch(); }
  viewed(id) { const S = this.S; if (!S.opened.includes(id)) S.opened.push(id); this.mark(); this.touch(); }
  handDone(id) { const x = this.S.students[id]; if (x) { if (x.hand) this.S.helped++; x.hand = 0; this.sendTo(id, { t: 'hand', on: false }); this.mark(); this.touch(); } }
  message(id, text) { this.sendTo(id, { t: 'msg', text: str(text, 300) }); }
  allowTraining(id, v = true) { const x = this.S.students[id]; if (x) { x.trainingOk = v; x.askTraining = false; this.touch(); } }
  allowTrainingAll(v) { this.S.trainingAll = !!v; this.touch(); }
  setGrade(id, g) { const x = this.S.students[id]; if (!x) return; if ('grade' in g) x.draft = Math.max(1, Math.min(12, g.grade | 0)); if ('comment' in g) x.comment = str(g.comment, 200); if ('star' in g) x.star = !!g.star; this.touch(); }
  sendGrades(ids) { for (const id of ids || Object.keys(this.S.students)) { const x = this.S.students[id]; if (x) { x.grade = x.draft ?? x.sum?.grade ?? 1; x.gradedAt = Date.now(); } } this.touch(); }
  /** Виставлено в LogBook: запам'ятовуємо хто є хто, показуємо ті самі оцінки студентам */
  lbDone(S, pick, r) {
    this.cfg.lbMap ??= {}; for (const x of r.done) { this.cfg.lbMap[`${pick.city}:${pick.gid}|${x.key}`] = String(x.sid); const s = S.students[x.id]; if (s) { s.lb = { mark: x.mark, prize: x.prize }; s.draft = x.mark; } }
    this.writeJson('settings.json', this.cfg); S.lb = { at: Date.now(), city: pick.city, lenta: pick.lenta, group: pick.group, hw: !!r.hw || !!S.lb?.hw, failed: r.failed.length }; if (r.done.length && !r.failed.length) S.checks.grades = S.checks.late = true; if (r.hw) S.checks.hwup = true; if (this.S === S) this.sendGrades(r.done.map((x) => x.id));
  }
  lbUsed(v) { if (!!this.cfg.lbUsed !== v) { this.cfg.lbUsed = v; this.writeJson('settings.json', this.cfg); } }
  removeStudent(id) { const x = this.S.students[id]; if (x && !x.online) { delete this.S.students[id]; this.touch(); } }
  /** Автоматичні позначки чеклиста (викладач може змінити вручну) */
  mark() {
    const S = this.S, C = S.checks, L = content.get(S.lesson), st = Object.values(S.students), on = (id, v) => { if (v && C[id] === undefined) C[id] = true; };
    const polls = Object.entries(S.polls).filter(([, v]) => Object.keys(v).length); on('why', S.seen.includes(2)); on('proj', S.seen.includes(L.slides.length - 1)); on('pres', S.seen.length >= 3); on('dialog', polls.length >= 2);
    on('active', polls.length >= 2 && st.length && polls.every(([, v]) => Object.keys(v).length >= st.length * 0.8)); on('inter', L.slides.some((s, i) => s.k === 'talk' && S.seen.includes(i)));
    on('track', S.phase !== 'start' && st.length && S.opened.length >= st.length / 2); on('share', st.length && S.opened.length >= st.length / 2); on('done', st.length && st.every((x) => x.sum?.core));
  }

  // ---------- демонстрація викладача ----------
  async demo(cmd, arg) {
    const S = this.S, L = content.get(S.lesson), D = L.slides.find((s) => s.k === 'demo'); if (!D || this.demoBusy) return;
    this.demoBusy = true;
    try {
      if (!this.dr || this.dr.key !== S.id || cmd === 'reset') {
        const dir = path.join(this.dir, 'demo'); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        const r = new Runner({ dir, lesson: { n: 0, tasks: [{ t: '', s: [['', () => false]], sol: [], setup: D.setup }] }, remote: { url: 'https://github.com/nova-studio/nova.git', mode: 'training', ns: 'teacher' } });
        await r.start(); this.dr = { r, key: S.id }; S.demo = { step: 0, say: '', lines: [], view: await r.sh.view(), prompt: await r.prompt() };
      }
      const r = this.dr.r; let q = null;
      if (cmd === 'next') { const x = D.script[S.demo.step]; if (x) { S.demo.step++; S.demo.say = x.say; if (x.w) { r.log(await r.prompt(), x.c, ''); q = await r.save(x.w, x.t); } else q = await r.exec(x.c); } }
      if (cmd === 'cmd' && String(arg).trim()) q = await r.exec(String(arg));
      if (cmd === 'save' && arg) q = await r.save(str(arg.path, 200), str(arg.text, 20000));
      if (q) { S.demo.view = q.view; S.demo.prompt = q.prompt; } S.demo.lines = r.st.lines.slice(-80);
      this.touch(); return { edit: q?.edit };
    } catch (e) { return { error: e.message }; } finally { this.demoBusy = false; }
  }

  // ---------- студенти ----------
  onSock(ws) {
    ws.on('pong', () => (ws.dead = false)); ws.on('error', () => {});
    ws.on('message', (raw) => { ws.dead = false; let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return; try { this.onMsg(ws, m); } catch (e) { this.emit('warn', e); } });
    ws.on('close', () => { const h = this.socks.get(ws); this.socks.delete(ws); const x = h && this.S?.students[h.id]; if (x && ![...this.socks.values()].some((y) => y.id === h.id)) { x.online = false; x.leftAt = Date.now(); if (this.S.phase === 'practice') x.exits = (x.exits || 0) + 1; this.touch(); } });
  }
  hello(ws, m) {
    const id = str(m.id, 64), name = str(m.name, 60).trim(); if (!id || !name) return;
    this.socks.set(ws, { id, hello: m }); const S = this.S; if (!S || S.ended) return this.push(ws, { t: 'wait' });
    for (const [o, h] of this.socks) if (o !== ws && h.id === id) { this.push(o, { t: 'kicked' }); this.socks.delete(o); o.close(); }
    const key = norm(name); let x = S.students[id];
    if (!x) { const now = Date.now(); x = S.students[id] = { id, key, name, joinedAt: now, late: now - Math.max(S.at, S.planned) > 5 * 60e3, term: [], hand: 0, blur: 0, exits: 0, sum: null }; S.absent = S.absent.filter((a) => a.key !== key); }
    x.name = name; x.key = key; x.online = true; this.touch();
  }
  onMsg(ws, m) {
    if (m.t === 'hello') return this.hello(ws, m);
    const h = this.socks.get(ws), S = this.S, x = h && S?.students[h.id]; if (!x || S.ended) return;
    switch (m.t) {
      case 'poll': { const i = num(m.i, 50) | 0, s = content.get(S.lesson).slides[i]; if (s?.k === 'poll' && !S.reveal[i] && m.a >= 0 && m.a < s.o.length) (S.polls[i] ??= {})[x.id] = m.a | 0; break; }
      case 'quiz': S.quiz[x.id] = (Array.isArray(m.a) ? m.a : []).slice(0, 10).map((v) => (v == null ? null : v | 0)); if (m.text) x.reflect = str(m.text, 400); break;
      case 'sum': if (m.s && m.s.lesson === S.lesson && Array.isArray(m.s.tasks)) { const L = content.get(S.lesson); x.sum = { lesson: S.lesson, cur: num(m.s.cur, 30), finished: !!m.s.finished, core: !!m.s.core, score: num(m.s.score, 100), grade: gradeOf(num(m.s.score, 100)), repo: /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(m.s.repo) ? m.s.repo : '', mode: str(m.s.mode, 10), published: str(m.s.published, 10), stuck: num(m.s.stuck), know: { ok: num(m.s.know?.ok, 9), n: num(m.s.know?.n, 9) }, sus: num(m.s.sus, 30), ask: !!m.s.ask, goals: (Array.isArray(m.s.goals) ? m.s.goals : []).slice(0, 20).map((g) => str(g, 300)), tasks: m.s.tasks.slice(0, L.tasks.length).map((t) => ({ done: !!t.done, skipped: !!t.skipped, hint: num(t.hint, 2), ms: num(t.ms), tries: num(t.tries, 9999), steps: num(t.steps, 20), of: num(t.of, 20) })) }; } break;
      case 'term': x.term = [...x.term, str(m.x, 6000)].slice(-60); x.lastAt = Date.now(); break;
      case 'hand': x.hand = m.on ? x.hand || Date.now() : 0; break;
      case 'blur': x.blur++; break;
      case 'stage': x.stage = str(m.s, 20); break;
      case 'training': x.askTraining = true; x.trainWhy = str(m.why, 120); break;
      default: return;
    }
    this.mark(); this.touch(m.t === 'term');
  }
  push(ws, o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }
  sendTo(id, o) { for (const [ws, h] of this.socks) if (h.id === id) this.push(ws, o); }
  stateFor(x) {
    const S = this.S, L = content.get(S.lesson), s = L.slides[S.slide], pl = content.PLAN.phases[S.phase];
    const o = { t: 'state', now: Date.now(), sid: S.id, teacher: S.teacher, group: S.group, lesson: S.lesson, phase: S.phase, phaseAt: S.phaseAt, endsAt: pl ? S.phaseAt + pl * 60e3 + S.extra : 0, breakEnds: S.breakEnds, slide: S.slide, reveal: !!S.reveal[S.slide], names: Object.values(S.students).filter((y) => y.online).map((y) => y.name), showcase: S.showcase, you: { poll: S.polls[S.slide]?.[x.id] ?? null, quiz: S.quiz[x.id] || null, hand: !!x.hand, training: !!(x.trainingOk || S.trainingAll), grade: x.gradedAt ? x.grade : null, comment: x.gradedAt ? x.comment || '' : '', star: !!(x.gradedAt && x.star) } };
    if (S.phase === 'show' && s.k === 'poll') { const v = Object.values(S.polls[S.slide] || {}); o.votes = v.length; if (o.reveal) o.counts = s.o.map((_, i) => v.filter((a) => a === i).length); }
    if (S.phase === 'show' && s.k === 'demo' && S.demo) o.demo = S.demo;
    return o;
  }
  touch(quiet) {
    if (!this.pt) this.pt = setTimeout(() => { this.pt = null; if (!quiet || this.loud) { this.loud = false; if (this.S) for (const [ws, h] of this.socks) { const x = this.S.students[h.id]; if (x) this.push(ws, this.stateFor(x)); } } this.emit('change'); }, 80);
    if (!quiet) this.loud = true;
    if (!this.st) this.st = setTimeout(() => { this.st = null; this.flush(); }, 1000);
  }
  flush() { if (this.S) try { this.writeJson(`sessions/${this.S.id}.json`, { ...this.S, demo: null }); } catch (e) { this.emit('warn', e); } }
  csv(id) {
    const s = id === this.S?.id ? this.S : this.readJson(`sessions/${path.basename(id)}.json`); if (!s) return '';
    const q = (v) => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const rows = [['Студент', 'Урок', 'Група', 'Дата', 'Запізнення', 'Виконано', 'Бали', 'Пропонована', 'Оцінка', 'Підказок', 'Швидкі перевірки', 'Хвилин', 'Активність', 'Коментар', 'Репозиторій']];
    for (const x of Object.values(s.students)) rows.push([x.name, s.lesson, s.group, new Date(s.at).toLocaleDateString('uk-UA'), x.late ? 'так' : '', x.sum ? `${x.sum.tasks.filter((t) => t.done).length} із ${x.sum.tasks.length}` : '0', x.sum?.score ?? 0, x.sum?.grade ?? '', x.grade ?? '', x.sum?.tasks.filter((t) => t.hint).length ?? 0, x.sum?.know?.n ? `${x.sum.know.ok} із ${x.sum.know.n}` : '', Math.round(sumMs(x) / 60e3), x.star ? 'так' : '', x.comment || '', x.sum?.repo || '']);
    return '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\r\n');
  }
}
const sumMs = (x) => (x.sum?.tasks || []).reduce((a, t) => a + t.ms, 0);
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
module.exports = { LessonServer, ORDER };
