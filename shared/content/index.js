const lessons = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => require(`./lesson${n}`));
// План уроку: 80 хв = 24 хв теорія й демонстрація (30 %) + 56 хв практика й підсумок (70 %).
const PLAN = { total: 80, breakMin: 10, phases: { start: 4, show: 20, practice: 48, quiz: 4, results: 4 } };
/** Дані для інтерфейсу: без функцій перевірки, розв'язків і правильних відповідей тесту */
const pub = (L) => ({
  n: L.n, title: L.title, short: L.short, ep: L.ep, goal: L.goal, outcomes: L.outcomes, exam: !!L.exam, pushes: !!L.pushes, quiz: L.quiz, reflect: L.reflect, hw: L.hw, next: L.next,
  slides: L.slides.map(({ setup, ...s }) => s),
  tasks: L.tasks.map((t) => ({ t: t.t, b: t.b, bonus: !!t.bonus, type: t.type || '', p: t.p || 1, pr: !!t.pr || (t.s || []).some((s) => /Pull Request/.test(s[0])), steps: (t.s || []).map((s) => s[0]), q: t.q ? t.q.map(({ q, o }) => ({ q, o })) : undefined })),
});
const { vary } = require('./vary');
module.exports = { lessons, vary, get: (n) => lessons[n - 1], pub, PLAN, checklist: require('./checklist') };
