// Коротка перевірка справжнього повноекранного режиму (близько 10 с займає екран). node test/kiosk-check.js [exe студента]
const { App, sleep } = require('./drive'), { LessonServer } = require('../master/server'), fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gqk-')), srv = new LessonServer({ dir: base + '/m', port: 47950, udp: 47951 }); await srv.listen(); srv.open({ lesson: 1, group: 'Т', teacher: 'Т' }); srv.allowTrainingAll(true);
  const A = new App('slave', { data: base + '/a', port: 9450, env: { GQ_WINDOWED: '0', GQ_PORT: '47950', GQ_UDP: '47951' }, cmd: process.argv[2] }); let bad = 0; const ok = (c, t) => { console.log(c ? '  ✓' : '  ✖', t); if (!c) bad = 1; };
  const size = () => A.ev('[innerWidth, innerHeight, screen.width, screen.height].join()'), full = async () => { const [w, h, W, H] = (await size()).split(',').map(Number); return w === W && h === H; };
  try {
    await A.start(); await A.fill('#nm', 'Кіоск Тест'); await A.fill('#hs', '127.0.0.1:47950'); await A.click('#jf .btn.lg'); await A.wait(`document.querySelector('.lobby')`); ok(!(await full()), 'до практики звичайне вікно ' + (await size()));
    srv.setPhase('practice'); await A.click('[data-do=train]'); await A.wait(`document.querySelector('#cmd')`); await sleep(1200); ok(await full(), 'практика на весь екран ' + (await size()));
    await A.cmd1('pwd'); srv.setPhase('quiz'); await sleep(1200); ok(!(await full()), 'після практики повноекранний режим вимкнено ' + (await size()));
  } catch (e) { ok(false, e.message); } finally { await A.stop(); await srv.close(); await sleep(400); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); process.exit(bad); }
})();
