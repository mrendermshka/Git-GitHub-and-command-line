// Вікно LogBook: викладач входить сам на справжній сторінці академії. Програма не бачить і не зберігає пароль;
// ключ входу лишається всередині вікна, запити йдуть із тієї ж сторінки.
const { BrowserWindow, session } = require('electron'); const path = require('path');
const TEST = process.env.GQ_WINDOWED === '1' && process.env.GQ_LB; // лише для перевірок: адреса імітації журналу
const SITE = TEST || 'https://lb.itstep.org', ROOT = (TEST || 'https://lbapi.itstep.org') + '/v1', API = ROOT + '/logbook', PART = 'persist:logbook';
const allowed = (u) => { try { const x = new URL(u); return TEST ? x.origin === new URL(TEST).origin : x.protocol === 'https:' && /(^|\.)itstep\.org$/.test(x.hostname); } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class LogbookWindow {
  constructor(onState) { this.onState = onState; this.state = 'off'; }
  set(s) { if (this.state !== s) { this.state = s; this.onState(); } }
  async open(show) {
    if (!this.w) {
      const w = (this.w = new BrowserWindow({ width: 1180, height: 780, show: false, title: 'LogBook — вхід', autoHideMenuBar: true, icon: path.join(__dirname, '../shared/ui/img/icon-teacher.png'), webPreferences: { partition: PART, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } }));
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e, u) => { if (!allowed(u)) e.preventDefault(); });
      w.webContents.session.setPermissionRequestHandler((_, __, cb) => cb(false)); w.webContents.session.on('will-download', (e) => e.preventDefault());
      const nav = () => this.check(); w.webContents.on('did-navigate-in-page', nav); w.webContents.on('did-finish-load', nav); w.webContents.on('did-fail-load', (_, c, __, ___, main) => { if (main && c !== -3) this.set('net'); });
      w.on('closed', () => { this.w = null; this.set('off'); }); this.set('wait');
      w.loadURL(SITE + '/timetable').catch(() => {});
    } else if (this.state === 'net') { this.set('wait'); this.w.loadURL(SITE + '/timetable').catch(() => {}); }
    if (show) this.show();
  }
  show() { if (!this.w) return; this.shown = true; if (TEST) { this.w.setPosition(-4000, -4000); this.w.showInactive(); } else { this.w.show(); this.w.focus(); } }
  js(code) { return this.w.webContents.executeJavaScript(code, true); }
  async check() {
    if (!this.w) return; let ok = false; try { ok = await this.js(`!!localStorage.getItem('access_token') && !location.pathname.startsWith('/auth')`); } catch { return; }
    if (!this.w) return; if (ok) { if (this.shown) { this.shown = false; this.w.hide(); } this.set('ready'); } else this.set('login');
  }
  /** Чекає на вхід; без входу — зрозуміла помилка */
  async ready(ms = 20000) { await this.open(false); for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) { if (this.state === 'ready') return; if (this.state === 'net') throw new Error('LogBook не відкривається. Перевір інтернет.'); if (this.state === 'login' || !this.w) break; } throw Object.assign(new Error(this.state === 'login' ? 'Спершу увійди в LogBook.' : 'LogBook не відповів. Спробуй ще раз.'), { login: this.state === 'login' }); }
  /** Усі міста викладача, відкрите на сайті — перше. Якщо сайт не віддав списку, працюємо з одним відкритим містом. */
  async cities() {
    const r = await this.api('GET', '/branches/list', undefined, null, true), cur = await this.js(`localStorage.getItem('branch_uuid')`), l = (Array.isArray(r.data) ? r.data : []).flatMap((x) => x.branches || []).filter((b) => b.alias && !b.is_test);
    this.num = Object.fromEntries(l.map((b) => [b.alias, b.id])); return l.length ? l.sort((a, b) => (b.uuid === cur) - (a.uuid === cur)).map((b) => ({ id: b.alias, name: b.name })) : [{ id: null, name: '' }];
  }
  async api(method, p, body, city, root, again) {
    await this.ready();
    // Місто (філія) стоїть в адресах; якщо його не задано, беремо те, з яким працює сама сторінка
    const code = `(async()=>{const A=${JSON.stringify(API)};let b=${JSON.stringify(root ? 'root' : city || '')};for(let i=0;i<60&&!b;i++){const m=performance.getEntriesByType('resource').map(r=>r.name.startsWith(A+'/')?r.name.slice(A.length+1).split(/[/?]/)[0]:'').filter(x=>/^[a-z][a-z0-9-]*$/.test(x)&&x!=='auth');b=window.__gqBranch=m[m.length-1]||window.__gqBranch;if(!b)await new Promise(r=>setTimeout(r,150))}if(!b)return{status:0,data:{message:'не вдалося визначити філію'}};
      const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);try{const r=await fetch(${root ? JSON.stringify(ROOT + p) : `A+'/'+b+${JSON.stringify(p)}`},{method:${JSON.stringify(method)},signal:c.signal,headers:{Authorization:'Bearer '+localStorage.getItem('access_token'),Accept:'application/json','Content-Type':'application/json','X-Language':localStorage.getItem('X-Language')||'uk',...(localStorage.getItem('project_id')?{'X-Project':localStorage.getItem('project_id')}:{}),...(${JSON.stringify(city && this.num?.[city] ? { 'X-Branch': String(this.num[city]) } : {})})},body:${body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))}});const x=await r.text();let d=null;try{d=x?JSON.parse(x):null}catch{d={message:x.slice(0,200)}}return{status:r.status,data:d}}catch(e){return{status:0,data:{message:'немає відповіді від LogBook'}}}finally{clearTimeout(t)}})()`;
    const r = await this.js(code); if (r.status !== 401) return r;
    // Ключ входу застарів: сторінка вміє поновити його сама, тому перезавантажуємо її й пробуємо один раз
    if (!again) { this.set('wait'); await this.w.loadURL(SITE + '/timetable').catch(() => {}); await sleep(TEST ? 100 : 2500); await this.check(); if (this.state === 'ready') return this.api(method, p, body, city, root, true); }
    this.set('login'); throw Object.assign(new Error('LogBook просить увійти ще раз.'), { status: 401, login: true });
  }
  async logout() { this.w?.destroy(); this.w = null; await session.fromPartition(PART).clearStorageData(); this.set('off'); }
  close() { this.w?.destroy(); }
}
module.exports = { LogbookWindow };
