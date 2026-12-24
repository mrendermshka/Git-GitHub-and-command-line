// Свої назви для кожного студента: файли, папки й гілки в завданнях відрізняються, тож чужа готова відповідь не підходить.
// Кожен рядок — група: { назва з уроку: [варіанти] }. Варіант 0 завжди збігається з оригіналом.
const fs = require('fs'), path = require('path'), Module = require('module');
const v = (k, ...a) => ({ [k]: [k, ...a] });
const GROUPS = {
  1: [v('nova', 'orion', 'vega', 'lyra'), v('beta', 'gamma', 'delta', 'omega'), v('core', 'reactor', 'vault', 'engine'), v('base', 'station', 'outpost', 'hangar'), v('levels', 'worlds', 'stages', 'zones'), v('heroes', 'pilots', 'units', 'robots'), v('turbo', 'rocket', 'impulse', 'plasma'), v('NOVA-7421', 'NOVA-3856', 'NOVA-9104', 'NOVA-2673')],
  2: [v('inbox', 'incoming', 'mailbox', 'dropbox'), v('todo', 'plans', 'tasklist', 'memo'), v('draft', 'sketch', 'rough', 'blank'), v('virus', 'worm', 'trojan', 'malware'), v('images', 'pictures', 'gallery', 'media'), v('reports', 'papers', 'records', 'summaries'), v('site', 'portal', 'blog', 'shop')],
  3: [v('game', 'quest', 'arcade', 'galaxy'), v('player', 'hero', 'pilot', 'ninja'), v('enemy', 'monster', 'drone', 'zombie'), v('score', 'coins', 'combo', 'health'), v('portfolio', 'blog', 'diary', 'gallery')],
  4: [v('game', 'quest', 'arcade', 'galaxy'), v('cheat', 'hack', 'exploit', 'trick'), v('shop', 'market', 'store', 'bazaar'), { Kobra: ['Kobra', 'Viper', 'Falcon', 'Shark'], kobra: ['kobra', 'viper', 'falcon', 'shark'] }],
  5: [v('site', 'portal', 'studio', 'project'), v('laptop', 'desktop', 'tablet', 'homepc'), v('about', 'contacts', 'authors', 'history'), v('news', 'updates', 'events', 'changelog'), v('guide', 'manual', 'handbook', 'tutorial')],
  6: [v('game', 'quest', 'arcade', 'galaxy'), v('menu', 'panel', 'header', 'toolbar'), v('enemy', 'monster', 'drone', 'zombie'), v('sound', 'audio', 'radio', 'voice'), v('score', 'coins', 'combo', 'rating'), v('lives', 'hearts', 'energy', 'health'), v('crazy', 'magic', 'chaos', 'wild')],
  7: [v('hero', 'pilot', 'ranger', 'knight'), v('team', 'crew', 'squad', 'guild'), v('colors', 'palette', 'theme', 'paint'), v('levels', 'stages', 'worlds', 'zones'), v('docs-readme', 'docs-about', 'docs-intro', 'docs-guide')],
  8: [v('player', 'hero', 'pilot', 'ninja'), v('enemy', 'monster', 'drone', 'zombie'), v('boss', 'dragon', 'titan', 'golem'), v('partner', 'teammate', 'colleague', 'friend'), v('errors', 'failures', 'crashes', 'problems'), v('virus', 'worm', 'trojan', 'malware')],
};
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
const cache = new Map();
/** seed: рядок (ідентифікатор студента) або число — один варіант для всіх груп (для тестів) */
function vary(n, seed) {
  if (process.env.GQ_VARY) seed = +process.env.GQ_VARY; // лише для розробки й тестів
  const base = require(`./lesson${n}`), ix = GROUPS[n].map((_, g) => (typeof seed === 'number' ? seed % 4 : hash(`${seed}/${n}/${g}`) % 4)), key = n + ':' + ix.join('');
  if (cache.has(key)) return cache.get(key);
  const map = {}; GROUPS[n].forEach((g, i) => { for (const k in g) map[k] = g[k][ix[i]]; });
  const file = path.join(__dirname, `lesson${n}.js`), re = new RegExp(`(?:(?<=\\\\n)|(?<![A-Za-z0-9_]))(${Object.keys(map).sort((a, b) => b.length - a.length).join('|')})(?![A-Za-z0-9_])`, 'g');
  const m = new Module(file); m.filename = file; m.paths = module.paths; m._compile(fs.readFileSync(file, 'utf8').replace(re, (x) => map[x]), file);
  const L = { ...base, world: m.exports.world, tasks: m.exports.tasks, checks: require('./checks')[n] }; if (m.exports.publish) L.publish = m.exports.publish;
  cache.set(key, L); return L;
}
module.exports = { vary, GROUPS };
