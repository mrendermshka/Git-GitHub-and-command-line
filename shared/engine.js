// Рушій практики: завдання, покрокова перевірка, збереження, підказки, бали, скидання.
const fs = require('fs');
const path = require('path');
const { Shell, strip } = require('./shell');

const HINT_MS = 5 * 60e3;      // підказка — після 5 хв без просування
const SOLVE_MS = 10 * 60e3;    // розв'язок — після 10 хв
const BONUS = 3;
const ASK_N = 4, ASK_MS = 30e3; // швидкі перевірки: скільки на урок і скільки часу на відповідь
const PAUSE_MS = 75e3;         // довга пауза, після якої все введено без помилок, — привід попросити пояснити
const BOT = { name: 'Stepa Bot', email: 'stepa@gitquest.local' };
const asBot = (who = BOT) => ({ GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email });

const gradeOf = (score) => Math.max(1, Math.min(12, Math.round((score * 12) / 100)));

class Runner {
  /** dir — папка уроку в профілі студента; remote = {url, mode, ns} */
  constructor({ dir, lesson, remote, now = Date.now }) {
    Object.assign(this, { dir, lesson, now });
    this.box = path.join(dir, 'box'); this.snap = path.join(dir, 'snap'); this.file = path.join(dir, 'state.json');
    let st = null; try { st = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { try { st = JSON.parse(fs.readFileSync(this.file + '.bak', 'utf8')); } catch {} }
    if (st && (st.v !== 1 || st.tasks.length !== lesson.tasks.length)) st = null;
    this.resumed = !!st;
    this.st = st || {
      v: 1, lesson: lesson.n, cur: 0, ready: -1, remote, startedAt: now(), finishedAt: null, cwd: '/home/agent', hist: [], ran: [], lines: [], prs: [], published: null,
      tasks: lesson.tasks.map((t) => ({ done: false, steps: (t.s || []).map(() => false), hint: 0, ms: 0, stuck: 0, tries: 0, skipped: false, ratio: 1 })),
    };
    if (remote) this.st.remote = remote;
    if (!st) { fs.rmSync(this.dir, { recursive: true, force: true }); fs.mkdirSync(this.dir, { recursive: true }); }
    this.makeShell();
    this.q = Promise.resolve();
  }
  makeShell() {
    this.sh = new Shell({ root: this.box, remote: this.st.remote });
    this.sh.history = this.st.hist;
    try { const c = this.sh.resolve(this.st.cwd); if (fs.existsSync(c)) this.sh.cwd = c; } catch {}
    try { const p = this.st.prev && this.sh.resolve(this.st.prev); if (p && fs.existsSync(p)) this.sh.prev = p; } catch {}
  }
  lock(fn) { const p = this.q.then(fn, fn); this.q = p.catch(() => {}); return p; }
  persist() {
    this.st.cwd = this.sh.vabs(this.sh.cwd); this.st.prev = this.sh.prev && this.sh.vabs(this.sh.prev);
    this.st.lines = this.st.lines.slice(-300); this.st.ran = this.st.ran.slice(-200);
    const t = this.file + '.tmp';
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(t, JSON.stringify(this.st));
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    fs.renameSync(t, this.file);
  }
  get task() { return this.lesson.tasks[this.st.cur]; }
  get ts() { return this.st.tasks[this.st.cur]; }

  // ---------- контекст для перевірок і підготовки ----------
  ctx() {
    const sh = this.sh, st = this.st, H = sh.home, R = (p) => sh.resolve(p, H), self = this;
    const c = {
      url: st.remote?.url || '', st,
      cwd: sh.virt(sh.cwd),
      ex: (p) => fs.existsSync(R(p)),
      dir: (p) => fs.existsSync(R(p)) && fs.statSync(R(p)).isDirectory(),
      file: (p) => fs.existsSync(R(p)) && fs.statSync(R(p)).isFile(),
      rd: (p) => { try { return fs.readFileSync(R(p), 'utf8'); } catch { return ''; } },
      ls: (p) => { try { return fs.readdirSync(R(p)); } catch { return []; } },
      lines: (p) => c.rd(p).split('\n').filter((l) => l.trim()).length,
      ran: (re) => st.ran.some((r) => r.code === 0 && re.test(r.c)),
      tried: (re) => st.ran.some((r) => re.test(r.c)),
      g: async (dir, ...a) => { const r = await sh.git(a, { cwd: R(dir) }); return r.code ? null : r.out.trim(); },
      repo: async (dir) => { const t = await sh.repoTop(R(dir)); return !!t && path.relative(t, R(dir)) === ''; },
      count: async (dir, ref = 'HEAD') => +((await c.g(dir, 'rev-list', '--count', ref)) || 0),
      clean: async (dir) => (await c.g(dir, 'status', '--porcelain')) === '',
      branch: (dir) => c.g(dir, 'branch', '--show-current'),
      has: async (dir, f, ref = 'HEAD') => (await c.g(dir, 'cat-file', '-e', `${ref}:${f}`)) !== null,
      show: async (dir, f, ref = 'HEAD') => (await c.g(dir, 'show', `${ref}:${f}`)) || '',
      msg: async (dir, ref = 'HEAD') => (await c.g(dir, 'log', '-1', '--format=%s', ref)) || '',
      synced: async (dir, b = 'main') => { const a = await c.g(dir, 'rev-parse', b), o = await c.g(dir, 'rev-parse', 'origin/' + b); return !!a && a === o; },
      anc: async (dir, a, b = 'HEAD') => (await c.g(dir, 'merge-base', '--is-ancestor', a, b)) !== null,
      pr: (n) => st.prs[n - 1] || null,
      // ---- підготовка ----
      mk: (...p) => p.forEach((x) => fs.mkdirSync(R(x), { recursive: true })),
      w: (p, t) => { fs.mkdirSync(path.dirname(R(p)), { recursive: true }); fs.writeFileSync(R(p), t); },
      rm: (p) => fs.rmSync(R(p), { recursive: true, force: true }),
      do: async (dir, ...a) => { const r = await sh.git(a, { cwd: R(dir) }); if (r.code) throw Object.assign(new Error(`git ${a.join(' ')}: ${r.err || r.out}`), { r }); return r.out; },
      as: async (who, dir, ...a) => { const r = await sh.git(a, { cwd: R(dir), env: asBot(who) }); if (r.code) throw new Error(`git ${a.join(' ')}: ${r.err || r.out}`); return r.out; },
      commit: async (dir, msg, who) => { await c.do(dir, 'add', '-A'); const id = who || (await self.me(R(dir))); return c.as(id, dir, 'commit', '-q', '-m', msg); },
      me: async () => self.me(H),
      ensureUser: async () => { for (const [k, v] of [['user.name', st.remote?.ns || 'agent'], ['user.email', `${st.remote?.ns || 'agent'}@users.noreply.github.com`]]) if (!(await sh.git(['config', '--global', k], { cwd: H })).out.trim()) await sh.git(['config', '--global', k, v], { cwd: H }); },
      bot: async (fn) => { const d = await self.botDir(); await fn(d, { w: (p, t) => { fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true }); fs.writeFileSync(path.join(d, p), t); }, rd: (p) => fs.readFileSync(path.join(d, p), 'utf8') }); },
      botPush: async (msg, edit) => { const d = await self.botDir(); await edit({ w: (p, t) => { fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true }); fs.writeFileSync(path.join(d, p), t); }, rd: (p) => fs.readFileSync(path.join(d, p), 'utf8') }); await self.bg(d, 'add', '-A'); await self.bg(d, 'commit', '-q', '-m', msg); await self.bg(d, 'push', '-q', 'origin', 'HEAD:main'); },
      seedRemote: async (dir) => { await c.do(dir, 'push', '-q', '--force', c.url, 'HEAD:refs/heads/main'); },
    };
    return c;
  }
  async me(cwd) { const n = (await this.sh.git(['config', 'user.name'], { cwd })).out.trim() || this.st.remote?.ns || 'agent', e = (await this.sh.git(['config', 'user.email'], { cwd })).out.trim() || 'agent@users.noreply.github.com'; return { name: n, email: e }; }
  async bg(cwd, ...a) { const r = await this.sh.git(a, { cwd, env: asBot() }); if (r.code) throw Object.assign(new Error(r.err || r.out), { r }); return r.out; }
  /** Окремий клон «напарника» — свіжий стан main з віддаленого репозиторію. */
  async botDir() {
    const d = path.join(this.box, '.bot'), url = this.st.remote.url;
    if (!fs.existsSync(path.join(d, '.git'))) { fs.mkdirSync(d, { recursive: true }); await this.bg(d, 'init', '-q'); await this.bg(d, 'remote', 'add', 'origin', url); }
    await this.bg(d, 'fetch', '-q', '--prune', 'origin');
    await this.bg(d, 'checkout', '-q', '-f', '-B', 'main', 'origin/main'); await this.bg(d, 'clean', '-fdq');
    return d;
  }

  // ---------- життєвий цикл ----------
  async start() {
    return this.lock(async () => {
      if (this.st.remote?.mode === 'training' && !fs.existsSync(this.sh.trainingRemote)) { fs.mkdirSync(this.sh.trainingRemote, { recursive: true }); await this.sh.git(['init', '-q', '--bare', '-b', 'main'], { cwd: this.sh.trainingRemote }); }
      await this.prepare(); this.persist();
    });
  }
  async prepare() {
    if (this.st.finishedAt) return;
    const i = this.st.cur; if (this.st.ready >= i) return;
    const c = this.ctx();
    if (i === 0) { if (this.lesson.world) await this.lesson.world(c); this.sh.cwd = this.sh.home; }
    if (this.task.setup) await this.task.setup(c);
    if (this.task.cd) { const d = this.sh.resolve(this.task.cd, this.sh.home); if (fs.existsSync(d)) this.sh.cwd = d; }
    this.st.ran = [];
    this.saveSnap(); this.st.ready = i;
  }
  saveSnap() {
    fs.rmSync(this.snap, { recursive: true, force: true }); fs.cpSync(this.box, this.snap, { recursive: true });
    this.st.snapCwd = this.sh.vabs(this.sh.cwd); this.st.snapPrev = this.sh.prev && this.sh.vabs(this.sh.prev); this.st.snapPrs = JSON.stringify(this.st.prs);
  }
  async restore() {
    fs.rmSync(this.box, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); fs.cpSync(this.snap, this.box, { recursive: true });
    this.st.cwd = this.st.snapCwd; this.st.prev = this.st.snapPrev; this.st.prs = JSON.parse(this.st.snapPrs || '[]'); this.st.ran = []; this.makeShell();
  }
  /** Почати поточне завдання заново */
  async reset() {
    return this.lock(async () => {
      if (this.st.finishedAt || this.task.type === 'test') return this.pub();
      await this.restore(); this.ts.steps = this.ts.steps.map(() => false); this.ts.tries++;
      this.st.lines.push('\x1b[36m— завдання почато заново —\x1b[0m\n'); this.persist(); return this.pub(true);
    });
  }
  log(cwd, line, out) { this.st.lines.push(`\x1f${cwd}\x1f${line}\n${out}`); }

  async exec(line) {
    return this.lock(async () => {
      const cwd = await this.prompt(); const r = await this.sh.exec(String(line).slice(0, 2000));
      if (r.clear) this.st.lines = []; else this.log(cwd, line, r.out);
      for (const c of r.cmds) this.st.ran.push({ c: c.argv.join(' ') + (c.redir ? (c.redir.add ? ' >> ' : ' > ') + c.redir.to : ''), code: c.code });
      if (r.cmds.some((c) => c.code)) this.ts && this.ts.tries++;
      const ev = await this.evaluate(); this.persist();
      return { ...r, cmds: undefined, ...ev, ...(await this.pub(true)) };
    });
  }
  async save(p, text) {
    return this.lock(async () => {
      this.sh.save(p, text); this.st.ran.push({ c: 'nano ' + p, code: 0 });
      this.st.lines.push(`\x1b[90m[ збережено ${p} ]\x1b[0m\n`);
      const ev = await this.evaluate(); this.persist(); return { ...ev, ...(await this.pub(true)) };
    });
  }
  async prompt() { const v = this.sh.virt(this.sh.cwd); const b = await this.sh.git(['branch', '--show-current']); return v + (b.code === 0 ? ` (${b.out.trim() || 'detached'})` : ''); }

  /** Перевіряє кроки по черзі. Виконаний крок уже не «згорає». */
  async evaluate() {
    if (this.st.finishedAt || this.st.ready < this.st.cur) return {};
    const t = this.task, s = this.ts, c = this.ctx(); let stepUp = 0;
    if (t.type === 'test') return {};
    for (let i = 0; i < t.s.length; i++) {
      if (s.steps[i]) continue;
      let ok = false; try { ok = !!(await t.s[i][1](c)); } catch {}
      if (!ok) break;
      s.steps[i] = true; stepUp++; s.stuck = 0;
    }
    if (s.steps.every(Boolean)) return { stepUp, ...(await this.complete()) };
    return { stepUp };
  }
  async complete() {
    const i = this.st.cur; this.ts.done = true; this.ts.at = this.now();
    const pts = this.points(i), last = i === this.lesson.tasks.length - 1;
    const m = this.ts; m.sus = !m.hint && !m.tries && !m.fix && (m.gap || 0) >= PAUSE_MS && m.steps.length >= 2;
    this.askAfter(i);
    if (last) { this.st.finishedAt = this.now(); return { taskDone: i, pts, finished: true }; }
    this.st.cur++; let setupError = null;
    try { await this.prepare(); } catch (e) { setupError = this.why(e); }
    return { taskDone: i, pts, setupError };
  }
  // ---------- швидкі перевірки: чи розуміє студент свої команди. На бали не впливають ----------
  askAfter(i) {
    const Q = this.lesson.checks; if (!Q) return; const core = this.lesson.tasks.map((t, k) => (t.bonus || t.type ? -1 : k)).filter((k) => k >= 0), n = this.lesson.exam ? 2 : ASK_N;
    if (Array.from({ length: n }, (_, k) => core[Math.floor(((k + 1) * core.length) / (n + 1))]).includes(i)) this.st.ask = this.pickAsk();
  }
  pickAsk() {
    const Q = this.lesson.checks, seen = (this.st.asked ??= []); let free = Q.map((_, i) => i).filter((i) => !seen.includes(i)); if (!free.length) free = Q.map((_, i) => i);
    const q = free[Math.floor(Math.random() * free.length)], ord = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ord[i], ord[j]] = [ord[j], ord[i]]; }
    seen.push(q); return { q, ord, at: 0 };
  }
  /** Студент побачив запитання: час пішов. Якщо програму закрили під час відповіді — запитання буде інше */
  askOpen() { const a = this.st.ask; if (!a) return null; if (a.at) this.st.ask = this.pickAsk(); this.st.ask.at = this.now(); this.persist(); const x = this.st.ask, Q = this.lesson.checks[x.q]; return { q: Q.q, o: x.ord.map((k) => Q.o[k]), ms: ASK_MS }; }
  askAnswer(i) {
    const a = this.st.ask; if (!a || !a.at) return null; const Q = this.lesson.checks[a.q], late = this.now() - a.at > ASK_MS + 2500, ok = !late && a.ord[i] === 0;
    (this.st.know ??= []).push({ q: a.q, ok, late: late || i == null }); this.st.ask = null; this.persist(); return { ok, right: a.ord.indexOf(0), e: Q.e };
  }
  /** Як студент друкував команду: пауза перед нею та виправлення */
  typed(m) { const s = this.ts; if (!s || !m) return; s.gap = Math.max(s.gap || 0, Math.min(36e5, +m.gap || 0)); s.fix = (s.fix || 0) + (+m.fix || 0); }
  why(e) { return /resolve host|unable to access|час очікування/i.test(e.message) ? 'network' : /Authentication|could not read|interactivity|40[13]|Permission/i.test(e.message) ? 'auth' : this.sh.scrub(String(e.message)).slice(0, 300); }
  async retrySetup() { return this.lock(async () => { try { await this.prepare(); this.persist(); return { ok: true, ...(await this.pub(true)) }; } catch (e) { return { ok: false, error: this.why(e) }; } }); }

  async submitTest(ans) {
    return this.lock(async () => {
      const t = this.task; if (t?.type !== 'test' || this.st.finishedAt) return this.pub();
      const right = t.q.map((q, i) => q.a === ans[i]); this.ts.ratio = right.filter(Boolean).length / t.q.length; this.ts.right = right; this.ts.ans = ans.slice(0, t.q.length);
      const ev = await this.complete(); this.persist(); return { right, ...ev, ...(await this.pub(true)) };
    });
  }

  // ---------- Pull Request (симулятор сайту поверх справжнього git) ----------
  async prData() {
    return this.lock(async () => {
      const d = await this.botDir();
      const br = (await this.bg(d, 'for-each-ref', '--format=%(refname:strip=3)', 'refs/remotes/origin')).split('\n').map((x) => x.trim()).filter((x) => x && x !== 'main' && x !== 'HEAD');
      const branches = [];
      for (const b of br) {
        const commits = (await this.bg(d, 'log', '--format=%h%x1f%s%x1f%an', `origin/main..origin/${b}`)).split('\n').filter(Boolean).map((l) => l.split('\x1f'));
        branches.push({ b, commits, diff: strip(await this.bg(d, 'diff', `origin/main...origin/${b}`)).slice(0, 20000) });
      }
      return { branches, prs: this.st.prs, review: this.task?.pr?.review || null };
    });
  }
  async prCreate({ title, body, head }) {
    title = String(title || '').trim(); body = String(body || '').trim();
    if (title.length < 5) return { error: 'Заголовок занадто короткий: опиши зміну кількома словами' };
    if (body.length < 10) return { error: 'Опиши, що змінено і навіщо (хоча б 10 символів)' };
    const d = await this.prData(); const b = d.branches.find((x) => x.b === head);
    if (!b || !b.commits.length) return { error: 'У цій гілці немає нових комітів порівняно з main' };
    return this.lock(async () => {
      if (this.st.prs.some((p) => p.head === head && p.state === 'open')) return { error: 'Для цієї гілки PR уже відкрито' };
      this.st.prs.push({ n: this.st.prs.length + 1, title, body, head, state: 'open', review: this.task?.pr?.review || null });
      const ev = await this.evaluate(); this.persist(); return { ok: true, ...ev, ...(await this.pub(true)) };
    });
  }
  async prMerge(n) {
    return this.lock(async () => {
      const pr = this.st.prs[n - 1]; if (!pr || pr.state !== 'open') return { error: 'Цей PR уже закрито' };
      const d = await this.botDir();
      if (pr.review && this.task?.pr?.ok && !(await this.task.pr.ok({ show: async (f) => { const r = await this.sh.git(['show', `origin/${pr.head}:${f}`], { cwd: d }); return r.code ? '' : r.out; } }))) return { error: 'Рецензент ще чекає на зміни. Виправ файл у своїй гілці, зроби commit і push — PR оновиться сам.' };
      try { await this.bg(d, 'merge', '-q', '--no-ff', '-m', `Merge pull request #${n} from ${pr.head}`, `origin/${pr.head}`); } catch { await this.sh.git(['merge', '--abort'], { cwd: d }); return { error: 'Конфлікт із main: онови гілку (git merge main) і розв\'яжи конфлікт у терміналі' }; }
      await this.bg(d, 'push', '-q', 'origin', 'HEAD:main');
      pr.state = 'merged'; const ev = await this.evaluate(); this.persist(); return { ok: true, ...ev, ...(await this.pub(true)) };
    });
  }

  /** Зник інтернет або доступ: далі працюємо з локальним навчальним сервером, зберігши вже відправлене */
  async toTraining() {
    return this.lock(async () => {
      if (this.st.remote.mode === 'training') return this.pub(true);
      const url = this.st.remote.url, srv = this.sh.trainingRemote; fs.mkdirSync(srv, { recursive: true });
      await this.sh.git(['init', '-q', '--bare', '-b', 'main'], { cwd: srv });
      const dirs = [path.join(this.box, '.bot'), ...fs.readdirSync(this.sh.home).map((d) => path.join(this.sh.home, d))].filter((d) => fs.existsSync(path.join(d, '.git')));
      for (const d of dirs) if ((await this.sh.git(['config', 'remote.origin.url'], { cwd: d })).out.trim()) await this.sh.git(['push', '-q', srv, 'refs/remotes/origin/*:refs/heads/*'], { cwd: d });
      await this.sh.git(['update-ref', '-d', 'refs/heads/HEAD'], { cwd: srv });
      this.st.remote = { ...this.st.remote, url, mode: 'training' }; this.st.cwd = this.sh.vabs(this.sh.cwd); this.makeShell();
      if (this.st.ready >= this.st.cur && !this.st.finishedAt) this.saveSnap();
      this.persist(); return this.pub(true);
    });
  }

  // ---------- час, підказки, бали ----------
  tick(ms) { if (this.st.finishedAt || !this.ts) return; this.ts.ms += ms; this.ts.stuck += ms; }
  hint() { const s = this.ts; if (!s || this.st.finishedAt || (s.hint < 1 && s.stuck < HINT_MS)) return null; if (s.hint < 1) s.hint = 1; this.persist(); return this.task.h; }
  solution() { const s = this.ts; if (!s || this.lesson.exam || s.stuck < SOLVE_MS || !this.task.sol) return null; s.hint = 2; this.persist(); return this.solText(this.task); }
  solText(t) { return t.sol.map((x) => (typeof x === 'string' ? x : x.w ? `nano ${x.w}` : x.pr ? 'Pull Request → створити' : 'Pull Request → Merge')); }
  async skip() {
    const s = this.ts; if (!s || this.st.finishedAt || s.stuck < SOLVE_MS) return null;
    if (this.task.type !== 'test') {
      await this.reset(); await this.play(this.task.sol);
      if (this.st.tasks[this.st.cur] === s) await this.lock(async () => { if (!s.done) await this.complete(); });
    } else { s.ratio = 0; await this.lock(() => this.complete()); }
    s.skipped = true; this.persist(); return this.pub(true);
  }
  /** Програти еталонний розв'язок (для пропуску завдання і автотестів) */
  async play(sol) {
    const rs = [];
    for (const x of sol) {
      if (typeof x === 'string') rs.push(await this.exec(x.replace(/\{url\}/g, this.st.remote?.url || '')));
      else if (x.w) rs.push(await this.save(x.w, typeof x.c === 'function' ? x.c(this.ctx().rd(x.w)) : x.c));
      else if (x.pr) rs.push(await this.prCreate(x.pr)); else if (x.merge) rs.push(await this.prMerge(x.merge));
    }
    return rs;
  }
  points(i) {
    const t = this.lesson.tasks[i], s = this.st.tasks[i]; if (!s.done || s.skipped) return 0;
    const k = (s.hint >= 2 ? 0.4 : s.hint === 1 ? (this.lesson.exam ? 0.6 : 0.8) : 1) * s.ratio;
    if (t.bonus) return BONUS * k;
    const sum = this.lesson.tasks.reduce((a, x) => a + (x.bonus ? 0 : x.p || 1), 0); return ((t.p || 1) / sum) * 100 * k;
  }
  score() { return Math.min(100, Math.round(this.st.tasks.reduce((a, _, i) => a + this.points(i), 0))); }
  coreDone() { return this.lesson.tasks.every((t, i) => t.bonus || this.st.tasks[i].done); }
  summary() {
    const s = this.st;
    return {
      lesson: s.lesson, cur: s.cur, finished: !!s.finishedAt, core: this.coreDone(), score: this.score(), grade: gradeOf(this.score()), repo: s.remote?.url || '', mode: s.remote?.mode || '', published: s.published,
      tasks: s.tasks.map((t, i) => ({ done: t.done, skipped: t.skipped, hint: t.hint, ms: Math.round(t.ms), tries: t.tries, steps: t.steps.filter(Boolean).length, of: t.steps.length, pts: Math.round(this.points(i) * 10) / 10 })),
      know: { ok: (s.know || []).filter((x) => x.ok).length, n: (s.know || []).length }, sus: s.tasks.filter((t) => t.sus).length, ask: !!s.ask,
      goals: s.finishedAt ? [] : (this.task.s || []).map((x) => x[0]),
      stuck: this.ts && !s.finishedAt ? Math.round(this.ts.stuck) : 0,
    };
  }
  async pub(withView = false) {
    const s = this.st, t = this.task, ts = this.ts;
    return {
      ask: !!s.ask, sum: this.summary(), prompt: await this.prompt(),
      now: s.finishedAt ? null : { i: s.cur, steps: ts.steps, stuck: ts.stuck, hint: ts.hint >= 1 ? t.h : null, sol: ts.hint >= 2 ? this.solText(t) : null, ready: s.ready >= s.cur },
      ...(withView ? { view: await this.sh.view() } : {}),
    };
  }
  /** Здача: результат уроку відправляється у репозиторій студента (для уроків без власного push) */
  async publish() {
    return this.lock(async () => {
      const s = this.st, L = this.lesson; if (!s.remote || L.pushes) { s.published = 'self'; this.persist(); return { ok: true }; }
      try {
        const sm = this.summary(), rep = `# GitQuest — урок ${L.n}\n\n**${L.title}**\n\n| Завдання | Стан |\n|---|---|\n` + L.tasks.map((t, i) => `| ${t.bonus ? '★ ' : ''}${t.t} | ${sm.tasks[i].skipped ? 'пропущено' : sm.tasks[i].done ? 'виконано' : '—'} |`).join('\n') + `\n\nБали: ${sm.score}/100\n`;
        const d = path.join(this.dir, 'publish'); fs.rmSync(d, { recursive: true, force: true });
        const id = asBot({ name: s.remote.ns || 'agent', email: `${s.remote.ns || 'agent'}@users.noreply.github.com` });
        const g = async (...a) => { const r = await this.sh.git(a, { cwd: d, env: id, timeout: 90000 }); if (r.code) throw Object.assign(new Error(r.err || r.out)); };
        const src = L.publish ? this.sh.resolve(L.publish, this.sh.home) : null;
        if (src && (await this.sh.repoTop(src))) { const r = await this.sh.git(['clone', '-q', src, d], { cwd: this.dir }); if (r.code) throw new Error(r.err); fs.writeFileSync(path.join(d, 'GITQUEST.md'), rep); } else {
          fs.cpSync(this.sh.home, d, { recursive: true, filter: (f) => !['.gitconfig', '.git'].includes(path.basename(f)) }); fs.writeFileSync(path.join(d, 'README.md'), rep); await g('init', '-q');
        }
        await g('add', '-A'); await g('commit', '-q', '-m', `GitQuest: lesson ${L.n} result`); await g('push', '-q', '--force', s.remote.url, 'HEAD:refs/heads/main');
        s.published = 'ok'; this.persist(); fs.rmSync(d, { recursive: true, force: true }); return { ok: true };
      } catch (e) { s.published = 'error'; this.persist(); return { ok: false, error: this.why(e) }; }
    });
  }
}

/** Перевірка посилання на репозиторій */
function parseRepo(url) {
  let u = String(url || '').trim().replace(/^git@github\.com:/i, 'https://github.com/').replace(/^(www\.)?github\.com/i, 'https://github.com');
  const m = u.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?(?:[?#].*)?$/i);
  return m ? { owner: m[1], name: m[2], url: `https://github.com/${m[1]}/${m[2]}.git`, web: `https://github.com/${m[1]}/${m[2]}` } : null;
}

module.exports = { Runner, parseRepo, gradeOf, HINT_MS, SOLVE_MS };
