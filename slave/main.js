// Slave — програма студента.
const { app, BrowserWindow, ipcMain, Menu, shell, dialog } = require('electron');
const fs = require('fs'), path = require('path'), dgram = require('dgram'), os = require('os'), crypto = require('crypto');
const WebSocket = require('ws');
const { PORT, UDP, MAGIC, VERSION } = require('../shared/protocol');
const content = require('../shared/content');
const { Runner, parseRepo } = require('../shared/engine');
const { Shell } = require('../shared/shell');

const WINDOWED = process.env.GQ_WINDOWED === '1'; // лише для розробки й тестів
if (process.env.GQ_DATA) app.setPath('userData', path.resolve(process.env.GQ_DATA));
else app.setPath('userData', path.join(app.getPath('appData'), 'GitQuest Student'));
const DATA = app.getPath('userData');
if (!process.env.GQ_DATA && !app.requestSingleInstanceLock()) app.quit();

let win, ws, quitting = false, kiosk = false, runner = null, starting = null, retry, linkBusy = false;
const cfgFile = path.join(DATA, 'student.json');
let cfg = { name: '', host: '', profiles: {} }; try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')) }; } catch {}
const saveCfg = () => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(cfgFile, JSON.stringify(cfg)); };
const S = { conn: 'off', name: cfg.name, host: cfg.host, found: [], srv: null, wait: false, prac: null, stage: '', repo: null, err: '' };

const emit = () => { if (win && !win.isDestroyed()) win.webContents.send('st', { ...S, vn: S.srv && S.name ? uid().id + S.srv.lesson : '', kiosk, skew: S.skew || 0 }); };
const send = (o) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
const pkey = () => S.name.toLowerCase().replace(/\s+/g, ' ').trim();
const uid = () => (cfg.profiles[pkey()] ??= { id: crypto.randomUUID(), repos: {} });
const lessonDir = (n) => path.join(DATA, 'profiles', uid().id, 'lesson-' + n);
const saved = (n) => { try { return JSON.parse(fs.readFileSync(path.join(lessonDir(n), 'state.json'), 'utf8')); } catch { return null; } };

// ---------- зв'язок ----------
function connect(host) {
  clearTimeout(retry); if (ws) { ws.removeAllListeners(); ws.on('error', () => {}); ws.terminate(); }
  S.host = host; S.conn = 'try'; emit();
  const [h, p] = host.split(':'); const w = (ws = new WebSocket(`ws://${h}:${p || PORT}`, { handshakeTimeout: 5000 }));
  let alive = Date.now(); const watch = setInterval(() => { if (w.readyState === 1 && Date.now() - alive > 16000) w.terminate(); }, 4000);
  w.on('ping', () => (alive = Date.now()));
  w.on('open', () => { S.conn = 'on'; S.err = ''; cfg.name = S.name; cfg.host = host; send({ t: 'hello', v: VERSION, id: uid().id, name: S.name }); saveCfg(); emit(); if (runner) pushSum(); });
  w.on('message', (raw) => { alive = Date.now(); let m; try { m = JSON.parse(raw); } catch { return; } onMsg(m); });
  w.on('error', (e) => { S.err = /ECONNREFUSED/.test(e.message) ? 'За цією адресою програма викладача не відповідає. Перевір адресу та чи запущено урок' : /ENOTFOUND|EINVAL/.test(e.message) ? 'Неправильна адреса' : 'Немає зв’язку з викладачем. Перевір, чи увімкнено Radmin VPN'; });
  w.on('close', () => { clearInterval(watch); if (ws !== w) return; if (S.conn !== 'kicked') { S.conn = 'lost'; retry = setTimeout(() => connect(host), 2000); } emit(); });
}
function onMsg(m) {
  if (m.t === 'wait') { S.wait = true; if (!runner || !kiosk) S.srv = null; }
  if (m.t === 'state') { S.wait = false; S.skew = m.now - Date.now(); const old = S.srv; S.srv = m; if (old && old.sid !== m.sid) { runner = null; S.prac = null; S.stage = ''; } sync(); }
  if (m.t === 'msg') { win.webContents.send('st', { msg: m.text }); return; }
  if (m.t === 'kicked') { S.conn = 'kicked'; ws.close(); }
  emit();
}
function discover() {
  const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  s.on('error', () => {}); s.on('message', (b, r) => { try { const m = JSON.parse(b); if (!m.gq) return; const host = r.address + (m.port !== PORT ? ':' + m.port : ''); const f = S.found.find((x) => x.host === host); const it = { host, teacher: String(m.teacher).slice(0, 60), group: String(m.group).slice(0, 40), lesson: m.lesson | 0, title: String(m.title).slice(0, 80), at: Date.now() }; f ? Object.assign(f, it) : S.found.push(it); emit(); } catch {} });
  s.bind(() => { try { s.setBroadcast(true); } catch {} const ask = () => { if (S.conn === 'on') return; const n = S.found.length; S.found = S.found.filter((x) => Date.now() - x.at < 9000); if (n !== S.found.length) emit(); for (const a of ['127.0.0.1', '255.255.255.255', ...bcasts()]) s.send(MAGIC, UDP, a, () => {}); }; ask(); setInterval(ask, 2500); });
}
const bcasts = () => Object.values(os.networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal).map((a) => { const ip = a.address.split('.'), m = a.netmask.split('.'); return ip.map((x, i) => (+x & +m[i]) | (~+m[i] & 255)).join('.'); });

