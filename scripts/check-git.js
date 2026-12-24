// Перевірка вшитого git: мережа, менеджер входу, поведінка без дозволу.
const { Shell } = require('../shared/shell'); const os = require('os'), fs = require('fs'), path = require('path');
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gq-')); const sh = new Shell({ root, remote: { url: 'https://github.com/x/y.git', mode: 'github', ns: 'gqtest' } });
  console.log('git:', sh.gitExe);
  for (const a of [['ls-remote', 'https://github.com/octocat/Hello-World.git', 'HEAD'], ['credential-manager', '--version'], ['ls-remote', 'https://github.com/octocat/no-such-repo-xyz1.git']]) { const r = await sh.git(a, { timeout: 40000 }); console.log(a.join(' '), '→', r.code, (r.out + r.err).trim()); }
  fs.rmSync(root, { recursive: true, force: true });
})();
