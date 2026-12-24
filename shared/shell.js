// Навчальний термінал: bash-подібні команди всередині ізольованої папки + справжній git.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const VHOME = '/home/agent';
const isWin = process.platform === 'win32';

class ShellError extends Error {}
const fail = (m) => { throw new ShellError(m); };

function vendorGit() {
  const c = [
    process.resourcesPath && path.join(process.resourcesPath, 'git'),
    path.join(__dirname, '..', 'vendor', 'git'),
  ].filter(Boolean);
  return c.find((d) => fs.existsSync(path.join(d, 'mingw64/bin/git.exe'))) || null;
}

// ---------- розбір рядка ----------
function tokenize(line) {
  const out = []; let cur = null, q = null, glob = false;
  const push = () => { if (cur !== null) out.push({ v: cur, glob }); cur = null; glob = false; };
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === q) q = null;
      else if (ch === '\\' && q === '"' && '"\\$`'.includes(line[i + 1] || ' ')) cur += line[++i];
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; cur = cur ?? ''; continue; }
    if (ch === '\\' && i + 1 < line.length) { cur = (cur ?? '') + line[++i]; continue; }
    if (/\s/.test(ch)) { push(); continue; }
    if (ch === '#' && cur === null) break;
    if (ch === '&' && line[i + 1] === '&') { push(); out.push({ op: '&&' }); i++; continue; }
    if (ch === '|' && line[i + 1] === '|') { push(); out.push({ op: '||' }); i++; continue; }
    if (ch === '|') { push(); out.push({ op: '|' }); continue; }
    if (ch === ';') { push(); out.push({ op: ';' }); continue; }
    if (ch === '&') fail('bash: фонові процеси (&) у тренажері вимкнені');
    if (ch === '<') fail('bash: перенаправлення < у тренажері вимкнене');
    if (ch === '>') { push(); if (line[i + 1] === '>') { out.push({ op: '>>' }); i++; } else out.push({ op: '>' }); continue; }
    if (ch === '*' || ch === '?') glob = true;
    cur = (cur ?? '') + ch;
  }
  if (q) fail(`bash: не закрита лапка ${q} — додай її в кінці тексту`);
  push();
  return out;
}

const GIT_OK = new Set('init config status add commit log diff restore reset revert show branch switch checkout merge remote push pull fetch clone tag stash rm mv blame check-ignore reflog shortlog rev-parse ls-files cherry-pick rebase clean help version describe grep ls-remote'.split(' '));
const CFG_OK = /^(user\.(name|email)|init\.defaultbranch|alias\.[\w-]+|color\.[\w.]+|pull\.(rebase|ff)|push\.(default|autosetupremote)|merge\.conflictstyle|core\.(editor|autocrlf))$/i;

class Shell {
  /** root — реальна папка-пісочниця. remote = {url, mode:'github'|'training', ns} */
  constructor({ root, remote = null, git = vendorGit() }) {
    fs.mkdirSync(root, { recursive: true });
    this.root = fs.realpathSync.native(path.resolve(root)); // розгортає короткі імена 8.3 (VITALI~1)
    this.home = path.join(this.root, 'home', 'agent');
    this.cwd = this.home;
    this.prev = null;
    this.remote = remote;
    this.gitDir = git;
    this.gitExe = git ? path.join(git, 'mingw64', 'bin', 'git.exe') : 'git';
    this.history = [];
    fs.mkdirSync(this.home, { recursive: true });
    if (!fs.existsSync(this.gitConfig)) fs.writeFileSync(this.gitConfig, '');
  }
  get gitConfig() { return path.join(this.home, '.gitconfig'); }
  get trainingRemote() { return path.join(this.root, 'server.git'); }

