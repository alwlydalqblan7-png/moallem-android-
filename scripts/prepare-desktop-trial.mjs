import {readFileSync,writeFileSync} from 'node:fs';

// Only run inside a disposable packaging checkout. Never replace the user's
// existing installer, app registry ID, executable, shortcuts, or profile.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
pkg.name = 'moallem-export-trial-2027';
pkg.version = '2.7.0-trial.1';
pkg.moallemTrial = true;
pkg.build.appId = 'com.taifdigital.moallem.desktop.exporttrial27';
pkg.build.productName = 'Moallem Export Trial 2027';
pkg.build.artifactName = 'Moallem-Windows-Trial.exe';
pkg.build.nsis.shortcutName = 'معلّم - تجربة التصدير';
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