// ---------- практика ----------
function setKiosk(on) {
  if (on === kiosk) return; kiosk = on; if (WINDOWED || !win) return;
  if (on) { win.setKiosk(true); win.setAlwaysOnTop(true, 'screen-saver'); win.focus(); } else { win.setAlwaysOnTop(false); win.setKiosk(false); win.maximize(); }
}
const pushSum = () => runner && send({ t: 'sum', s: runner.summary() });
/** Приводить програму у відповідність до етапу, який обрав викладач */
async function sync() {
  const v = S.srv; if (!v) return; const L = v.lesson, rep = uid().repos[L]; S.repo = rep && rep.sid === v.sid ? rep : null;
  if (v.phase === 'practice') {
    if (!runner && !starting) {
      const st = saved(L);
      if (st && uid().last?.[L] !== v.sid) S.stage = 'choice';
      else if (st) return begin(st.remote);
      else if (S.repo) return begin(S.repo);
      else S.stage = 'repo';
    } else if (runner && !linkBusy) S.stage = 'work';
    send({ t: 'stage', s: S.stage }); setKiosk(S.stage === 'work' && !v.breakEnds);
  } else {
    setKiosk(false); S.stage = '';
    if (!runner && ['quiz', 'results', 'end'].includes(v.phase) && saved(L) && uid().last?.[L] === v.sid && !starting) { runner = mk(L); S.prac = await runner.pub(true); S.lines = runner.st.lines; pushSum(); emit(); }
    if (runner && ['quiz', 'results', 'end'].includes(v.phase) && !runner.st.published && !runner.publishing) publish();
  }
}
const mine = (n) => content.vary(n, uid().id); // у кожного студента свої назви файлів і гілок
const mk = (n, remote) => new Runner({ dir: lessonDir(n), lesson: mine(n), remote });
async function begin(remote) {
  const v = S.srv, n = v.lesson; if (starting) return starting;
  S.stage = 'load'; emit();
  starting = (async () => {
    try {
      const u = uid(); (u.last ??= {})[n] = v.sid; if (S.name) saveCfg();
      const r = mk(n, remote); S.resumed = r.resumed; let e = null; try { await r.start(); } catch (x) { e = r.why(x); r.persist(); }
      runner = r; S.prac = await r.pub(true); S.lines = r.st.lines; S.setupError = e; S.stage = 'work';
    } catch (e) { S.stage = 'repo'; S.err = 'Не вдалося підготувати завдання: ' + e.message; }
  })();
  await starting; starting = null; pushSum(); await sync(); emit();
}
async function publish() { runner.publishing = true; S.pub = 'run'; emit(); const r = await runner.publish(); runner.publishing = false; S.pub = r.ok ? 'ok' : r.error; pushSum(); emit(); }
let tk = 0; setInterval(() => { if (runner && S.stage === 'work' && S.srv?.phase === 'practice' && !S.srv.breakEnds && !linkBusy) { runner.tick(1000); tk++; if (tk % 10 === 0) { runner.lock(async () => runner && runner.persist()); pushSum(); } } }, 1000);
function after(r, term = true) {
  if (!r || !r.sum) return r; S.prac = { ask: r.ask, sum: r.sum, prompt: r.prompt, now: r.now, view: r.view || S.prac?.view }; S.lines = runner.st.lines; if (r.setupError) S.setupError = r.setupError;
  pushSum(); if (term) send({ t: 'term', x: runner.st.lines[runner.st.lines.length - 1] || '' }); if (r.finished && !runner.st.published) publish(); emit(); return { ...r, view: undefined };
}

