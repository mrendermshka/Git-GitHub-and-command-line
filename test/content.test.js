// Проходить кожен урок еталонними розв'язками на справжньому git.
const fs = require('fs'), os = require('os'), path = require('path');
// Без аргументів: усі уроки паралельно (до 4 процесів). З номерами: лише ці уроки.
if (process.argv.length < 3) {
  const { spawn } = require('child_process'), q = [4, 7, 5, 6, 8, 3, 2, 1]; let bad = 0, live = 0;
  const next = () => { if (!q.length) { if (!live) { console.log(bad ? 'Є ПОМИЛКИ' : 'УСІ УРОКИ ГАРАЗД'); process.exit(bad); } return; } const n = q.shift(); live++; let o = ''; const p = spawn(process.execPath, [__filename, String(n)]); p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d)); p.on('close', (c) => { live--; if (c) bad = 1; process.stdout.write(o.replace(/УСЕ ГАРАЗД\n/, '')); next(); }); };
  for (let i = 0; i < 4; i++) next(); return;
}
const { Runner } = require('../shared/engine'); const { strip } = require('../shared/shell');
const only = process.argv.slice(2).map(Number), URL = 'https://github.com/agent/repo.git';
(async () => {
  let bad = 0; const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gqtest-'));
  for (let n = 1; n <= 8; n++) {
    if (only.length && !only.includes(n)) continue;
    if (!fs.existsSync(path.join(__dirname, `../shared/content/lesson${n}.js`))) continue;
    const L = require('../shared/content').vary(n, +(process.env.GQ_V ?? 1)), t0 = Date.now();
    const mk = () => new Runner({ dir: path.join(base, 'L' + n), lesson: L, remote: { url: URL, mode: 'training', ns: 'tester' } });
    let r = mk(); const err = (m) => { bad++; console.log(`  ✖ L${n}: ${m}`); };
    try { await r.start(); } catch (e) { err('start: ' + e.message); continue; }
    for (let i = 0; i < L.tasks.length; i++) {
      const T = L.tasks[i]; if (r.st.cur !== i) { err(`очікував завдання ${i + 1}, а зараз ${r.st.cur + 1}`); break; }
      if (T.type === 'test') { const x = await r.submitTest(T.q.map((q) => q.a)); if (!x.right.every(Boolean)) err('test'); continue; }
      if (T.cd !== undefined || i === 0 || T.setup) { await r.evaluate(); if (T.s.length && r.st.tasks[i].steps.every(Boolean)) err(`${i + 1} «${T.t}» виконане без дій`); if (r.st.cur !== i) break; }
      // скидання посеред завдання + перезапуск програми
      const half = T.sol.slice(0, Math.floor(T.sol.length / 2)); await r.play(half);
      if (r.st.cur === i && !half.some((x) => /push|pull/.test(x.w ? '' : String(x))) ) { if (i % 2) { const keep = JSON.stringify(r.st.tasks[i].steps); r = mk(); await r.start(); if (JSON.stringify(r.st.tasks[i].steps) !== keep) err('втрачено прогрес після перезапуску'); await r.play(T.sol.slice(half.length)); } else { await r.reset(); await r.play(T.sol); } } else await r.play(T.sol.slice(half.length));
      if (!r.st.tasks[i].done) { err(`${i + 1} «${T.t}» не зараховано: кроки ${JSON.stringify(r.st.tasks[i].steps)}\n` + strip(r.st.lines.slice(-8).join('').replace(/\x1f/g, '|'))); break; }
      if (r.st.ready < r.st.cur) { try { await r.prepare(); } catch (e) { err('setup: ' + e.message); break; } }
    }
    const s = r.summary(); if (!s.finished || s.score !== 100) err(`фініш=${s.finished} бали=${s.score}`);
    console.log(`Урок ${n}: ${s.tasks.filter((t) => t.done).length}/${L.tasks.length} завдань, ${s.score} балів, оцінка ${s.grade}, ${((Date.now() - t0) / 1000).toFixed(0)} с`);
    // демонстрація викладача
    const demo = L.slides.find((x) => x.k === 'demo'); if (demo) {
      const d = new Runner({ dir: path.join(base, 'D' + n), lesson: { n: 0, tasks: [{ t: '', s: [['', () => false]], sol: [], setup: demo.setup }] }, remote: { url: 'https://github.com/nova-studio/nova.git', mode: 'training', ns: 'teacher' } });
      await d.start(); for (const x of demo.script) { let q; if (x.w) q = await d.save(x.w, x.t); else q = await d.exec(x.c); if (q.code && !/помилк|відхил|конфлікт/i.test(x.say)) err(`демо «${x.c}»: ${strip(q.out)}`); if (x.show) console.log(strip(q.out)); }
      const over = [...L.quiz, ...L.slides.filter((x) => x.k === 'poll')].filter((q) => !(q.a >= 0 && q.a < q.o.length)); if (over.length) err('опитування');
    }
  }
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }); console.log(bad ? `ПОМИЛОК: ${bad}` : 'УСЕ ГАРАЗД'); process.exit(bad ? 1 : 0);
})();
