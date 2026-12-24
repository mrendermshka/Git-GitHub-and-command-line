// Спільні налаштування збірки: which — master | slave.
module.exports = (which, name, title, icon) => ({
  appId: 'academy.gitquest.' + which, productName: title, npmRebuild: false, compression: 'normal', electronLanguages: ['en-US', 'uk'],
  directories: { output: 'dist/' + which, buildResources: 'build' },
  files: [which + '/**', 'shared/**', '!**/*.map', { from: '.', filter: ['package.json'] }],
  extraMetadata: { main: which + '/main.js', name: 'gitquest-' + which },
  extraResources: [{ from: 'vendor/git', to: 'git' }],
  win: { icon: 'shared/ui/img/' + icon, target: [{ target: 'portable', arch: ['x64'] }] },
  portable: { artifactName: name + '.exe', unpackDirName: 'GitQuest-' + which, splashImage: 'build/splash.bmp' },
});
