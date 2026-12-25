// Керування вікнами Electron через DevTools-протокол (для наскрізних перевірок).
const { spawn } = require('child_process'), WebSocket = require('ws'), http = require('http'), fs = require('fs'), path = require('path');
const exe = require('electron'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (u) => new Promise((res, rej) => http.get(u, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on('error', rej));
class App {
  constructor(which, { data, port, env = {}, cmd }) { Object.assign(this, { which, data, port, env, cmd }); }
  async start() {
    const e = { ...process.env, GQ_WINDOWED: '1', GQ_POS: '-4000,-4000', GQ_DATA: this.data, ...this.env }; delete e.ELECTRON_RUN_AS_NODE;
    this.log = ''; this.p = spawn(this.cmd || exe, [...(this.cmd ? [] : [path.join(__dirname, '..', this.which)]), `--remote-debugging-port=${this.port}`, '--remote-allow-origins=*', '--disable-features=CalculateNativeWinOcclusion'], { env: e }); this.p.stderr.on('data', (d) => (this.log += d)); this.p.stdout.on('data', (d) => (this.log += d));
    for (let i = 0; i < (this.cmd ? 320 : 80); i++) { try { const t = (await get(`http://127.0.0.1:${this.port}/json`)).find((x) => x.type === 'page' && x.url.includes('index.html')); if (t) { await this.attach(t.webSocketDebuggerUrl); return this; } } catch {} await sleep(250); } throw new Error(this.which + ' не запустився ' + this.log);
  }
  async attach(u) { this.ws = new WebSocket(u); this.n = 0; this.cb = {}; this.errs = []; await new Promise((r, j) => { this.ws.on('open', r); this.ws.on('error', j); }); this.ws.on('message', (m) => { m = JSON.parse(m); if (m.id) { this.cb[m.id]?.(m); delete this.cb[m.id]; } else if (m.method === 'Runtime.exceptionThrown') this.errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); }); await this.cdp('Runtime.enable'); await this.cdp('Page.enable'); }
  cdp(method, params = {}) { return new Promise((r) => { const id = ++this.n; this.cb[id] = r; this.ws.send(JSON.stringify({ id, method, params })); }); }
  async ev(x) { const r = await this.cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(this.which + ': ' + (r.result.exceptionDetails.exception?.description || 'err') + ' ← ' + x.slice(0, 120)); return r.result?.result?.value; }
  async wait(x, ms = 20000) { const t = Date.now(); for (;;) { if (await this.ev(`!!(${x})`)) return true; if (Date.now() - t > ms) throw new Error(`${this.which}: не дочекався ${x}\n${(await this.ev('document.body.innerText')).slice(0, 700)}`); await sleep(120); } }
  async click(q) { await this.wait(`document.querySelector(${JSON.stringify(q)})`); return this.ev(`document.querySelector(${JSON.stringify(q)}).click()`); }
  async fill(q, v) { await this.wait(`document.querySelector(${JSON.stringify(q)})`); return this.ev(`(()=>{const e=document.querySelector(${JSON.stringify(q)});e.focus();e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`); }
  async type(t) { for (const c of t) await this.cdp('Input.insertText', { text: c }); }
  async enter() { for (const type of ['keyDown', 'keyUp']) await this.cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }); }
  /** Відповідає на швидку перевірку, якщо вона є */
  async ask(shot) { if (!(await this.ev(`!!document.querySelector('.ask')`))) return; shot ||= this.askShot; if (shot) await this.shot(shot); await this.ev(`document.querySelector('[data-ask="0"]:not(:disabled)')?.click()`); await this.wait(`document.querySelector('[data-do=askDone]')`); if (shot) await this.shot(shot.replace('.png', '-r.png')); await this.click('[data-do=askDone]'); this.asked = (this.asked || 0) + 1; }
  async cmd1(t) { for (let i = 0; i < 80 && (await this.ev(`!!document.body.dataset.ask`)); i++) { await this.ask(); await sleep(100); } await this.wait(`!document.querySelector('.busy') && document.querySelector('#cmd')`); await this.ev(`document.querySelector('#cmd').focus()`); await this.type(t); await this.enter(); await sleep(60); await this.wait(`!document.querySelector('.busy')`, 40000); }
  async shot(f) { const r = await this.cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); }
  size(w, h) { return this.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); }
  async stop() { try { this.ws.close(); } catch {} if (this.cmd) await new Promise((r) => spawn('taskkill', ['/PID', String(this.p.pid), '/T', '/F'], { windowsHide: true }).on('close', r)); /* готовий exe запускає програму окремим процесом */ else this.p.kill(); await sleep(400); }
}
module.exports = { App, sleep };