  // ---------- шляхи ----------
  virt(p) {
    if (p === this.home) return '~';
    if (p.startsWith(this.home + path.sep)) return '~/' + path.relative(this.home, p).split(path.sep).join('/');
    return this.vabs(p);
  }
  vabs(p) { const r = path.relative(this.root, p).split(path.sep).join('/'); return '/' + r; }
  inside(p) { return p === this.root || p.startsWith(this.root + path.sep); }
  resolve(p, from = this.cwd) {
    p = String(p);
    if (/^[a-z]:/i.test(p)) fail(`${p}: у тренажері немає дисків Windows. Уся робота — всередині ~`);
    p = p.replace(/\\/g, '/');
    let r;
    if (p === '~' || p.startsWith('~/')) r = path.join(this.home, p.slice(1));
    else if (p.startsWith('/')) r = path.join(this.root, p);
    else r = path.resolve(from, p);
    if (!this.inside(r)) r = this.root;
    if (/[<>:"|?*]/.test(path.relative(this.root, r))) fail(`${p}: в імені є заборонений символ`);
    return r;
  }
  glob(tok) {
    if (!tok.glob) return [tok.v];
    const parts = tok.v.replace(/\\/g, '/').split('/');
    const base = tok.v.startsWith('/') ? this.root : parts[0] === '~' ? this.home : this.cwd;
    let cur = [{ real: base, v: tok.v.startsWith('/') ? '/' : parts[0] === '~' ? '~/' : '' }];
    const segs = parts.filter((s, i) => s !== '' && !(i === 0 && s === '~'));
    segs.forEach((s, i) => {
      const next = [];
      for (const c of cur) {
        if (!/[*?]/.test(s)) { const r = path.join(c.real, s); if (fs.existsSync(r)) next.push({ real: r, v: c.v + s + (i < segs.length - 1 ? '/' : '') }); continue; }
        const re = new RegExp('^' + s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
        let names = []; try { names = fs.readdirSync(c.real); } catch {}
        for (const n of names.sort()) if (re.test(n) && (s[0] === '.' || n[0] !== '.')) next.push({ real: path.join(c.real, n), v: c.v + n + (i < segs.length - 1 ? '/' : '') });
      }
      cur = next;
    });
    return cur.length ? cur.map((c) => c.v) : [tok.v];
  }

  // ---------- git ----------
  gitEnv(extra = {}) {
    const e = process.env;
    const PATH = this.gitDir
      ? [path.join(this.gitDir, 'mingw64/bin'), path.join(this.gitDir, 'usr/bin'), path.join(e.SystemRoot || 'C:\\Windows', 'System32')].join(path.delimiter)
      : e.PATH || e.Path;
    const cfg = [
      ['init.defaultBranch', 'main'], ['core.autocrlf', 'false'], ['core.quotepath', 'false'], ['core.safecrlf', 'false'],
      ['core.fsmonitor', 'false'], ['core.hooksPath', path.join(this.root, '.nohooks')], ['protocol.ext.allow', 'never'],
      ['http.sslBackend', 'schannel'], ['http.lowSpeedLimit', '1'], ['http.lowSpeedTime', '20'],
      ['credential.helper', ''], ['credential.helper', 'manager'], ['credential.gitHubAuthModes', 'browser'],
      ['gc.auto', '0'], ['maintenance.auto', 'false'], ['advice.detachedHead', 'false'], ['advice.defaultBranchName', 'false'],
      ['pull.rebase', 'false'], ['push.autoSetupRemote', 'false'], ['log.date', 'format:%d.%m.%Y %H:%M'],
      ['core.pager', 'cat'], ['color.ui', extra.color ? 'always' : 'never'], ['merge.conflictstyle', 'merge'],
    ];
    if (this.remote) {
      cfg.push(['credential.namespace', 'gitquest-' + (this.remote.ns || 'student')]);
      if (this.remote.mode === 'training') {
        const base = this.remote.url.replace(/\.git$/, '');
        // Довший збіг перемагає, тому працює адреса і з .git, і без нього.
        const loc = 'file:///' + this.trainingRemote.split(path.sep).join('/');
        cfg.push([`url.${loc}.insteadOf`, base + '.git'], [`url.${loc}.insteadOf`, base]);
      }
    }
    const env = {
      SystemRoot: e.SystemRoot, windir: e.windir, USERPROFILE: e.USERPROFILE, LOCALAPPDATA: e.LOCALAPPDATA, APPDATA: e.APPDATA,
      ProgramData: e.ProgramData, ProgramFiles: e.ProgramFiles, COMPUTERNAME: e.COMPUTERNAME, USERNAME: e.USERNAME, TEMP: e.TEMP, TMP: e.TMP,
      PATH, HOME: this.home, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', TERM: 'xterm-256color',
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: this.gitConfig, GIT_CEILING_DIRECTORIES: this.root.split(path.sep).join('/'),
      GIT_TERMINAL_PROMPT: '0', GIT_TEMPLATE_DIR: '', GCM_INTERACTIVE: extra.interactive ? 'auto' : 'never', GIT_EDITOR: 'true', GIT_MERGE_AUTOEDIT: 'no',
      GIT_CONFIG_COUNT: String(cfg.length), ...(extra.env || {}),
    };
    cfg.forEach(([k, v], i) => { env['GIT_CONFIG_KEY_' + i] = k; env['GIT_CONFIG_VALUE_' + i] = v; });
    for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
    return env;
  }
  /** Службовий виклик git (для перевірок і підготовки). */
  git(args, { cwd = this.cwd, timeout = 60000, ...extra } = {}) {
    return new Promise((res) => {
      if (!fs.existsSync(cwd)) return res({ code: 128, out: '', err: 'no such directory' });
      const p = execFile(this.gitExe, args, { cwd, env: this.gitEnv(extra), windowsHide: true, timeout, maxBuffer: 8e6 }, (e, out, err) => {
        res({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out), err: String(err) + (e && e.killed ? '\nfatal: час очікування вийшов — перевір інтернет' : '') });
      });
      if (extra.input) p.stdin.end(extra.input); else p.stdin?.end();
    });
  }
  scrub(s) {
    const a = this.root, b = a.split(path.sep).join('/');
    for (const r of [b + '/server.git', a + '\\server.git', b + '/server']) s = s.split('file:///' + r).join(this.remote?.url || 'server').split(r).join(this.remote?.url || 'server');
    return s.split(b).join('').split(a).join('');
  }
  async userGit(args) {
    const sub = args[0];
    if (!sub || sub === '--help') return this.git(['--version']).then((r) => ({ code: 0, out: r.out + 'Основні команди: init, status, add, commit, log, diff, branch, switch, merge, remote, push, pull, clone\n', err: '' }));
    if (sub === '--version' || sub === '-v') return this.git(['--version']);
    if (sub.startsWith('-')) fail(`git: параметр ${sub} перед командою у тренажері вимкнений. Формат: git <команда>`);
    if (!GIT_OK.has(sub)) {
      const near = [...GIT_OK].map((c) => [dist(c, sub), c]).sort((a, b) => a[0] - b[0])[0];
      fail(`git: '${sub}' is not a git command.` + (near[0] <= 2 ? ` Можливо, ти хотів(-ла) написати: git ${near[1]}` : ''));
    }
    if (sub === 'help') return { code: 0, out: 'Підказка по командах — на картці завдання зліва. Також працює: git status — він сам радить наступний крок.\n', err: '' };
    if (sub === 'config') {
      const pos = args.slice(1).filter((a) => !a.startsWith('-'));
      const bad = args.slice(1).filter((a) => /^-/.test(a) && !/^(--global|--local|--list|-l|--get|--unset|--get-all|--show-origin)$/.test(a));
      if (bad.length || (pos[0] && !CFG_OK.test(pos[0])) || /^!/.test(pos[1] || '')) fail(`git config: параметр ${bad[0] || pos[0]} у тренажері недоступний`);
      if (args.includes('--list') || args.includes('-l')) args = ['config', '--global', '--list'];
    }
    const cut = args.indexOf('--');
    args = args.map((a, i) => {
      if (/^(--upload-pack|--receive-pack|--exec|--output|--template|--separate-git-dir|--git-dir|--work-tree|--config|--reference|-u=)/.test(a) || (sub === 'clone' && a === '-c')) fail(`git ${sub}: параметр ${a} у тренажері вимкнений`);
      if (/^ext::|^file:/i.test(a) || /^[a-z]:[\\/]/i.test(a)) fail(`git ${sub}: ${a} — така адреса у тренажері вимкнена`);
      if (i && (a === '~' || a.startsWith('~/') || a.startsWith('/home/'))) return this.resolve(a);
      if (i && (cut < 0 || i > cut) && /^\.\.([\\/]|$)/.test(a) && !this.inside(path.resolve(this.cwd, a))) fail(`git ${sub}: шлях ${a} виходить за межі тренажера`);
      return a;
    });
    if (sub === 'commit' && !args.some((a) => /^(-[a-z]*m|--message|--amend|--no-edit|-F|--file)/.test(a)) && !(await this.merging()))
      fail('git commit: додай повідомлення в лапках, наприклад: git commit -m "Add player"');
    if (sub === 'commit' && args.includes('--amend') && !args.some((a) => /^(-[a-z]*m|--message)/.test(a))) args.push('--no-edit');
    if (sub === 'rebase' && args.includes('-i')) fail('git rebase -i потребує редактора — у тренажері вимкнено');
    if (sub === 'add' && args.some((a) => /^(-p|-i|-e|--patch|--interactive|--edit)$/.test(a))) fail('git add: інтерактивний режим у тренажері вимкнений');
    const net = ['push', 'pull', 'fetch', 'clone', 'ls-remote'].includes(sub);
    const r = await this.git(args, { color: true, timeout: net ? 90000 : 30000 });
    r.out = this.scrub(r.out); r.err = this.scrub(r.err);
    if (net && r.code) {
      if (/could not read (Username|Password)|Authentication failed|terminal prompts disabled|interactivity|\b40[13]\b|Permission to/i.test(r.err)) r.auth = true;
      if (/Could not resolve host|unable to access|час очікування/i.test(r.err) && !r.auth) r.network = true;
    }
    return r;
  }
  async merging() { const r = await this.git(['rev-parse', '-q', '--verify', 'MERGE_HEAD']); if (r.code === 0) return true; const c = await this.git(['rev-parse', '-q', '--verify', 'REVERT_HEAD']); return c.code === 0; }

  // ---------- команди ----------
  need(p, cmd) { const r = this.resolve(p); if (!fs.existsSync(r)) fail(`${cmd}: ${p}: немає такого файлу чи папки`); return r; }
  needFile(p, cmd) { const r = this.need(p, cmd); if (fs.statSync(r).isDirectory()) fail(`${cmd}: ${p}: це папка, а не файл`); return r; }
  readIn(files, stdin, cmd) {
    if (!files.length) { if (stdin === null) fail(`${cmd}: вкажи файл, наприклад: ${cmd} notes.txt`); return stdin; }
    return files.map((f) => fs.readFileSync(this.needFile(f, cmd), 'utf8')).join('');
  }
  guard(r, cmd) { if (r === this.root || r === this.home || this.home.startsWith(r + path.sep)) fail(`${cmd}: домашню папку чіпати не можна 🙂`); }

  async run1(name, a, stdin) {
    const flags = a.filter((x) => /^-[A-Za-z]+$/.test(x)).join('').replace(/-/g, '');
    const pos = a.filter((x) => !/^-[A-Za-z]+$/.test(x) && !/^--[a-z]/.test(x));
    const ok = (out = '') => ({ code: 0, out, err: '' });
    switch (name) {
      case 'pwd': return ok(this.vabs(this.cwd) + '\n');
      case 'whoami': return ok('agent\n');
      case 'date': return ok(new Date().toLocaleString('uk-UA') + '\n');
      case 'cd': case 'chdir': {
        const to = pos[0] ?? '~';
        if (a[0] === '-') { if (!this.prev) fail('cd: попередньої папки ще немає'); [this.cwd, this.prev] = [this.prev, this.cwd]; return ok(this.virt(this.cwd) + '\n'); }
        if (to === '..' + '/') { /* звичайний випадок */ }
        if (pos.length > 1) fail('cd: забагато аргументів. Якщо в назві є пробіл, візьми її в лапки: cd "my folder"');
        const r = this.need(to, 'cd');
        if (!fs.statSync(r).isDirectory()) fail(`cd: ${to}: це файл, а не папка`);
        this.prev = this.cwd; this.cwd = r; return ok();
      }
      case 'ls': case 'dir': case 'll': {
        const all = /a/i.test(flags), long = /l/.test(flags) || name !== 'ls', rec = /R/.test(flags);
        const list = (d) => {
          let n = fs.readdirSync(d, { withFileTypes: true }).filter((e) => all || e.name[0] !== '.').sort((x, y) => x.name.localeCompare(y.name));
          const items = n.map((e) => ({ n: e.name, dir: e.isDirectory(), p: path.join(d, e.name) }));
          if (all) items.unshift({ n: '.', dir: true, p: d }, { n: '..', dir: true, p: path.dirname(d) });
          const paint = (i) => (i.dir ? `\x1b[1;34m${i.n}/\x1b[0m` : i.n[0] === '.' ? `\x1b[90m${i.n}\x1b[0m` : i.n);
          if (long) return items.map((i) => { const s = fs.statSync(i.p); return `${i.dir ? 'd' : '-'}rw-r--r--  ${String(i.dir ? 0 : s.size).padStart(6)}  ${s.mtime.toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}  ${paint(i)}`; }).join('\n') + (items.length ? '\n' : '');
          return items.length ? items.map(paint).join('  ') + '\n' : '';
        };
        const targets = pos.length ? pos : ['.'];
        let o = '';
        for (const t of targets) {
          const r = this.need(t, name);
          if (!fs.statSync(r).isDirectory()) { o += t + '\n'; continue; }
          if (rec) { (function w(d, v) { o += (o ? '\n' : '') + v + ':\n' + list(d); for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory() && (all || e.name[0] !== '.')) w(path.join(d, e.name), v + '/' + e.name); })(r, t); continue; }
          o += (targets.length > 1 ? (o ? '\n' : '') + t + ':\n' : '') + list(r);
        }
        return ok(o);
      }
      case 'tree': {
        const r = this.need(pos[0] || '.', 'tree'); let o = (pos[0] || '.') + '\n';
        (function w(d, pre) {
          const n = fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.name[0] !== '.').sort((x, y) => x.name.localeCompare(y.name));
          n.forEach((e, i) => { const last = i === n.length - 1; o += pre + (last ? '└── ' : '├── ') + (e.isDirectory() ? `\x1b[1;34m${e.name}/\x1b[0m` : e.name) + '\n'; if (e.isDirectory()) w(path.join(d, e.name), pre + (last ? '    ' : '│   ')); });
        })(r, '');
        return ok(o);
      }
      case 'mkdir': case 'md': {
        if (!pos.length) fail('mkdir: вкажи назву папки: mkdir photos');
        for (const p of pos) {
          const r = this.resolve(p);
          if (fs.existsSync(r)) { if (/p/.test(flags)) continue; fail(`mkdir: не можу створити «${p}»: вже існує`); }
          if (!/p/.test(flags) && !fs.existsSync(path.dirname(r))) fail(`mkdir: не можу створити «${p}»: немає батьківської папки. Спробуй mkdir -p`);
          fs.mkdirSync(r, { recursive: true });
        }
        return ok();
      }
      case 'touch': {
        if (!pos.length) fail('touch: вкажи назву файлу: touch notes.txt');
        for (const p of pos) { const r = this.resolve(p); if (!fs.existsSync(path.dirname(r))) fail(`touch: ${p}: немає такої папки`); if (fs.existsSync(r)) fs.utimesSync(r, new Date(), new Date()); else fs.writeFileSync(r, ''); }
        return ok();
      }
      case 'echo': { const n = a[0] === '-n'; return ok((n ? a.slice(1) : a).join(' ').replace(/\$HOME/g, VHOME).replace(/\$USER/g, 'agent') + (n ? '' : '\n')); }
      case 'cat': case 'type': return ok(endNl(this.readIn(pos, stdin, name)));
      case 'head': case 'tail': {
        let n = 10; const f = []; for (let i = 0; i < a.length; i++) { if (a[i] === '-n') n = +a[++i]; else if (/^-\d+$/.test(a[i])) n = +a[i].slice(1); else f.push(a[i]); }
        if (!(n > 0)) fail(`${name}: після -n потрібне число`);
        const l = lines(this.readIn(f, stdin, name)); return ok(endNl((name === 'head' ? l.slice(0, n) : l.slice(-n)).join('\n')));
      }
      case 'wc': {
        const t = this.readIn(pos, stdin, 'wc'), L = lines(t).length, W = (t.match(/\S+/g) || []).length, C = Buffer.byteLength(t);
        const r = []; if (/l/.test(flags)) r.push(L); if (/w/.test(flags)) r.push(W); if (/c/.test(flags)) r.push(C); if (!r.length) r.push(L, W, C);
        return ok(r.join(' ') + (pos.length ? ' ' + pos.join(' ') : '') + '\n');
      }
      case 'sort': return ok(endNl(lines(this.readIn(pos, stdin, 'sort')).sort().join('\n')));
      case 'grep': {
        const pat = pos[0]; if (!pat) fail('grep: формат — grep СЛОВО файл');
        const i = /i/.test(flags), v = /v/.test(flags), rec = /r/i.test(flags); let files = pos.slice(1);
        const hit = (l) => (i ? l.toLowerCase().includes(pat.toLowerCase()) : l.includes(pat)) !== v;
        const o = [];
        if (rec) { const all = []; for (const f of files.length ? files : ['.']) walk(this.need(f, 'grep'), all); for (const f of all) for (const l of lines(fs.readFileSync(f, 'utf8'))) if (hit(l)) o.push(path.relative(this.cwd, f).split(path.sep).join('/') + ':' + l); } else if (!files.length) { if (stdin === null) fail('grep: вкажи файл: grep ERROR system.log'); o.push(...lines(stdin).filter(hit)); } else for (const f of files) lines(fs.readFileSync(this.needFile(f, 'grep'), 'utf8')).forEach((l, k) => { if (hit(l)) o.push((files.length > 1 ? f + ':' : '') + (/n/.test(flags) ? k + 1 + ':' : '') + l); });
        if (/c/.test(flags)) return ok(o.length + '\n');
        return { code: o.length ? 0 : 1, out: endNl(o.join('\n')), err: '' };
      }
      case 'find': {
        const ni = a.indexOf('-name'); const pat = ni >= 0 ? a[ni + 1] : '*'; const start = a[0] && a[0][0] !== '-' ? a[0] : '.';
        if (!pat) fail('find: після -name потрібна маска, напр. "*.txt"');
        const re = new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
        const base = this.need(start, 'find'), o = [];
        (function w(d, v) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name === '.git') continue; const p = v + '/' + e.name; if (re.test(e.name)) o.push(p); if (e.isDirectory()) w(path.join(d, e.name), p); } })(base, start.replace(/\/$/, ''));
        return ok(endNl(o.join('\n')));
      }
      case 'cp': case 'copy': case 'mv': case 'move': case 'ren': {
        const mv = !/^c/.test(name), nm = mv ? 'mv' : 'cp';
        if (pos.length < 2) fail(`${nm}: потрібно два шляхи — звідки і куди: ${nm} a.txt b.txt`);
        const dst = this.resolve(pos[pos.length - 1]), isDir = fs.existsSync(dst) && fs.statSync(dst).isDirectory();
        if (pos.length > 2 && !isDir) fail(`${nm}: ${pos[pos.length - 1]}: остання назва має бути наявною папкою. Якщо в назві файлу пробіл — візьми її в лапки`);
        if (!isDir && /[\\/]$/.test(pos[pos.length - 1])) fail(`${nm}: ${pos[pos.length - 1]}: такої папки немає — спершу створи її`);
        for (const s of pos.slice(0, -1)) {
          const r = this.need(s, nm), t = isDir ? path.join(dst, path.basename(r)) : dst, sd = fs.statSync(r).isDirectory();
          if (r === t) fail(`${nm}: «${s}» — це той самий файл`);
          if (t.startsWith(r + path.sep)) fail(`${nm}: не можна помістити папку саму в себе`);
          if (!fs.existsSync(path.dirname(t))) fail(`${nm}: немає папки для «${pos[pos.length - 1]}»`);
          if (mv) { this.guard(r, nm); if (fs.existsSync(t) && fs.statSync(t).isDirectory()) fail(`mv: ${s}: у папці призначення вже є папка з такою назвою`); fs.renameSync(r, t); if (this.cwd === r || this.cwd.startsWith(r + path.sep)) this.cwd = t + this.cwd.slice(r.length); } else { if (sd && !/r/i.test(flags)) fail(`cp: -r не вказано: пропускаю папку «${s}». Для папок потрібно cp -r`); fs.cpSync(r, t, { recursive: true }); }
        }
        return ok();
      }
      case 'rm': case 'del': case 'rmdir': case 'rd': {
        if (!pos.length) fail('rm: вкажи, що видалити: rm old.txt');
        const dironly = name === 'rmdir' || name === 'rd', rec = /r/i.test(flags), f = /f/.test(flags);
        for (const p of pos) {
          const r = this.resolve(p); this.guard(r, 'rm');
          if (!fs.existsSync(r)) { if (f) continue; fail(`rm: ${p}: немає такого файлу чи папки`); }
          if (this.cwd === r || this.cwd.startsWith(r + path.sep)) fail(`rm: ${p}: ти зараз усередині цієї папки — спершу вийди: cd ..`);
          const d = fs.statSync(r).isDirectory();
          if (d && dironly && fs.readdirSync(r).length) fail(`rmdir: ${p}: папка не порожня. Для цього є rm -r`);
          if (d && !rec && !dironly) fail(`rm: ${p}: це папка. Для папок потрібно rm -r`);
          if (!d && dironly) fail(`rmdir: ${p}: це файл`);
          fs.rmSync(r, { recursive: true, force: true });
        }
        return ok();
      }
      case 'history': return ok(this.history.map((h, i) => String(i + 1).padStart(4) + '  ' + h).join('\n') + '\n');
      case 'clear': case 'cls': return { code: 0, out: '', err: '', clear: true };
      case 'nano': case 'edit': case 'code': case 'notepad': case 'vim': case 'vi': {
        if (!pos[0]) fail('nano: вкажи файл: nano index.html');
        const r = this.resolve(pos[0]); if (fs.existsSync(r) && fs.statSync(r).isDirectory()) fail(`nano: ${pos[0]}: це папка`);
        if (!fs.existsSync(path.dirname(r))) fail(`nano: ${pos[0]}: немає такої папки`);
        return { code: 0, out: '', err: '', edit: { path: this.virt(r), text: fs.existsSync(r) ? fs.readFileSync(r, 'utf8') : '' } };
      }
      case 'help': case 'man': return ok(HELP);
      case 'git': return this.userGit(a);
      case 'exit': fail('Щоб вийти з практики, натисни кнопку «Вийти» вгорі. Прогрес збережеться.');
      default: {
        if (/[а-яіїєґ]/i.test(name)) fail(`bash: ${name}: команда не знайдена. Схоже, увімкнена українська розкладка — перемкни на англійську`);
        const all = 'pwd cd ls mkdir touch echo cat cp mv rm grep head tail wc find tree history clear nano git help'.split(' ');
        const near = all.map((c) => [dist(c, name), c]).sort((x, y) => x[0] - y[0])[0];
        fail(`bash: ${name}: команда не знайдена` + (near[0] <= (name.length > 3 ? 2 : 1) ? `. Можливо, ${near[1]}?` : ''));
      }
    }
  }

  /** Виконати рядок. Повертає {code, out, err, cmds:[{argv, code}], clear, edit, auth, network} */
  async exec(line) {
    line = line.trim();
    const res = { code: 0, out: '', cmds: [] };
    if (!line) return res;
    this.history.push(line); if (this.history.length > 500) this.history.shift();
    const err = (m) => { res.out += `\x1b[31m${m}\x1b[0m\n`; res.code = 1; };
    try {
      const tk = tokenize(line);
      // розбиваємо на конвеєри
      const seq = []; let pipe = [], cmd = { w: [], redir: null }, join = ';';
      const endCmd = () => { if (!cmd.w.length) fail('bash: незавершена команда'); pipe.push(cmd); cmd = { w: [], redir: null }; };
      for (let i = 0; i < tk.length; i++) {
        const t = tk[i];
        if (!t.op) { cmd.w.push(t); continue; }
        if (t.op === '>' || t.op === '>>') { const f = tk[++i]; if (!f || f.op) fail(`bash: після ${t.op} потрібна назва файлу`); cmd.redir = { to: f.v, add: t.op === '>>' }; continue; }
        endCmd(); if (t.op === '|') continue;
        seq.push({ join, pipe }); pipe = []; join = t.op;
      }
      if (cmd.w.length || pipe.length || cmd.redir) { endCmd(); seq.push({ join, pipe }); }
      for (const s of seq) {
        if (s.join === '&&' && res.code !== 0) continue;
        if (s.join === '||' && res.code === 0) continue;
        let stdin = null; res.code = 0;
        for (let k = 0; k < s.pipe.length; k++) {
          const c = s.pipe[k], argv = c.w.flatMap((t, i) => (i ? this.glob(t) : [t.v]));
          let r;
          try { r = await this.run1(argv[0], argv.slice(1), stdin); } catch (e) {
            if (!(e instanceof ShellError)) { const m = { EBUSY: 'файл зайнятий, спробуй ще раз', EPERM: 'немає доступу', EACCES: 'немає доступу' }[e.code] || e.message; r = { code: 1, out: '', err: `${argv[0]}: ${this.scrub(m)}` }; } else r = { code: 1, out: '', err: `\x1b[31m${e.message}\x1b[0m` };
          }
          res.code = r.code; res.cmds.push({ argv, code: r.code, redir: c.redir });
          if (r.err) res.out += endNl(r.err);
          for (const f of ['clear', 'edit', 'auth', 'network']) if (r[f]) res[f] = r[f];
          if (c.redir) {
            const f = this.resolve(c.redir.to);
            if (!fs.existsSync(path.dirname(f))) fail(`bash: ${c.redir.to}: немає такої папки`);
            if (fs.existsSync(f) && fs.statSync(f).isDirectory()) fail(`bash: ${c.redir.to}: це папка`);
            const t = strip(r.out); c.redir.add ? fs.appendFileSync(f, t) : fs.writeFileSync(f, t); stdin = '';
          } else if (k < s.pipe.length - 1) stdin = strip(r.out);
          else res.out += r.out;
        }
      }
    } catch (e) { err(e instanceof ShellError ? e.message : String(e.message)); }
    if (!fs.existsSync(this.cwd)) this.cwd = this.home;
    return res;
  }

  save(vpath, text) { const r = this.resolve(vpath, this.home); fs.writeFileSync(r, text.replace(/\r\n/g, '\n')); }

  complete(line) {
    const m = line.match(/(?:^|\s)([^\s]*)$/); const w = m ? m[1] : '';
    const first = !/\s/.test(line.trimStart());
    if (first) { const c = 'pwd cd ls mkdir touch echo cat cp mv rm grep head tail wc find tree history clear nano git'.split(' ').filter((x) => x.startsWith(w)); return { word: w, list: c.map((x) => x + ' ') }; }
    const i = w.lastIndexOf('/'), dir = i >= 0 ? w.slice(0, i + 1) : '', part = w.slice(i + 1);
    let n = []; try { n = fs.readdirSync(this.resolve(dir || '.'), { withFileTypes: true }); } catch {}
    return { word: w, list: n.filter((e) => e.name.toLowerCase().startsWith(part.toLowerCase()) && (part[0] === '.' || e.name[0] !== '.')).map((e) => dir + e.name.replace(/ /g, '\\ ') + (e.isDirectory() ? '/' : ' ')) };
  }

  // ---------- стан для візуалізації ----------
  async repoTop(dir = this.cwd) { const r = await this.git(['rev-parse', '--show-toplevel'], { cwd: dir }); return r.code ? null : path.resolve(r.out.trim()); }
  async view() {
    const v = { cwd: this.virt(this.cwd), tree: null, repo: null };
    const top = await this.repoTop();
    const showRoot = top || (this.cwd.startsWith(this.home) ? this.home : this.root);
    v.treeRoot = this.virt(showRoot); let count = 0;
    const walkT = (d, depth) => {
      let n = []; try { n = fs.readdirSync(d, { withFileTypes: true }); } catch {}
      // поза репозиторієм діє «туман війни»: видно лише шлях до поточної папки та її вміст, без прихованих файлів
      return n.filter((e) => !['.git', '.gitconfig', '.nohooks'].includes(e.name) && (top || e.name[0] !== '.')).sort((a, b) => b.isDirectory() - a.isDirectory() || a.name.localeCompare(b.name)).slice(0, 40).map((e) => {
        count++; const p = path.join(d, e.name), dir = e.isDirectory();
        return { n: e.name, d: dir, cur: p === this.cwd, git: dir && fs.existsSync(path.join(p, '.git')), c: dir && depth < 6 && count < 160 && (top || (this.cwd + path.sep).startsWith(p + path.sep) || path.dirname(p) === this.cwd) ? walkT(p, depth + 1) : [], more: dir && !top && fs.readdirSync(p).length > 0 };
      });
    };
    v.tree = walkT(showRoot, 0); v.rootCur = showRoot === this.cwd;
    if (top) {
      const [st, lg, br] = await Promise.all([
        this.git(['status', '--porcelain=v1', '-b', '-uall'], { cwd: top }),
        this.git(['log', '--all', '--topo-order', '-n', '40', '--format=%h%x1f%p%x1f%D%x1f%s%x1f%an'], { cwd: top }),
        this.git(['branch', '--show-current'], { cwd: top }),
      ]);
      lg.out = this.scrub(lg.out); const L = st.out.split('\n').filter(Boolean), head = L.shift() || '';
      const files = L.map((l) => ({ x: l[0], y: l[1], f: l.slice(3).replace(/^"|"$/g, '') }));
      v.repo = {
        name: path.basename(top), branch: br.out.trim() || 'HEAD (detached)',
        ahead: +(head.match(/ahead (\d+)/)?.[1] || 0), behind: +(head.match(/behind (\d+)/)?.[1] || 0),
        work: files.filter((f) => f.y !== ' ' && !isConf(f)).map((f) => ({ f: f.f, s: f.x === '?' ? 'new' : f.y === 'D' ? 'del' : 'mod' })),
        stage: files.filter((f) => f.x !== ' ' && f.x !== '?' && !isConf(f)).map((f) => ({ f: f.f, s: f.x === 'A' ? 'new' : f.x === 'D' ? 'del' : 'mod' })),
        conf: files.filter(isConf).map((f) => f.f),
        commits: lg.code ? [] : lg.out.split('\n').filter(Boolean).map((l) => { const [h, p, d, s, an] = l.split('\x1f'); return { h, p: p ? p.split(' ') : [], refs: d ? d.split(', ') : [], s, an }; }),
      };
    }
    return v;
  }
}

const isConf = (f) => f.x === 'U' || f.y === 'U' || (f.x === 'A' && f.y === 'A') || (f.x === 'D' && f.y === 'D');
const lines = (t) => { const l = t.replace(/\r/g, '').split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
const endNl = (t) => (t && !t.endsWith('\n') ? t + '\n' : t);
const strip = (t) => t.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
const walk = (p, acc) => { if (fs.statSync(p).isDirectory()) { for (const n of fs.readdirSync(p)) if (n !== '.git') walk(path.join(p, n), acc); } else acc.push(p); return acc; };
function dist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1])); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); }
  return d[a.length][b.length];
}
const HELP = `Команди тренажера:
  pwd  ls  cd  tree  mkdir  touch  echo  cat  nano
  cp  mv  rm  grep  find  head  tail  wc  sort  history  clear
  git <команда> — справжній Git
Стрілка ↑ — попередня команда, Tab — доповнити назву файлу.
Windows-варіанти теж працюють: dir, type, copy, move, del, cls
`;

module.exports = { Shell, ShellError, strip, VHOME, tokenize };
