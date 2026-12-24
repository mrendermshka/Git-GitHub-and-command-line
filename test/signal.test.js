// Сигнали розуміння: пауза без помилок, запитання на час, запізніла відповідь, перезапуск посеред запитання.
const os = require('os'), fs = require('fs'), path = require('path'), { Runner } = require('../shared/engine'), { vary } = require('../shared/content');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gqsig-')), L = vary(1, 'хтось'); let t = 1e12, bad = 0; const ok = (c, m) => { console.log(c ? '  ✓' : '  ✖', m); if (!c) bad = 1; };
  const mk = () => new Runner({ dir: path.join(dir, 'x'), lesson: L, remote: { url: 'https://github.com/a/b.git', mode: 'training', ns: 'a' }, now: () => t });
  let r = mk(); await r.start(); let asked = 0;
  for (let i = 0; i < 6; i++) {
    r.typed({ gap: i < 3 ? 90e3 : 20e3, fix: 0 }); await r.play(L.tasks[i].sol);
    if (r.st.ask) { asked++; let q = r.askOpen(); if (asked === 1) { const was = r.st.ask.q; r = mk(); await r.start(); ok(r.st.ask, 'запитання пережило перезапуск'); q = r.askOpen(); ok(r.st.ask.q !== was, 'після перезапуску запитання інше'); t += 5e3; const a = r.askAnswer(r.st.ask.ord.indexOf(0)); ok(a.ok && q.o[a.right] === L.checks[r.st.know.length && r.st.asked.at(-1)].o[0], 'правильна відповідь зарахована'); } else { t += 40e3; ok(!r.askAnswer(r.st.ask.ord.indexOf(0)).ok, 'запізніла відповідь не рахується'); } }
  }
  const s = r.summary(); ok(asked === 2, 'запитань поставлено: ' + asked); ok(s.sus === 3, 'паузи без помилок: ' + s.sus); ok(s.know.ok === 1 && s.know.n === 2, `перевірки ${s.know.ok} із ${s.know.n}`);
  const pts = s.score; ok(pts === Math.round(s.tasks.reduce((a, x) => a + x.pts, 0)), 'бали від сигналів не залежать'); fs.rmSync(dir, { recursive: true, force: true }); process.exit(bad);
})();
