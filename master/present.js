(function () { // Екран для проєктора: те саме, що бачать студенти, без нотаток викладача
  const app = document.getElementById('app'); let C; app.innerHTML = '<div style="height:100%;padding:12px"><div class="stage" id="stg" style="height:100%"></div></div>';
  window.api.on(({ S }) => { if (!C || !S) return; const L = C.lessons[S.lesson - 1], el = document.getElementById('stg'), s = L.slides[S.slide], v = Object.values(S.polls[S.slide] || {});
    if (S.showcase) return UI.set(el, `<div class="slide"><div class="body" style="text-align:center"><p class="sub">Робота, на яку варто глянути</p><h1>${UI.esc(S.showcase.name)}</h1><p class="sub">${UI.esc(S.showcase.text)}</p></div></div>`);
    if (S.phase === 'show' || S.phase === 'start') return UI.set(el, UI.slide(L, S.phase === 'start' ? 0 : S.slide, { reveal: !!S.reveal[S.slide], votes: v.length, counts: S.reveal[S.slide] && s.k === 'poll' ? s.o.map((_, i) => v.filter((a) => a === i).length) : undefined, demo: S.demo }));
    const st = Object.values(S.students), done = st.filter((x) => x.sum?.core).length;
    UI.set(el, `<div class="slide"><div class="body" style="text-align:center"><h1>${{ practice: 'Практика', quiz: 'Підсумок', results: 'Дякуємо за урок!', end: 'Урок завершено' }[S.phase] || ''}</h1><p class="sub">${S.phase === 'practice' ? `Завершили основні завдання: ${done} із ${st.length}` : UI.esc(L.title)}</p></div></div>`); });
  window.api.call('init').then((c) => { C = c; window.api.call('hello'); });
})();
