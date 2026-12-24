// Збирає мінімальний переносний git у vendor/git з уже встановленого Git for Windows.
// Запуск: node scripts/vendor-git.js ["C:/Program Files/Git"]
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const src = process.argv[2] || 'C:/Program Files/Git';
const out = path.join(__dirname, '..', 'vendor', 'git');
fs.rmSync(out, { recursive: true, force: true });
const cp = (rel) => {
  const a = path.join(src, rel), b = path.join(out, rel);
  if (!fs.existsSync(a)) return false;
  fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); return true;
};
const bin = 'mingw64/bin/';
const list = fs.readdirSync(path.join(src, bin));
// бібліотеки, від яких залежать git.exe та git-remote-https.exe (шукаємо імена dll усередині файлів)
const need = new Set();
const scan = (file) => {
  const s = fs.readFileSync(file).toString('latin1');
  for (const d of list) if (/\.dll$/i.test(d) && !need.has(d) && s.includes(d)) { need.add(d); scan(path.join(src, bin, d)); }
};
const core = 'mingw64/libexec/git-core/';
scan(path.join(src, bin, 'git.exe'));
scan(path.join(src, core, 'git-remote-https.exe'));
for (const f of ['git.exe', 'git-receive-pack.exe', 'git-upload-pack.exe']) cp(bin + f);
for (const d of need) cp(bin + d);
cp(core + 'git-remote-https.exe');
// Git Credential Manager — вхід у GitHub через браузер
for (const f of list) if (/^(git-credential-manager|gcmcore|GitHub\.dll|Atlassian|GitLab|Microsoft|System|Avalonia|SkiaSharp|HarfBuzz|MicroCom|Tmds|libSkia|libHarfBuzz|av_lib|msalruntime|netstandard|mscorlib|WindowsBase|Newtonsoft)/i.test(f) && !/\.(pdb|xml)$/i.test(f)) cp(bin + f);
// sh потрібен git для допоміжних процесів
for (const f of ['usr/bin/sh.exe', 'usr/bin/msys-2.0.dll', 'LICENSE.txt']) cp(f);
for (const d of ['tmp', 'mingw64/etc']) { fs.mkdirSync(path.join(out, d), { recursive: true }); fs.writeFileSync(path.join(out, d, '.keep'), ''); }
let size = 0; (function w(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f), s = fs.statSync(p); s.isDirectory() ? w(p) : size += s.size; } })(out);
console.log('vendor/git:', Math.round(size / 1e6) + ' MB', [...need].join(' '));
console.log(execFileSync(path.join(out, bin, 'git.exe'), ['--version'], { env: { PATH: path.join(out, bin), SystemRoot: process.env.SystemRoot } }).toString());
