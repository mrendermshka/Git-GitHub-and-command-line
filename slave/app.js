(function () {
  const $ = (q, r = document) => r.querySelector(q), { esc, md, set, sfx, toast, clock, plural, IMG } = UI, call = (n, ...a) => window.api.call(n, ...a);
  const app = $('#app'), over = $('#over'); let vn = '', askQ = null, idle = Date.now(), gap = 0, fix = 0, C, S = {}, scr = '', modal = null, nano = null, busy = false, hi = -1, hist = [], quizA = [], testA = {}, linkMsg = '', linking = false, prevPhase = '', asked = false;
  const L = () => C.lessons[(S.srv?.lesson || 1) - 1], now = () => Date.now() + (S.skew || 0);
  const logos = `<div class="logos"><img src="${IMG}step.png" alt="IT STEP Academy"><img src="${IMG}git.png" alt="Git"><img class="gh" src="${IMG}github.png" alt="GitHub"></div>`;
  const working = () => scr === 'work';

  window.api.on((m) => {
    if (m.msg) { sfx.msg(); toast('**Викладач:** ' + m.msg, 'warn', 12000); return; }
    if (m.nopaste) return noPaste(); if (m.askExit) return askExit();
    S = m; if (m.vn && m.vn !== vn) { const k = (vn = m.vn); call('lesson').then((l) => { if (vn === k) { C.lessons[l.n - 1] = l; app._h = null; render(); } }); return; } render();
  });
  function route() {
    const v = S.srv; if (!v || S.conn === 'kicked') return S.conn === 'on' && S.wait ? 'wait' : S.conn === 'kicked' ? 'kicked' : 'join';
    if (v.breakEnds) return 'break';
    if (v.phase === 'start') return 'lobby'; if (v.phase === 'show') return 'show'; if (v.phase === 'practice') return S.stage === 'work' ? 'work' : S.stage === 'choice' ? 'choice' : S.stage === 'load' ? 'load' : 'repo';
    if (v.phase === 'quiz') return 'quiz'; return 'results';
  }
  function render() {
    const r = route(); if (r !== scr) { scr = r; app._h = null; app.innerHTML = ''; modal = null; nano = null; testA = {}; askQ = null; clearTimeout(askT); idle = Date.now(); gap = fix = 0; $('#fx').innerHTML = ''; paint(); if (r === 'work') sfx.go(); if (r === 'quiz') quizA = S.srv.you.quiz || []; build[r]?.(); }
    if (prevPhase !== S.srv?.phase) { prevPhase = S.srv?.phase; if (prevPhase === 'results') sfx.win(); }
    upd[scr]?.(); lost();
  }
  const top = (extra = '') => `<div class="top">${logos}<div class="hide"><h1>${esc(S.srv ? L().title : 'GitQuest')}</h1><div class="mute">${S.srv ? `${esc(S.srv.group)} · ${esc(S.srv.teacher)}` : ''}</div></div><span class="sp"></span>${extra}<span class="tag num" data-clock></span><button class="icon ${S.srv?.you.hand ? 'on' : ''}" data-do="hand" title="Покликати викладача" aria-label="Покликати викладача">✋</button><button class="icon" data-do="mute" title="Звук" aria-label="Звук">${UI.muted ? '🔇' : '🔊'}</button></div>`;
  function lost() { let e = $('.lost'); const need = S.srv && (S.conn === 'lost' || S.conn === 'try'); if (need && !e) { e = document.createElement('div'); e.className = 'lost tag warn'; e.textContent = 'Зв’язок із викладачем перервався. Працюй далі: усе зберігається, програма під’єднається сама'; document.body.append(e); } else if (!need && e) e.remove(); }

  // ---------- екрани ----------
  const build = {
    join() {
      app.innerHTML = `<div class="fill"><div class="join"><div><h1>Git<span>Quest</span></h1><p class="lead">Термінал, Git і GitHub — у восьми епізодах. Врятуй студію Nova, друкуючи справжні команди.</p>${logos}</div>
      <form class="panel col" id="jf"><div><label for="nm">Ім’я та прізвище</label><input id="nm" maxlength="60" autocomplete="off" value="${esc(S.name || '')}" placeholder="Олена Коваль"></div><div id="fnd" class="col"></div><div><label for="hs">Адреса викладача</label><input id="hs" class="mono" autocomplete="off" value="${esc(S.host || '')}" placeholder="26.10.20.30"></div><div id="je" class="tag bad" style="display:none;white-space:normal"></div><button class="btn lg">Приєднатися</button><button type="button" class="btn ghost sm" data-do="quit">Закрити програму</button></form></div></div>`;
      $('#jf').onsubmit = (e) => { e.preventDefault(); join($('#hs').value); }; ($('#nm').value ? $('#hs') : $('#nm')).focus();
    },
    wait() { app.innerHTML = `${top()}<div class="center"><div><h2>Ти на місці!</h2><p class="mute">Щойно викладач розпочне урок, він з’явиться тут.</p></div></div>`; },
    kicked() { app.innerHTML = '<div class="center"><div><h2>GitQuest відкрито в іншому вікні</h2><p class="mute">Під твоїм ім’ям щойно під’єднались ще раз. Закрий це вікно.</p><br><button class="btn" data-do="quit">Закрити</button></div></div>'; },
    lobby() { app.innerHTML = `<div id="tp"></div><div class="fill"><div class="lobby"><div class="panel col"><span class="tag" style="align-self:start">${esc(L().ep)}</span><h2>${esc(L().title)}</h2><p>${esc(L().goal)}</p><b>Після уроку ти скажеш:</b><div class="col" style="gap:6px">${L().outcomes.map((o) => `<div>${md(o)}</div>`).join('')}</div></div><div class="panel col" id="nms"></div><div class="wide" id="sc"></div></div></div>`; },
    show() { app.innerHTML = '<div style="flex:1;min-height:0;padding:14px;display:flex"><div class="stage" id="stg" style="flex:1"></div></div>'; },
    load() { app.innerHTML = `${top()}<div class="center"><div><h2>Готуємо твій термінал…</h2><p class="mute">Кілька секунд.</p></div></div>`; },
    choice() { app.innerHTML = `${top()}<div class="center"><div class="col" style="align-items:center"><h2>Ти вже проходив цей урок</h2><p class="mute">На цьому комп’ютері збережено твій попередній прогрес.</p><div class="row"><button class="btn lg" data-do="resumeOld">Продовжити</button><button class="btn lg ghost" data-do="startOver">Почати заново</button></div></div></div>`; },
    repo() {
      app.innerHTML = `${top()}<div class="fill"><div class="panel" style="max-width:840px;margin:0 auto;padding:28px"><div class="row"><img src="${IMG}github.png" alt="GitHub" style="height:34px"><span class="sp"></span><span class="tag">Крок перед завданнями</span></div><h2 style="margin:18px 0 16px">Під’єднай свій репозиторій</h2><ol class="steps">
      <li><div><b>Створи новий репозиторій.</b> Вибери <b>Public</b> і нічого не додавай: без README, .gitignore та ліцензії.<div class="row wrap" style="margin-top:8px"><button class="btn" data-do="openNew">Відкрити GitHub</button><button class="btn ghost" data-do="openSignup">Ще не маю акаунта</button></div></div></li>
      <li><div><b>Скопіюй його адресу</b> з рядка браузера і встав сюди.<div class="row" style="margin-top:8px"><input id="ru" class="mono" autocomplete="off" aria-label="Адреса репозиторію" placeholder="https://github.com/nick/gitquest-${L().n}"><button class="btn" id="rb" data-do="link">Перевірити</button></div></div></li>
      <li><div><b>Увійди в GitHub</b>, якщо відкриється вікно входу. Пароль вводиш лише на сайті GitHub.</div></li></ol><div id="rm" style="margin-top:16px"></div><div id="tr" class="row wrap" style="margin-top:14px"></div></div></div>`;
      $('#ru').onkeydown = (e) => { if (e.key === 'Enter') act.link(); };
    },
    work() {
      app.innerHTML = `<div class="top">${logos}<div class="path" id="pth"></div><span class="tag num" id="scr"></span><span class="tag num" data-clock></span><button class="icon" id="hnd" data-do="hand" title="Покликати викладача" aria-label="Покликати викладача">✋</button><button class="icon" data-do="mute" title="Звук" aria-label="Звук">${UI.muted ? '🔇' : '🔊'}</button><button class="btn ghost sm" data-do="exit">Вийти</button></div>
      <div class="work"><div class="panel card" id="crd"></div><div class="mid" id="mid"><div class="row" id="prb" style="display:none"><button class="btn sm" data-do="pr"><span class="row" style="gap:7px"><img src="${IMG}github-mark.png" alt="" style="height:16px">Pull Request</span></button><span class="mute" style="font-size:13px">рецензія та злиття гілки</span></div><div class="term" id="trm"><div id="out"></div><div class="inp"><span id="prm"></span><input id="cmd" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Команда" maxlength="1000"></div></div><div class="mute" id="tip" style="font-size:13px;min-height:20px">↑ — попередня команда · Tab — доповнити назву</div></div><div class="panel side" id="vw"></div></div>`;
      const i = $('#cmd'); i.onkeydown = key; i.oninput = () => { $('#tip').innerHTML = /^[а-яіїєґ]/i.test(i.value) ? '<b style="color:var(--warn)">Увімкнено українську розкладку. Перемкни: Win + Пробіл</b>' : '↑ — попередня команда · Tab — доповнити назву'; };
      $('#trm').onmouseup = () => { if (!String(getSelection())) i.focus(); }; call('history').then((h) => (hist = h)); setTimeout(() => i.focus(), 50); if (S.resumed) toast('Прогрес відновлено. Продовжуй!', 'ok');
    },
    quiz() { app.innerHTML = `${top()}<div class="fill"><div class="quiz"><h2 style="font-size:28px">Що сьогодні навчились?</h2><div id="qz" class="quiz"></div><div class="panel col"><label for="rf"><b>${esc(L().reflect[0])}</b></label><textarea id="rf" rows="2" maxlength="400" placeholder="Одне-два речення"></textarea><button class="btn" style="align-self:start" data-do="quizSend">Надіслати</button></div></div></div>`; },
    results() { app.innerHTML = '<div id="tp"></div><div class="fill"><div id="rs"></div></div>'; },
    break() { app.innerHTML = `<div class="center"><div><h2>Перерва</h2><div class="big num" id="bk"></div><p class="mute">Відпочинь від екрана, випий води. Прогрес збережено.</p></div></div>`; },
  };
  const upd = {
    join() { set($('#fnd'), S.found.length ? `<label>Знайдено в мережі</label>${S.found.map((f) => `<button type="button" class="found" data-join="${esc(f.host)}"><span class="col" style="gap:0"><b>Урок ${f.lesson}. ${esc(f.title)}</b><span class="mute">${esc(f.teacher)} · ${esc(f.group)}</span></span><span class="sp"></span><span class="tag">${esc(f.host)}</span></button>`).join('')}` : '<span class="mute" style="font-size:13.5px">Шукаю урок у мережі… Якщо не з’явиться, введи адресу з екрана викладача.</span>'); const e = $('#je'), t = S.conn === 'try' ? 'З’єднуюсь…' : S.conn !== 'off' ? S.err : ''; e.textContent = t; e.style.display = t ? '' : 'none'; e.className = 'tag ' + (S.conn === 'try' ? '' : 'bad'); },
    lobby() { set($('#tp'), top()); set($('#nms'), `<h2 style="font-size:19px">На уроці ${S.srv.names.length}</h2><div class="names">${S.srv.names.map((n) => `<span class="tag ${n === S.name ? 'ok' : ''}">${esc(n)}</span>`).join('')}</div>`); set($('#sc'), star()); },
    show() { const v = S.srv; set($('#stg'), UI.slide(L(), v.slide, { me: v.you.poll, reveal: v.reveal, counts: v.counts, votes: v.votes, demo: v.demo, can: true })); if (v.showcase) set(over, `<div class="modal"><div class="panel">${star()}</div></div>`); else if (!modal) set(over, ''); },
    repo() { const y = S.srv.you; set($('#rm'), linking ? '<span class="tag">Перевіряю доступ… Якщо відкрилось вікно входу, увійди в GitHub</span>' : linkMsg || S.err ? `<div class="tag bad" style="white-space:normal;padding:9px 13px">${esc(linkMsg || S.err)}</div>` : ''); $('#rb').disabled = linking; set($('#tr'), y.training ? '<button class="btn ok" data-do="train">Працювати на навчальному сервері</button><span class="mute">Викладач дозволив: команди ті самі, GitHub не потрібен.</span>' : `<button class="btn ghost sm" data-do="askTrain" ${asked ? 'disabled' : ''}>GitHub не працює</button><span class="mute" style="font-size:13px">Викладач зможе ввімкнути навчальний режим.</span>`); },
    work: updWork,
    quiz() { const y = S.srv.you.quiz; set($('#qz'), L().quiz.map((q, i) => `<div class="panel col"><b>${md(q.q)}</b><div data-q="${i}">${UI.poll(q, { me: y ? y[i] : quizA[i], reveal: !!y && !q.open, can: !y })}</div></div>`).join('')); },
    results: updResults,
  };
  const star = () => (S.srv.showcase ? `<div class="panel col" style="padding:20px;border-color:var(--warn)"><span class="tag warn" style="align-self:start">Робота, на яку варто глянути</span><h2 style="font-size:24px">${esc(S.srv.showcase.name)}</h2><div>${esc(S.srv.showcase.text)}</div>${S.srv.showcase.repo ? `<code>${esc(S.srv.showcase.repo)}</code>` : ''}</div>` : '');

  // ---------- швидка перевірка: що зробить ця команда? ----------
  let askT = 0;
  function askSoon() { if (!S.prac?.ask || askQ || modal || nano || !S.srv || S.srv.breakEnds) return; askQ = { wait: true }; askT = setTimeout(async () => { const q = await call('askOpen'); if (scr !== 'work' || !q) { askQ = null; return; } askQ = { ...q, end: Date.now() + q.ms }; $('#cmd')?.blur(); sfx.msg(); askWin(); askTick(); }, 2100); }
  function askWin() {
    const a = askQ, r = a.r; modal = `<div class="modal"><div class="panel ask" style="width:min(720px,96vw)"><div class="row"><span class="tag">Швидка перевірка</span><span class="sp"></span><b class="num" id="aq" style="font-size:22px"></b></div><div class="abar"><i id="ab"></i></div><h2 style="margin:4px 0 18px;line-height:1.4">${md(a.q)}</h2><div class="poll">${a.o.map((o, i) => `<button data-ask="${i}" ${r ? 'disabled' : ''} class="${r ? (i === r.right ? 'right' : i === a.me ? 'wrong' : '') : ''}">${md(o)}</button>`).join('')}</div>${r ? `<div class="hint" style="margin-top:16px"><h4>${r.ok ? 'Так!' : a.me == null ? 'Час вийшов' : 'Ні, запам’ятай'}</h4>${md(r.e)}</div><button class="btn" style="margin-top:16px" data-do="askDone">Далі</button>` : '<p class="mute" style="margin-top:14px">Відповідай сам: на бали не впливає, викладач бачить, що варто пояснити.</p>'}</div></div>`; paint();
  }
  function askTick() { const a = askQ; if (!a || a.wait || a.r || scr !== 'work') return; const l = a.end - Date.now(); if (l <= 0) return askSend(null); if ($('#aq')) { $('#aq').textContent = Math.ceil(l / 1000); $('#ab').style.width = (l / a.ms) * 100 + '%'; } setTimeout(askTick, 150); }
  async function askSend(i) { const a = askQ; if (!a || a.r || a.sent) return; a.sent = true; a.me = i; const r = await call('askAnswer', i); if (askQ !== a || !r) return; a.r = r; r.ok ? sfx.done() : sfx.err(); askWin(); $('[data-do=askDone]')?.focus(); }

  function updWork() {
    const p = S.prac; if (!p) return; document.body.dataset.ask = p.ask ? '1' : ''; askSoon(); const T = L().tasks, sm = p.sum, n = p.now, t = n && T[n.i];
    set($('#pth'), T.map((x, i) => `${i ? `<i class="${sm.tasks[i - 1].done ? 'on' : ''}"></i>` : ''}<span class="${x.bonus ? 'star' : ''} ${sm.tasks[i].skipped ? 'skip' : sm.tasks[i].done ? 'on' : n?.i === i ? 'now' : ''}" title="${esc(x.t)}">${x.bonus ? '★' : i + 1}</span>`).join(''));
    set($('#scr'), `${sm.score} / 100`); $('#hnd').classList.toggle('on', !!S.srv?.you.hand);
    if (set($('#out'), UI.term(S.lines || []))) { const e = $('#trm'); e.scrollTop = e.scrollHeight; }
    set($('#prm'), UI.promptHtml(p.prompt)); if (p.view) set($('#vw'), UI.view(p.view)); $('#prb').style.display = t?.pr ? '' : 'none';
    let h;
    if (S.setupError) h = `<h2>Немає доступу до GitHub</h2><p class="b">${S.setupError === 'network' ? 'Схоже, зник інтернет.' : S.setupError === 'auth' ? 'Треба ще раз увійти в GitHub.' : esc(S.setupError)}</p><button class="btn" data-do="${S.setupError === 'auth' ? 'relogin' : 'retry'}">${S.setupError === 'auth' ? 'Увійти в GitHub' : 'Спробувати ще раз'}</button>${trainBtn()}`;
    else if (!n) h = `<h2>Місію виконано!</h2><p class="b">Усі завдання позаду. Результат: <b>${sm.score}</b> зі 100.</p>${pubInfo()}<p class="b">Поки інші завершують, допоможи сусідові — словами, а не руками.</p>`;
    else {
      const goals = t.type === 'test' ? '' : `<div class="goals">${t.steps.map((s, i) => `<div class="${n.steps[i] ? 'ok' : n.steps.slice(0, i).every(Boolean) ? 'now' : ''}"><span>${md(url(s))}</span></div>`).join('')}</div>`;
      h = `${t.bonus && sm.core ? '<span class="tag ok" style="align-self:start">Основне готово! Бонус +3</span>' : `<span class="tag" style="align-self:start">${t.bonus ? 'Бонус' : `Завдання ${n.i + 1} із ${T.filter((x) => !x.bonus).length}`}</span>`}<h2>${esc(t.t)}</h2><p class="b">${md(url(t.b))}</p>${goals}${t.type === 'test' ? '<button class="btn" data-do="test">Відкрити тест</button>' : ''}<div id="hb" class="col"></div><span class="sp"></span>${t.type === 'test' ? '' : '<button class="btn ghost sm" data-do="reset" style="align-self:start">Почати завдання заново</button>'}`;
    }
    if (set($('#crd'), h)) $('#hb') && ($('#hb')._h = null); hintBox();
  }
  const url = (s) => s.replace(/\{url\}/g, S.prac?.sum.repo ? S.prac.sum.repo : ''), trainBtn = () => (S.srv?.you.training ? '<button class="btn ok" data-do="train">Перейти на навчальний сервер</button>' : '<button class="btn ghost" data-do="askTrain">Попросити навчальний режим</button>');
  const pubInfo = () => { const r = S.prac?.sum; if (!r || r.mode === 'training') return '<p class="mute">Робота на навчальному сервері.</p>'; return S.pub === 'run' ? '<span class="tag">Надсилаю роботу на GitHub…</span>' : r.published === 'error' ? '<span class="tag bad">Робота ще не на GitHub</span><button class="btn sm" data-do="republish">Надіслати ще раз</button>' : `<div class="row wrap"><span class="tag ok">Робота на GitHub</span>${S.kiosk ? '' : '<button class="btn ghost sm" data-do="openRepo">Відкрити репозиторій</button>'}</div>`; };
  let stuckBase = { k: '', v: 0, at: 0 };
  function hintBox() {
    const b = $('#hb'), n = S.prac?.now; if (!b || !n) return; const k = n.i + ':' + n.stuck; if (stuckBase.k !== k) stuckBase = { k, v: n.stuck, at: Date.now() };
    const st = stuckBase.v + (S.srv?.phase === 'practice' && !S.srv.breakEnds ? Date.now() - stuckBase.at : 0), H = 300e3, Z = 600e3; let h = '';
    if (n.hint) h += `<div class="hint"><h4>Підказка</h4>${md(url(n.hint))}</div>`; else if (st >= H) h += `<button class="btn" data-do="hint">Показати підказку (−${L().exam ? 40 : 20} % балів)</button>`; else h += `<span class="mute" style="font-size:13.5px">Підказка відкриється через ${clock(H - st)} без просування</span>`;
    if (n.sol) h += `<div class="hint"><h4>Розв’язок — надрукуй його сам</h4><pre>${n.sol.map((x) => esc(url(x))).join('\n')}</pre></div>`; else if (n.hint && !L().exam) h += st >= Z ? '<button class="btn ghost sm" data-do="solution">Показати розв’язок (−60 % балів)</button>' : `<span class="mute" style="font-size:13.5px">Розв’язок — через ${clock(Z - st)}</span>`;
    if (st >= Z) h += '<button class="btn ghost sm" data-do="skip">Пропустити (0 балів)</button>'; set(b, h);
  }
  function updResults() {
    const y = S.srv.you, sm = S.prac?.sum, l = L(), T = l.tasks; set($('#tp'), top());
    const cert = l.exam && y.grade ? `<div class="panel wide" id="cert" style="grid-column:1/-1"><div class="logos"><img src="${IMG}step.png" alt=""><img src="${IMG}git.png" alt=""><img src="${IMG}github-mark.png" alt=""></div><div class="mute">Сертифікат</div><h2>${esc(S.name)}</h2><p style="font-size:18px">пройшов(-ла) курс «Командний рядок, Git і GitHub» та отримує титул <b>Хранитель коду</b></p><p class="mute" style="margin-top:14px">${new Date().toLocaleDateString('uk-UA')} · ${esc(S.srv.teacher)}</p></div><div style="grid-column:1/-1"><button class="btn" data-do="cert">Зберегти сертифікат</button></div>` : '';
    set($('#rs'), `<div class="res">${cert}<div class="panel grade"><b>${y.grade ? 'Твоя оцінка' : 'Твій результат'}</b><div class="g num">${y.grade ?? sm?.score ?? '—'}</div><div class="mute">${y.grade ? `${sm?.score ?? 0} балів зі 100` : 'балів зі 100. Викладач перевіряє роботу'}</div>${y.star ? '<br><span class="tag warn">Відзнака за активність</span>' : ''}${y.comment ? `<p style="margin-top:14px">«${esc(y.comment)}»</p>` : ''}<div class="col" style="margin-top:18px;align-items:center">${sm ? pubInfo() : ''}</div></div>
    <div class="col"><div class="panel"><h2 style="font-size:20px;margin-bottom:10px">Самостійна робота: ${esc(l.hw.t)}</h2><ul>${l.hw.d.map((x) => `<li>${md(x)}</li>`).join('')}</ul><p style="margin-top:12px"><b>Що здати:</b> ${md(l.hw.out)}</p><p><b>Оцінюємо:</b> ${md(l.hw.crit)}</p></div><div class="panel"><b>${l.exam ? 'Що далі' : 'Наступного разу'}</b><p>${md(l.next)}</p></div>
    ${sm ? `<div class="panel"><b>Завдання</b><div class="names" style="margin-top:8px">${T.map((t, i) => `<span class="tag ${sm.tasks[i].skipped ? 'warn' : sm.tasks[i].done ? 'ok' : ''}">${t.bonus ? '★ ' : ''}${esc(t.t)}${sm.tasks[i].hint ? ' · підказка' : ''}</span>`).join('')}</div></div>` : ''}<div class="row wrap"><button class="btn ghost sm" data-do="logout">Вийти з GitHub на цьому комп’ютері</button><button class="btn ghost sm" data-do="quit">Закрити програму</button></div></div></div>`);
  }

  // ---------- термінал ----------
  async function key(e) {
    const i = e.target; if (e.key.length === 1 || e.key === 'Tab') { gap = Math.max(gap, Date.now() - idle); idle = Date.now(); } else if (e.key === 'Backspace') { fix++; idle = Date.now(); }
    if (e.key === 'Enter') { e.preventDefault(); if (busy || nano || S.prac?.ask) return; const l = i.value; if (!l.trim()) return; i.value = ''; hist.push(l); hi = -1; const m = { gap, fix }; gap = fix = 0; idle = Date.now(); await run('exec', l, m); idle = Date.now(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); if (!hist.length) return; hi = e.key === 'ArrowUp' ? (hi < 0 ? hist.length - 1 : Math.max(0, hi - 1)) : hi < 0 ? -1 : hi + 1; if (hi >= hist.length) hi = -1; i.value = hi < 0 ? '' : hist[hi]; setTimeout(() => i.setSelectionRange(9999, 9999)); } else if (e.key === 'Tab') { e.preventDefault(); const v = i.value, r = await call('complete', v); if (!r.list.length) return; const w = r.word; let c = r.list[0]; for (const x of r.list) while (!x.toLowerCase().startsWith(c.toLowerCase())) c = c.slice(0, -1); if (c.length > w.length || r.list.length === 1) i.value = v.slice(0, v.length - w.length) + c; else $('#tip').textContent = r.list.slice(0, 12).join('   '); } else if (e.ctrlKey && e.code === 'KeyL') { e.preventDefault(); run('exec', 'clear'); } else if (e.ctrlKey && e.code === 'KeyC' && !String(getSelection())) i.value = '';
  }
  async function run(m, ...a) {
    busy = true; $('#mid')?.classList.add('busy'); let r; try { r = await call(m, ...a); } catch (e) { toast('Щось пішло не так: ' + e.message, 'bad'); } busy = false; $('#mid')?.classList.remove('busy'); if (!r) return; react(r); if (r.edit) openNano(r.edit); else if (!modal) $('#cmd')?.focus(); return r;
  }
  function react(r) {
    if (r.taskDone != null) { const t = L().tasks[r.taskDone]; boom(r.finished ? 'Місію виконано!' : t.bonus ? 'Бонус зараховано!' : 'Завдання виконано!', Math.round(r.pts * 10) / 10); r.finished ? sfx.win() : sfx.done(); } else if (r.stepUp) sfx.step(); else if (r.code) sfx.err();
    if (r.auth) dlg('<h2>GitHub не впізнав тебе</h2><p style="margin:12px 0 18px">Вхід загубився або це чужий репозиторій. Повноекранний режим вимкнеться, щоб ти міг увійти.</p>', [['relogin', 'Увійти в GitHub'], ['close', 'Закрити', 'ghost']]);
    if (r.network) toast('Немає зв’язку з GitHub. Перевір інтернет і повтори команду. Не допомагає — підніми руку', 'warn', 7000);
  }
  function boom(t, p) { const c = ['#a259ff', '#3b6bff', '#6fc3ff', '#ff6bd0', '#3df5a5'], d = document.createElement('div'); d.className = 'boom'; d.innerHTML = `${Array.from({ length: 34 }, (_, i) => { const a = Math.random() * 6.28, q = 180 + Math.random() * 420; return `<i style="background:${c[i % 5]};--x:${Math.cos(a) * q}px;--y:${Math.sin(a) * q}px"></i>`; }).join('')}<div class="panel"><h2>${esc(t)}</h2><b class="num">+${p}</b></div>`; $('#fx').append(d); setTimeout(() => d.remove(), 1950); }
  function openNano(f) {
    nano = f; const d = document.createElement('div'); d.className = 'nano'; d.innerHTML = `<header><b>nano</b><code>${esc(f.path)}</code><span class="sp"></span><span class="mute">Ctrl+S — зберегти</span></header><textarea spellcheck="false" aria-label="Вміст файлу"></textarea><footer><button class="btn sm" data-n="s">Зберегти</button><button class="btn ghost sm" data-n="x">Вийти без збереження</button></footer>`;
    const t = $('textarea', d); t.value = f.text; $('#mid').append(d); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
    const close = () => { nano = null; d.remove(); $('#cmd')?.focus(); }, save = () => { const v = t.value; close(); run('save', f.path, v); };
    d.onclick = (e) => { const n = e.target.dataset.n; if (n === 's') save(); if (n === 'x') close(); }; t.onkeydown = (e) => { if (e.ctrlKey && e.code === 'KeyS') { e.preventDefault(); save(); } if (e.key === 'Tab') { e.preventDefault(); t.setRangeText('  ', t.selectionStart, t.selectionEnd, 'end'); } };
  }

  // ---------- заборона вставляння ----------
  let np = 0; function noPaste() { if (Date.now() - np > 1500) { np = Date.now(); sfx.err(); toast('Вставляння вимкнене: друкуй руками, так команди запам’ятовуються', 'warn'); } }
  for (const ev of ['paste', 'drop', 'dragover', 'contextmenu']) document.addEventListener(ev, (e) => { if (working()) { e.preventDefault(); if (ev === 'paste' || ev === 'drop') noPaste(); } }, true);
  document.addEventListener('beforeinput', (e) => { if (!working()) return; if (/^insertFrom|insertReplacement/.test(e.inputType) || (e.inputType === 'insertText' && (e.data || '').length > 2)) { e.preventDefault(); noPaste(); } }, true);

  // ---------- вікна ----------
  function paint() { set(over, modal || ''); }
  function dlg(html, btns, cls = '') { modal = `<div class="modal"><div class="panel ${cls}">${html}<div class="row wrap">${btns.map(([a, t, c = '']) => `<button class="btn ${c}" data-do="${a}">${t}</button>`).join('')}</div></div></div>`; paint(); $('.modal .btn')?.focus(); }
  const askExit = () => dlg('<h2>Вийти з практики?</h2><p style="margin:12px 0 18px">Прогрес збережеться: зайдеш знову — продовжиш із цього ж місця. Викладач побачить, що ти вийшов.</p>', [['close', 'Продовжити роботу'], ['quit', 'Вийти', 'ghost']]);
  async function prWin(msg = '') {
    dlg('<p>Завантажую…</p>', [['close', 'Закрити', 'ghost']], 'pr'); const d = await call('prData'); if (scr !== 'work') return;
    const head = `<header><img src="${IMG}github-mark.png" alt=""><b style="font-size:16px">${esc((S.prac.sum.repo || '').replace('https://github.com/', '').replace(/\.git$/, ''))}</b><span class="tag">Pull requests</span><span class="sp"></span><button class="btn ghost sm" data-do="close">Закрити</button></header>${msg ? `<div class="tag bad" style="white-space:normal;padding:8px 12px">${esc(msg)}</div>` : ''}`;
    if (d.error) { modal = `<div class="modal"><div class="panel pr">${head}<p>Немає зв’язку з GitHub. ${esc(d.error === 'network' ? 'Перевір інтернет.' : '')}</p></div></div>`; return paint(); }
    const diff = (t) => `<div class="diff">${t.split('\n').filter((l) => !/^(index|diff --git|---|\+\+\+)/.test(l)).map((l) => `<div class="${l[0] === '+' ? 'p' : l[0] === '-' ? 'm' : l[0] === '@' ? 'h' : ''}">${esc(l) || ' '}</div>`).join('')}</div>`;
    const open = d.prs.filter((p) => p.state === 'open'), free = d.branches.filter((b) => b.commits.length && !open.some((p) => p.head === b.b));
    const body = d.prs.slice().reverse().map((p) => { const b = d.branches.find((x) => x.b === p.head); return `<div class="box"><div class="row wrap"><b style="font-size:17px">${esc(p.title)}</b><span class="mute">#${p.n}</span><span class="tag ${p.state === 'open' ? 'ok' : ''}">${p.state === 'open' ? 'Open' : 'Merged'}</span></div><p class="mute">${esc(p.head)} → main</p><p>${esc(p.body)}</p>${p.state === 'open' && b ? `<p style="margin:8px 0 4px"><b>Коміти:</b> ${b.commits.map((c) => esc(c[1])).join(' · ')}</p>${diff(b.diff)}` : ''}${p.review ? `<div class="box" style="border-color:#9e6a03"><b>Степа Бот</b> <span class="tag warn">просить зміни</span><p>${md(p.review)}</p></div>` : ''}${p.state === 'open' ? `<button class="btn" style="margin-top:12px" data-merge="${p.n}">Merge pull request</button>` : ''}</div>`; }).join('');
    modal = `<div class="modal"><div class="panel pr">${head}${free.length ? `<div class="box col"><b>Новий Pull Request</b><label>Гілка <select id="ph">${free.map((b) => `<option>${esc(b.b)}</option>`).join('')}</select></label><input id="pt" maxlength="100" placeholder="Заголовок: що змінено" aria-label="Заголовок"><textarea id="pd" rows="2" maxlength="500" placeholder="Опис: навіщо ця зміна" aria-label="Опис"></textarea>${diff(free[0].diff)}<button class="btn" style="align-self:start" data-do="prCreate">Create pull request</button></div>` : d.prs.some((p) => p.state === 'open') ? '' : '<div class="box">Немає гілок із новими комітами. Спершу відправ гілку: <code>git push -u origin назва</code></div>'}${body}</div></div>`; paint();
  }
  function testWin() { const t = L().tasks[S.prac.now.i]; modal = `<div class="modal"><div class="panel" style="width:min(900px,96vw)"><h2>Теорія</h2><p class="mute" style="margin:6px 0 14px">Відповіді можна міняти, доки не здаси.</p><div class="quiz">${t.q.map((q, i) => `<div class="col" data-tq="${i}"><b>${i + 1}. ${md(q.q)}</b>${UI.poll(q, { me: testA[i], can: true })}</div>`).join('')}</div><div class="row" style="margin-top:18px"><button class="btn" data-do="testSend">Здати</button><button class="btn ghost" data-do="close">Повернутись до термінала</button></div></div></div>`; const sc = $('.modal>.panel')?.scrollTop; paint(); if (sc) $('.modal>.panel').scrollTop = sc; }

  // ---------- дії ----------
  async function join(h) { const n = $('#nm').value; const r = await call('join', n, h); if (r.error) { const e = $('#je'); e.textContent = r.error; e.style.display = ''; } }
  const close = () => { modal = null; paint(); $('#cmd')?.focus(); };
  const act = {
    askDone() { askQ = null; idle = Date.now(); close(); }, close, quit: () => call('quit'), exit: askExit, mute: (b) => { b.textContent = UI.mute() ? '🔇' : '🔊'; }, hand: () => { call('hand', !S.srv?.you.hand); if (!S.srv?.you.hand) toast('Викладач бачить, що тобі потрібна допомога', 'ok'); },
    openNew: () => call('openNew'), openSignup: () => call('openSignup'), openRepo: () => call('openRepo'), republish: () => call('republish'), resumeOld: () => call('resumeOld'), startOver: () => call('startOver'),
    async link() { if (linking) return; linking = true; linkMsg = ''; upd.repo(); const r = await call('link', $('#ru').value); linking = false; linkMsg = r.error || ''; if (scr === 'repo') upd.repo(); if (r.ok) { sfx.done(); toast('Репозиторій під’єднано', 'ok'); } },
    async askTrain() { asked = true; await call('training', S.setupError || linkMsg || 'GitHub не працює'); toast('Запит надіслано викладачеві', 'ok'); }, async train() { const r = await call('useTraining'); if (r?.error) toast(r.error, 'bad'); },
    async relogin() { close(); toast('Увійди в GitHub у вікні, що відкриється', '', 8000); const r = await call('relogin'); if (r?.error) toast(r.error, 'bad', 6000); else if (r) toast('Готово! Повтори команду', 'ok'); }, async retry() { const r = await call('retrySetup'); if (!r.ok) toast('Поки не вдалося', 'bad'); },
    hint: async () => { await call('hint'); }, solution: async () => { await call('solution'); }, async skip() { react((await call('skip')) || {}); }, reset: () => dlg('<h2>Почати завдання заново?</h2><p style="margin:12px 0 18px">Файли повернуться до стану на початку цього завдання. Попередні завдання не зміняться.</p>', [['resetYes', 'Почати заново'], ['close', 'Ні', 'ghost']]), async resetYes() { close(); await run('reset'); },
    pr: () => prWin(), async prCreate() { const r = await call('prCreate', { title: $('#pt').value, body: $('#pd').value, head: $('#ph').value }); if (r.error) { const v = [$('#pt').value, $('#pd').value]; await prWin(r.error); if ($('#pt')) { $('#pt').value = v[0]; $('#pd').value = v[1]; } return; } sfx.step(); await prWin(); },
    test: testWin, async testSend() { const q = L().tasks[S.prac.now.i].q; if (q.some((_, i) => testA[i] == null)) return toast('Дай відповідь на всі запитання', 'warn'); const r = await call('test', q.map((_, i) => testA[i])); close(); react(r); toast(`Правильно: ${r.right.filter(Boolean).length} із ${q.length}`, 'ok', 6000); },
    quizSend() { const q = L().quiz; if (q.some((_, i) => quizA[i] == null)) return toast('Дай відповідь на всі запитання', 'warn'); call('quiz', quizA, $('#rf').value); sfx.done(); toast('Дякуємо!', 'ok'); }, async logout() { await call('logout'); toast('Вхід забуто на цьому комп’ютері. Вийди з GitHub і в браузері', 'ok', 6000); }, async cert() { const r = await call('certificate'); if (r?.ok) toast('Збережено', 'ok'); },
  };
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.join) return join(d.join); if (d.merge) { const r = await call('prMerge', +d.merge); if (r.error) return prWin(r.error); react(r); return r.taskDone != null ? close() : prWin(); }
    if (d.ask != null) return askSend(+d.ask);
    if (d.poll != null) { const k = +d.poll, q = b.closest('[data-q]'), t = b.closest('[data-tq]'); sfx.step(); if (t) { testA[t.dataset.tq] = k; testWin(); } else if (q) { quizA[+q.dataset.q] = k; upd.quiz(); } else call('poll', S.srv.slide, k); return; }
    if (d.do) act[d.do]?.(b);
  });
  setInterval(() => { const v = S.srv; if (!v) return; document.querySelectorAll('[data-clock]').forEach((e) => { const t = v.endsAt - now(); e.textContent = v.endsAt ? (t > 0 ? clock(t) : 'час вийшов') : ''; e.className = 'tag num ' + (t < 0 ? 'bad' : t < 300e3 ? 'warn' : ''); }); if (scr === 'work') { hintBox(); askSoon(); } if (scr === 'break') $('#bk').textContent = clock(Math.max(0, v.breakEnds - now())); }, 500);
  call('init').then((c) => { C = c; call('hello'); });
})();
