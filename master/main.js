// Master — програма викладача.
const { app, BrowserWindow, ipcMain, Menu, clipboard, dialog, shell, screen } = require('electron');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { LessonServer } = require('./server'); const content = require('../shared/content'); const { PORT, UDP } = require('../shared/protocol'); const logbook = require('./logbook'), { LogbookWindow } = require('./logbook-window');
const WINDOWED = process.env.GQ_WINDOWED === '1';
if (process.env.GQ_DATA) app.setPath('userData', path.resolve(process.env.GQ_DATA)); else app.setPath('userData', path.join(app.getPath('appData'), 'GitQuest Teacher'));
if (!process.env.GQ_DATA && !app.requestSingleInstanceLock()) app.quit();
let win, pres, srv, lb, lbStep = null, lbBusy = false, openId = null, sure = false;

const view = () => { const S = srv.S; return { addr: srv.addresses(), port: PORT, netError: srv.netError, present: !!pres, lb: { state: lb.state, step: lbStep, used: !!srv.cfg.lbUsed }, S: S && { ...S, now: Date.now(), students: Object.fromEntries(Object.entries(S.students).map(([k, x]) => [k, { ...x, term: k === openId ? x.term : undefined }])) } }; };
const emit = () => { const v = view(); for (const w of [win, pres]) if (w && !w.isDestroyed()) w.webContents.send('st', v); };
const pass = (...n) => Object.fromEntries(n.map((k) => [k, (...a) => srv.S && srv[k](...a)]));
// LogBook: помилку показуємо словами, а не винятком; одночасно йде лише одна дія
const lbDo = async (fn) => { if (lbBusy) return { error: 'LogBook ще виконує попередню дію.' }; lbBusy = true; try { return await fn(); } catch (e) { return { error: e.message, login: !!e.login }; } finally { lbBusy = false; lbStep = null; emit(); } };
const lbApi = Object.assign((m, p, b, city) => lb.api(m, p, b, city), { cities: () => lb.cities() });
// Повторна звірка відкриває ту саму пару, куди вже виставляли
const lbAt = (S, o) => (o.city || !S.lb?.city ? { city: o.city, lenta: o.lenta, group: o.group } : { city: S.lb.city, lenta: S.lb.lenta, group: S.lb.group });
const api = {
  lbLogin: () => lb.open(true), lbCheck: () => lb.open(false), lbLogout: () => lbDo(async () => { await lb.logout(); srv.lbUsed(false); return { ok: true }; }),
  lbPlan: (o = {}) => lbDo(async () => { const S = srv.S; if (!S) throw new Error('Урок не відкрито.'); await lb.ready(); srv.lbUsed(true); return logbook.plan(lbApi, { session: S, lesson: content.get(S.lesson), map: srv.cfg.lbMap, ...lbAt(S, o), hwText: String(o.hwText || '') }); }),
  lbSend: (pick) => lbDo(async () => { const S = srv.S; if (!S) throw new Error('Урок не відкрито.'); const r = await logbook.send(lbApi, { at: S.at, pick, onStep: (s) => { lbStep = s; emit(); } }); srv.lbDone(S, pick, r); return r; }),
  init: () => ({ lessons: content.lessons.map(content.pub), plan: content.PLAN, checklist: content.checklist }),
  hello: () => emit(), overview: () => srv.overview(), open: (o) => srv.open(o), resume: (id) => srv.resume(id),
  ...pass('setPhase', 'addTime', 'startBreak', 'stopBreak', 'setSlide', 'revealPoll', 'check', 'attendance', 'show', 'handDone', 'message', 'allowTraining', 'allowTrainingAll', 'setGrade', 'sendGrades', 'removeStudent', 'demo', 'finish'),
  leave: () => { openId = null; srv.leave(); }, student: (id) => { openId = id || null; if (id) srv.viewed(id); emit(); },
  full: (on) => { if (!WINDOWED) win.setFullScreen(!!on); }, copy: (t) => clipboard.writeText(String(t).slice(0, 20000)), web: (u) => { if (/^https:\/\/github\.com\/[\w./-]+$/.test(u)) shell.openExternal(u); },
  csv: async (id) => { const t = srv.csv(id); const r = await dialog.showSaveDialog(win, { defaultPath: `GitQuest ${id}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] }); if (r.canceled) return; fs.writeFileSync(r.filePath, t); return { ok: true }; },
  // Правило лише для портів програми й лише для локальної мережі та Radmin VPN. Windows сама запитає дозвіл адміністратора.
  firewall: () => new Promise((res) => { const rule = (n, p, port) => `netsh advfirewall firewall delete rule name=\\"${n}\\" & netsh advfirewall firewall add rule name=\\"${n}\\" dir=in action=allow protocol=${p} localport=${port} profile=any remoteip=LocalSubnet,26.0.0.0/8`; const cmd = `Start-Process cmd -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '/c ${rule('GitQuest TCP', 'TCP', PORT)} & ${rule('GitQuest UDP', 'UDP', UDP)}'`.replace(/\\"/g, '"'); const p = spawn('powershell.exe', ['-NoProfile', '-Command', cmd], { windowsHide: true }); p.on('close', (c) => res({ ok: c === 0 })); p.on('error', () => res({ ok: false })); }),
  present: () => { if (pres) { pres.close(); return; } const d = screen.getAllDisplays(), here = screen.getDisplayMatching(win.getBounds()), ext = d.find((x) => x.id !== here.id); pres = new BrowserWindow({ ...(ext ? ext.bounds : { width: 1100, height: 640 }), fullscreen: !!ext && !WINDOWED, backgroundColor: '#04030b', title: 'GitQuest — екран для групи', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } }); pres.loadFile(path.join(__dirname, 'present.html')); pres.on('closed', () => { pres = null; emit(); }); emit(); },
};
ipcMain.handle('call', async (e, name, ...a) => { if (!Object.hasOwn(api, name)) throw new Error('unknown'); return api[name](...a); });

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null); lb = new LogbookWindow(() => { if (srv && win && !win.isDestroyed()) emit(); }); srv = new LessonServer({ dir: app.getPath('userData') }); srv.on('change', emit); srv.on('warn', (e) => console.error(e)); await srv.listen();
  win = new BrowserWindow({ width: 1440, height: 860, minWidth: 1100, minHeight: 680, show: false, backgroundColor: '#04030b', title: 'GitQuest — викладач', icon: path.join(__dirname, '../shared/ui/img/icon-teacher.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, devTools: WINDOWED, backgroundThrottling: false } });
  win.once('ready-to-show', () => { if (WINDOWED) { if (process.env.GQ_POS) win.setPosition(...process.env.GQ_POS.split(',').map(Number)); win.showInactive(); } else { win.maximize(); win.show(); } });
  win.loadFile(path.join(__dirname, 'index.html')); win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => { if (sure || !srv.S || srv.S.ended) return; const r = dialog.showMessageBoxSync(win, { type: 'question', title: 'GitQuest', message: 'Урок ще триває. Закрити програму?', detail: 'Усе збережено. Відкриєш знову — натисни «Продовжити урок», і студенти під’єднаються самі.', buttons: ['Повернутись до уроку', 'Закрити'], defaultId: 0, cancelId: 0 }); if (r === 0) e.preventDefault(); else sure = true; });
  win.on('closed', () => { if (pres) pres.close(); lb.close(); app.quit(); });
});
app.on('will-quit', () => { try { srv?.flush(); } catch {} });
