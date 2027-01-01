import {readFileSync,writeFileSync} from 'node:fs';

// Only run inside a disposable packaging checkout. Never replace the user's
// existing installer, app registry ID, executable, shortcuts, or profile.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
pkg.name = 'moallem-review-trial-2027';
const buildNumber = process.env.GITHUB_RUN_NUMBER || '1';
if (!/^[1-9][0-9]*$/.test(buildNumber)) throw Error('Bad review build number');
pkg.version = `2.7.1-review.${buildNumber}`;
pkg.moallemTrial = true;
pkg.build.appId = 'com.taifdigital.moallem.desktop.reviewtrial27';
pkg.build.productName = 'Moallem Review Trial 2027';
pkg.build.artifactName = 'Moallem-Windows-Review.exe';
pkg.build.nsis.shortcutName = 'معلّم - تجربة التدقيق';
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