// ---------- репозиторій ----------
async function checkAccess(remote) {
  const root = path.join(DATA, 'link-' + crypto.randomBytes(3).toString('hex')); const sh = new Shell({ root, remote });
  try {
    await sh.git(['init', '-q'], { cwd: sh.home }); await sh.git(['-c', 'user.name=gitquest', '-c', 'user.email=check@gitquest.local', 'commit', '-q', '--allow-empty', '-m', 'check'], { cwd: sh.home });
    const p = await sh.git(['push', '--dry-run', remote.url, 'HEAD:refs/heads/gitquest-check'], { cwd: sh.home, interactive: true, timeout: 240000 });
    if (p.code) { const e = p.err; return { error: /not found/i.test(e) ? 'GitHub не бачить такого репозиторію. Перевір адресу й те, яким акаунтом ти увійшов' : /403|denied/i.test(e) ? 'Ти увійшов іншим акаунтом, він не має доступу до цього репозиторію' : /resolve host|unable to access/i.test(e) ? 'Немає зв’язку з GitHub. Перевір інтернет' : /час очікування/.test(e) ? 'Вхід тривав задовго. Спробуй ще раз' : 'Вхід у GitHub не завершено. Спробуй ще раз' }; }
    const l = await sh.git(['ls-remote', '--heads', remote.url], { cwd: sh.home }); return { ok: true, empty: !l.out.trim() };
  } finally { fs.rm(root, { recursive: true, force: true, maxRetries: 5 }, () => {}); }
}
const api = {
  init: () => ({ lessons: content.lessons.map(content.pub), plan: content.PLAN, checklist: null }),
  hello: () => { emit(); if (cfg.name && cfg.host && process.env.GQ_AUTOJOIN) api.join(cfg.name, cfg.host); },
  join: (name, host) => { name = String(name).replace(/\s+/g, ' ').trim().slice(0, 60); host = String(host).trim().replace(/^\w+:\/\//, '').replace(/\/.*$/, ''); if (name.length < 2) return { error: 'Напиши ім’я та прізвище' }; if (!/^[\w.-]+(:\d+)?$/.test(host)) return { error: 'Введи адресу з екрана викладача, наприклад 26.10.20.30' }; if (runner && pkey() !== name.toLowerCase()) { runner = null; S.prac = null; } S.name = name; S.err = ''; connect(host); return { ok: true }; },
  leave: () => { clearTimeout(retry); if (ws) { const w = ws; ws = null; w.close(); } S.conn = 'off'; S.srv = null; runner = null; S.prac = null; S.stage = ''; setKiosk(false); emit(); },
  poll: (i, a) => send({ t: 'poll', i, a }), quiz: (a, text) => send({ t: 'quiz', a, text }), hand: (on) => send({ t: 'hand', on }), training: (why) => send({ t: 'training', why }),
  openNew: () => shell.openExternal(`https://github.com/new?name=gitquest-${S.srv?.lesson || 1}&visibility=public`), openRepo: () => { const u = runner?.st.remote?.url || S.repo?.url; if (u) shell.openExternal(u.replace(/\.git$/, '')); }, openSignup: () => shell.openExternal('https://github.com/signup'),
  link: async (url) => {
    if (linkBusy) return { error: 'Перевірка вже триває' }; const p = parseRepo(url); if (!p) return { error: 'Адреса має вигляд https://github.com/нік/назва' };
    const n = S.srv.lesson, remote = { url: p.url, mode: 'github', ns: p.owner }; linkBusy = true;
    try { const r = await checkAccess(remote); if (r.error) return r; if (!r.empty) return { error: 'У цьому репозиторії вже щось є. Створи новий, порожній: без README, .gitignore і ліцензії' }; uid().repos[n] = { ...remote, sid: S.srv.sid }; saveCfg(); } catch (e) { return { error: e.message }; } finally { linkBusy = false; }
    await sync(); emit(); return { ok: true };
  },
  useTraining: async () => {
    if (!S.srv?.you.training) return { error: 'Спершу викладач має дозволити навчальний режим' };
    if (runner) { S.setupError = null; after({ ...(await runner.toTraining()) }); const r = await runner.retrySetup(); if (!r.ok) S.setupError = r.error; else after(r); emit(); return { ok: true }; }
    const nick = 'agent-' + uid().id.slice(0, 4), n = S.srv.lesson; uid().repos[n] = { url: `https://github.com/${nick}/gitquest-${n}.git`, mode: 'training', ns: nick, sid: S.srv.sid }; saveCfg(); await sync(); emit(); return { ok: true };
  },
  relogin: async () => { if (!runner || linkBusy) return; linkBusy = true; setKiosk(false); try { const r = await checkAccess(runner.st.remote); if (r.ok && S.setupError) { const q = await runner.retrySetup(); S.setupError = q.ok ? null : q.error; if (q.ok) after(q); } return r; } finally { linkBusy = false; await sync(); emit(); } },
  retrySetup: async () => { const q = await runner.retrySetup(); S.setupError = q.ok ? null : q.error; if (q.ok) after(q); emit(); return q; },
  republish: () => { if (runner && !runner.publishing) { runner.st.published = null; publish(); } },
  logout: async () => { const rm = runner?.st.remote || S.repo; if (!rm || rm.mode !== 'github') return { ok: true }; const sh = new Shell({ root: path.join(DATA, 'link-out'), remote: rm }); const r = await sh.git(['credential-manager', 'github', 'logout', rm.ns], { cwd: sh.home, timeout: 20000 }); await sh.git(['credential-manager', 'erase'], { cwd: sh.home, timeout: 20000, input: 'protocol=https\nhost=github.com\n\n' }); fs.rm(sh.root, { recursive: true, force: true }, () => {}); return { ok: true, note: r.code }; },
  resumeOld: () => begin(saved(S.srv.lesson).remote),
  startOver: async () => { const n = S.srv.lesson; fs.rmSync(lessonDir(n), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); await sync(); emit(); },
  lesson: () => content.pub(mine(S.srv?.lesson || 1)),
  askOpen: () => runner?.askOpen(), askAnswer: async (i) => { const r = runner?.askAnswer(i); after(await runner.pub(), false); return r; },
  exec: async (l, m) => { if (runner.st.ask) return null; runner.typed(m); return after(await runner.exec(l)); }, save: async (p, t) => after(await runner.save(p, String(t).slice(0, 50000))), complete: (l) => runner.sh.complete(l), history: () => runner.st.hist.slice(-100),
  hint: async () => { const h = runner.hint(); after(await runner.pub(), false); return h; }, solution: async () => { const h = runner.solution(); after(await runner.pub(), false); return h; }, reset: async () => after(await runner.reset()), skip: async () => after(await runner.skip()),
  test: async (a) => after(await runner.submitTest(Array.isArray(a) ? a : [])),
  prData: async () => { try { return await runner.prData(); } catch (e) { return { error: runner.why(e) }; } }, prCreate: async (o) => { try { return after(await runner.prCreate(o)); } catch (e) { return { error: runner.why(e) }; } }, prMerge: async (n) => { try { return after(await runner.prMerge(n)); } catch (e) { return { error: runner.why(e) }; } },
  certificate: async () => { const r = await dialog.showSaveDialog(win, { defaultPath: 'GitQuest сертифікат.png', filters: [{ name: 'PNG', extensions: ['png'] }] }); if (r.canceled) return; const box = await win.webContents.executeJavaScript('(()=>{const r=document.getElementById("cert").getBoundingClientRect();return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}})()'); fs.writeFileSync(r.filePath, (await win.webContents.capturePage(box)).toPNG()); return { ok: true }; },
  quit: () => { if (runner) try { runner.persist(); } catch {} quitting = true; app.quit(); },
};
ipcMain.handle('call', async (_, name, ...a) => { if (!Object.hasOwn(api, name)) throw new Error('unknown'); return api[name](...a); });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1366, height: 800, minWidth: 1000, minHeight: 640, show: false, backgroundColor: '#04030b', title: 'GitQuest — студент', icon: path.join(__dirname, '../shared/ui/img/icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, devTools: WINDOWED, backgroundThrottling: false } });
  win.once('ready-to-show', () => { if (WINDOWED) { if (process.env.GQ_POS) win.setPosition(...process.env.GQ_POS.split(',').map(Number)); win.showInactive(); } else { win.maximize(); win.show(); } });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => { if (kiosk && !quitting) { e.preventDefault(); win.webContents.send('st', { askExit: true }); } });
  win.on('minimize', () => { if (kiosk && !WINDOWED) win.restore(); });
  win.on('blur', () => { if (!kiosk || WINDOWED) return; send({ t: 'blur' }); setTimeout(() => { if (kiosk && !win.isDestroyed()) { win.moveTop(); win.focus(); } }, 120); });
  win.webContents.on('before-input-event', (e, i) => {
    if (!kiosk || i.type !== 'keyDown') return; const k = i.key.toLowerCase(), v = i.code;
    if ((i.control && v === 'KeyV') || (i.shift && k === 'insert')) { e.preventDefault(); win.webContents.send('st', { nopaste: true }); } else if (['f11', 'f12', 'f5'].includes(k) || (i.alt && ['f4', 'arrowleft', 'arrowright', ' '].includes(k)) || (i.control && ['KeyW', 'KeyR', 'KeyQ', 'KeyN', 'KeyP'].includes(v))) e.preventDefault();
  });
  discover();
});
app.on('before-quit', () => { quitting = true; }); app.on('window-all-closed', () => app.quit());
