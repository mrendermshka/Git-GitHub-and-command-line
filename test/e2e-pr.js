// Уроки 7 і 8 через інтерфейс: nano, Pull Request, теорія, оцінка, сертифікат. node test/e2e-pr.js <7|8> [тека знімків]
const { App, sleep } = require('./drive'), fs = require('fs'), os = require('os'), path = require('path');
const n = +process.argv[2] || 7, out = process.argv[3] || path.join(os.tmpdir(), 'gq-shots'); fs.mkdirSync(out, { recursive: true }); const P = (f) => path.join(out, f), L = require('../shared/content').vary(n, 2);
(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gqpr-')), port = 47920 + n * 2, env = { GQ_PORT: String(port), GQ_UDP: String(port + 1), GQ_VARY: '2' }, ok = (c, t) => { console.log(c ? '  ✓' : '  ✖', `[${n}]`, t); if (!c) process.exitCode = 1; };
  const M = new App('master', { data: base + '/m', port: 9400 + n * 10, env }), A = new App('slave', { data: base + '/a', port: 9401 + n * 10, env }), shot = new Set(); A.askShot = P(n + '-ask.png');
  const once = async (k, x, f) => { if (!shot.has(k)) { shot.add(k); await x.shot(P(`${n}-${f || k}.png`)); } };
  try {
    await Promise.all([M.start(), A.start()]); await Promise.all([M.size(1440, 810), A.size(1440, 810)]);
    await M.fill('#te', 'Тестовий Викладач'); await M.fill('#gr', 'С-Тест'); await M.click(`[data-les="${n}"]`); await M.click('#go'); await M.wait(`document.querySelector('#ph')`);
    await A.wait(`document.querySelector('#hs')`); await A.fill('#nm', 'Олена Коваль'); await A.fill('#hs', '127.0.0.1:' + port); await A.click('#jf .btn.lg'); await A.wait(`document.querySelector('.lobby')`);
    await M.click('[data-phase=show]'); await M.click('[data-phase=practice]'); await sleep(300); await M.ev(`document.querySelector('[data-do=phaseY]')?.click()`);
    await A.click('[data-do=askTrain]'); await M.click('[data-train]'); await A.click('[data-do=train]'); await A.wait(`document.querySelector('#cmd')`, 40000);
    const cur = () => A.ev(`document.querySelectorAll('.path span.on').length`);
    for (let i = 0; i < L.tasks.length; i++) {
      const T = L.tasks[i];
      if (T.type === 'test') { await A.click('[data-do=test]'); for (let k = 0; k < T.q.length; k++) await A.click(`[data-tq="${k}"] [data-poll="${T.q[k].a}"]`); await once('test', A); await A.click('[data-do=testSend]'); }
      else for (const c of T.sol) {
        if (c.w) { await A.cmd1('nano ' + c.w); await A.wait(`document.querySelector('.nano textarea')`); await once('nano', A); await A.ev(`document.querySelector('.nano textarea').value=${JSON.stringify(c.c)}`); await A.click('[data-n=s]'); await sleep(80); await A.wait(`!document.querySelector('.busy')`); }
        else if (c.pr) { await A.click('[data-do=pr]'); await A.wait(`document.querySelector('#pt')`, 40000); await A.ev(`(()=>{const s=document.querySelector('#ph');s.value=${JSON.stringify(c.pr.head)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await once('pr-new', A); await A.fill('#pt', c.pr.title); await A.fill('#pd', c.pr.body); await A.click('[data-do=prCreate]'); await A.wait(`document.querySelector('[data-merge]')`, 40000); await once('pr-open', A); await A.ev(`document.querySelector('.modal [data-do=close]')?.click()`); }
        else if (typeof c === 'object') { await A.click('[data-do=pr]'); await A.wait(`document.querySelector('[data-merge]')`, 40000); await once('pr-merge', A); await A.click('[data-merge]'); await sleep(200); await A.wait(`!document.querySelector('[data-merge]')`, 40000); await A.ev(`document.querySelector('.modal [data-do=close]')?.click()`); }
        else await A.cmd1(c.replace('{url}', await A.ev(`(document.querySelector('#crd').innerText.match(/https:\\/\\/github\\.com[^\\s»]+/) || [''])[0]`)));
      }
      try { await A.wait(`document.querySelectorAll('.path span.on').length>=${i + 1}`, 40000); } catch { ok(false, `завдання ${i + 1} «${T.t}» не зараховано (${await cur()})`); break; }
      if (i === 4) await A.shot(P(n + '-work.png'));
    }
    ok((await cur()) === L.tasks.length, `швидких перевірок: ${A.asked}, усі завдання пройдено через інтерфейс (${await cur()})`); await sleep(2200); await A.shot(P(n + '-done.png'));
    await M.click('[data-phase=results]'); await sleep(200); await M.ev(`document.querySelector('[data-do=phaseY]')?.click()`); await M.wait(`document.querySelector('[data-gr]')`); const g = await M.ev(`document.querySelector('[data-gr]').value`); ok(g === '12', 'пропонована оцінка ' + g);
    await M.click('[data-do=gradeAll]'); await A.wait(`document.querySelector('.grade')?.innerText.includes('Твоя оцінка')`); await sleep(400); if (n === 8) ok(await A.ev(`!!document.querySelector('#cert')`), 'сертифікат є'); await A.shot(P(n + '-result.png')); await M.shot(P(n + '-mresult.png'));
    for (const x of [M, A]) ok(!x.errs.length, `${x.which}: без помилок у консолі ${x.errs.join(' | ').slice(0, 400)}`);
  } catch (e) { ok(false, e.stack); for (const x of [M, A]) { try { await x.shot(P(`${n}-fail-${x.which}.png`)); } catch {} if (x.errs?.length) console.log(x.errs.slice(0, 3)); } } finally { await Promise.all([M.stop(), A.stop()]); await sleep(500); try { fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
})();
