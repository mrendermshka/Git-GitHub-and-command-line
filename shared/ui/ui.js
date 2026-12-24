// Спільні частини інтерфейсу Master і Slave.
window.UI = (function () {
  const IMG = '../shared/ui/img/';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // мінірозмітка: `код`, **жирний**; ` ``` ` — код із лапками всередині
  const md = (s) => {
    const c = []; let t = esc(s).replace(/` ``` `|`[^`]+`/g, (m) => { c.push(m === '` ``` `' ? '```' : m.slice(1, -1)); return `\u0001${c.length - 1}\u0002`; });
    t = t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>'); return t.replace(/\u0001(\d+)\u0002/g, (_, i) => `<code>${c[i]}</code>`);
  };
  function ansi(s) {
    let o = '', cls = []; for (const p of String(s).split(/(\x1b\[[0-9;]*[A-Za-z])/)) {
      const m = p.match(/^\x1b\[([0-9;]*)m$/); if (m) { for (const c of (m[1] || '0').split(';')) { if (+c === 0) cls = []; else if (+c === 1) cls.push('a1'); else if ((+c >= 30 && +c <= 37) || +c === 90) cls = cls.filter((x) => x === 'a1').concat('a' + c); } continue; }
      if (p.startsWith('\x1b')) continue; if (p) o += cls.length ? `<span class="${cls.join(' ')}">${esc(p)}</span>` : esc(p);
    } return o;
  }
  const promptHtml = (cwd) => `<span class="cwd">${esc(cwd)}</span> <span class="pr">$</span> `;
  const term = (lines) => lines.map((l) => { const m = l.match(/^\x1f([^\x1f]*)\x1f([^\n]*)\n([\s\S]*)$/); return m ? `<div>${promptHtml(m[1])}<span class="cm">${esc(m[2])}</span>\n${ansi(m[3])}</div>` : `<div>${ansi(l)}</div>`; }).join('');

  const LANE = ['#a259ff', '#3b8bff', '#35e0d0', '#ff6bd0', '#ffc857'];
  function graph(commits, { max = 30, w = 420 } = {}) {
    commits = commits.slice(0, max); if (!commits.length) return '<div class="mute" style="font-size:13px">Комітів ще немає</div>';
    const lanes = [], pos = {}, H = 34, X = (l) => 14 + l * 20, Y = (i) => 20 + i * H; let ml = 0;
    commits.forEach((c, i) => {
      let l = lanes.indexOf(c.h); if (l < 0) { l = lanes.indexOf(null); if (l < 0) l = lanes.length; }
      for (let k = 0; k < lanes.length; k++) if (lanes[k] === c.h) lanes[k] = null;
      lanes[l] = null; pos[c.h] = { l, i };
      c.p.forEach((p, k) => { if (lanes.includes(p)) return; if (k === 0) lanes[l] = p; else { let f = lanes.indexOf(null); if (f < 0 || (f === l && lanes[l] !== null)) f = lanes.length; lanes[f] = p; } });
      ml = Math.max(ml, l, lanes.length - 1);
    });
    let e = '', n = ''; const tx = X(Math.min(ml, 6)) + 20;
    commits.forEach((c, i) => {
      const a = pos[c.h], x = X(a.l), y = Y(i);
      c.p.forEach((p, k) => { const b = pos[p], bx = b ? X(b.l) : x, by = b ? Y(b.i) : Y(commits.length) - 6, col = LANE[(k ? (b ? b.l : a.l) : Math.max(a.l, b ? b.l : 0)) % LANE.length]; e += `<path d="${x === bx ? `M${x} ${y}V${by}` : k ? `M${x} ${y}C${x} ${y + H * 0.7} ${bx} ${y + H * 0.3} ${bx} ${y + H}V${by}` : `M${x} ${y}V${by - H}C${x} ${by - H * 0.3} ${bx} ${by - H * 0.7} ${bx} ${by}`}" fill="none" stroke="${col}" stroke-width="2.5" ${b ? '' : 'stroke-dasharray="3 4"'}/>`; });
      const head = c.refs.some((r) => r.startsWith('HEAD')); let rx = tx, refs = '';
      for (const r0 of c.refs.slice(0, 4)) { const r = r0.replace('HEAD -> ', ''), isH = r0.startsWith('HEAD'), rem = r.startsWith('origin/'), W = r.length * 7.1 + 14; if (r === 'origin/HEAD') continue; refs += `<rect x="${rx}" y="${y - 10}" width="${W}" height="19" rx="6" fill="${isH ? '#7a2bff' : rem ? '#0d3b66' : r.startsWith('tag:') ? '#4d3a08' : '#2a1f6b'}"/><text x="${rx + 7}" y="${y + 4}" style="font-size:11.5px;font-family:var(--mono)">${esc(r)}</text>`; rx += W + 5; }
      n += `<circle cx="${x}" cy="${y}" r="${head ? 7.5 : 5.5}" fill="${head ? '#fff' : '#0a0720'}" stroke="${LANE[a.l % LANE.length]}" stroke-width="3"/>${refs}<text x="${rx + 2}" y="${y + 4.5}"><tspan class="hash">${esc(c.h)}</tspan> ${esc(c.s.length > 46 ? c.s.slice(0, 45) + '…' : c.s)}</text>`;
    });
    return `<svg class="graph" width="100%" height="${Y(commits.length) - 8}" style="min-width:${w}px">${e}${n}</svg>`;
  }
  let seen = new Set();
  function tree(v) {
    const now = new Set(); const w = (l, p) => l.map((e) => { const k = p + '/' + e.n; now.add(k); return `<div><span class="${e.d ? 'd' : ''} ${e.cur ? 'cur' : ''} ${seen.size && !seen.has(k) ? 'new' : ''}">${e.d ? '▸ ' : ''}${esc(e.n)}${e.d ? '/' : ''}</span>${e.git ? ' <span class="tag">git</span>' : ''}${e.c.length ? `<div class="kids">${w(e.c, k)}</div>` : e.more ? ' <span class="mute">…</span>' : ''}</div>`; }).join('');
    const h = `<div class="tree"><span class="d ${v.rootCur ? 'cur' : ''}">${esc(v.treeRoot)}</span><div class="kids">${w(v.tree, v.treeRoot) || '<span class="mute">порожньо</span>'}</div></div>`; seen = now; return h;
  }
  const zones = (r) => `<div class="zones"><div class="zone"><h4>Робоча папка</h4>${r.conf.map((f) => `<span class="fchip" style="background:#7a1040;color:#fff">конфлікт: ${esc(f)}</span>`).join('')}${r.work.slice(0, 8).map((f) => `<span class="fchip">${{ new: '+ ', mod: '~ ', del: '− ' }[f.s]}${esc(f.f)}</span>`).join('') || (r.conf.length ? '' : '<span class="mute">чисто</span>')}</div><div class="zone st"><h4>Індекс (git add)</h4>${r.stage.slice(0, 8).map((f) => `<span class="fchip">${{ new: '+ ', mod: '~ ', del: '− ' }[f.s]}${esc(f.f)}</span>`).join('') || '<span class="mute">порожньо</span>'}</div></div>`;
  const view = (v) => { if (!v) return ''; const r = v.repo; return `${r ? `<div class="row wrap" style="margin-bottom:8px"><b>${esc(r.name)}</b><span class="tag">${esc(r.branch)}</span>${r.ahead ? `<span class="tag warn">попереду на ${r.ahead}</span>` : ''}${r.behind ? `<span class="tag bad">позаду на ${r.behind}</span>` : ''}</div>${zones(r)}<div style="overflow-x:auto;margin:10px 0">${graph(r.commits, { max: 16, w: 330 })}</div>` : ''}${tree(v)}`; };

  const logoBar = (L) => `<div class="bar"><img src="${IMG}step.png" alt="IT STEP Academy"><span>${esc(L.ep)}</span><span class="sp"></span><img src="${IMG}git.png" alt="Git"><img class="gh" src="${IMG}github-mark.png" alt="GitHub"></div>`;
  /** x: {me, reveal, counts, votes, demo, can} */
  function slide(L, i, x = {}) {
    const s = L.slides[i]; let b = ''; const h = s.t ? `<h2>${md(s.t)}</h2>` : '', note = s.note ? `<div class="note">${md(s.note)}</div>` : '';
    switch (s.k) {
      case 'hero': b = `<div class="hero"><div class="col" style="gap:1.2em"><h1>${esc(s.t)}</h1><p class="sub">${esc(s.sub)}</p></div><div class="orb">${s.logo ? `<img src="${IMG}${s.logo === 'git' ? 'git' : 'github-mark'}.png" alt="">` : '<span class="cli">&gt;<i></i></span>'}</div></div>`; break;
      case 'points': case 'mission': b = `${h}<ul>${s.items.map((t) => `<li>${md(t)}</li>`).join('')}</ul>${note}`; break;
      case 'cmds': b = `${h}<div class="cmds">${s.rows.map(([c, d]) => `<code>${esc(c)}</code><span>${md(d)}</span>`).join('')}</div>${note}`; break;
      case 'flow': b = `${h}<div class="flow">${s.nodes.map(([t, d], k) => `${k ? '<span class="ar">→</span>' : ''}<div class="n"><b>${esc(t)}</b>${md(d)}</div>`).join('')}</div>${note}`; break;
      case 'compare': b = `${h}<div class="cmp">${[s.l, s.r].map((c) => `<div><h3>${c.logo ? `<img src="${IMG}${c.logo === 'git' ? 'git' : 'github-mark'}.png" alt="">` : ''}${esc(c.t)}</h3><pre>${esc(c.c)}</pre>${md(c.d)}</div>`).join('')}</div>${note}`; break;
      case 'tree': b = `${h}<div class="two"><pre>${esc(s.tree)}</pre><ul>${s.items.map((t) => `<li>${md(t)}</li>`).join('')}</ul></div>`; break;
      case 'graph': b = `${h}<div style="zoom:1.7">${graph(s.commits)}</div>${note}`; break;
      case 'code': b = `${h}<pre>${esc(s.c)}</pre><div class="note">${md(s.d)}</div>`; break;
      case 'talk': b = `<h2>${esc(s.t)}</h2><div class="q">${md(s.q)}</div>`; break;
      case 'poll': b = `<div class="q">${md(s.q)}</div>${poll(s, x)}<div class="note" style="min-height:3em">${x.reveal ? md(s.why) : x.votes != null ? `Відповіли: ${x.votes}` : ''}</div>`; break;
      case 'demo': { const d = x.demo; b = `<h2 style="font-size:1.25em">${esc(s.t)}</h2><div class="say">${d ? md(d.say || 'Дивимось уважно') : 'Викладач готує термінал…'}</div>${d ? `<div class="demo"><div class="term" data-bottom>${term(d.lines)}<div>${promptHtml(d.prompt)}</div></div><div class="panel side">${view(d.view)}</div></div>` : ''}`; break; }
    }
    return `<div class="slide">${logoBar(L)}<div class="body">${b}</div></div>`;
  }
  function poll(s, x) { const tot = (x.counts || []).reduce((a, b) => a + b, 0); return `<div class="poll">${s.o.map((o, k) => `<button data-poll="${k}" ${x.can && !x.reveal ? '' : 'disabled'} class="${x.me === k ? 'me' : ''} ${x.reveal ? (k === s.a ? 'right' : x.me === k ? 'wrong' : '') : ''}">${md(o)}${x.counts ? `<i style="width:${tot ? (x.counts[k] / tot) * 100 : 0}%"></i><span>${x.counts[k]}</span>` : ''}</button>`).join('')}</div>`; }

  function toast(t, kind = '', ms = 3500) { let b = document.getElementById('toasts'); if (!b) { b = document.createElement('div'); b.id = 'toasts'; b.setAttribute('role', 'status'); document.body.append(b); } const d = document.createElement('div'); d.className = 'toast ' + kind; d.innerHTML = md(t); b.append(d); while (b.children.length > 3) b.firstChild.remove(); setTimeout(() => d.remove(), ms); }
  const clock = (ms) => { const n = ms < 0, s = Math.floor(Math.abs(ms) / 1000); return `${n ? '−' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c}`;
  /** Оновлює вміст, лише якщо він змінився (щоб не збивати фокус і прокрутку) */
  const set = (el, html) => { if (!el || el._h === html) return false; el._h = html; el.innerHTML = html; el.querySelectorAll('[data-bottom]').forEach((t) => (t.scrollTop = t.scrollHeight)); return true; };

  // звук
  let ac, muted = localStorage.getItem('mute') === '1';
  const tone = (f, d, type = 'sine', v = 0.09, at = 0, to) => { if (muted) return; try { ac ??= new AudioContext(); const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02); } catch {} };
  const sfx = { step: () => { tone(880, 0.1); tone(1320, 0.14, 'sine', 0.08, 0.07); }, done: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.24, 'triangle', 0.11, i * 0.08)), win: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.45, 'triangle', 0.1, i * 0.1)), err: () => tone(150, 0.16, 'sawtooth', 0.05), msg: () => { tone(700, 0.08, 'sine', 0.09); tone(1050, 0.12, 'sine', 0.08, 0.08); }, go: () => tone(220, 0.5, 'sawtooth', 0.06, 0, 880) };
  return { esc, md, ansi, term, promptHtml, graph, tree, view, slide, poll, toast, clock, plural, set, sfx, IMG, get muted() { return muted; }, mute() { muted = !muted; localStorage.setItem('mute', muted ? '1' : '0'); return muted; } };
})();
