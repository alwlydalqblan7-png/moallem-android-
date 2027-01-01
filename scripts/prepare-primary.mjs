import {readFileSync,writeFileSync} from "node:fs";
// Run in the disposable packaging checkout, never in the teacher's app profile.
// Desktop deliberately upgrades the Export build the owner selected.
const pkg=JSON.parse(readFileSync("package.json","utf8"));
pkg.name="moallem-export-trial-2027";
pkg.version="2.8.0";
pkg.moallemPrimary=true;
pkg.build.appId="com.taifdigital.moallem.desktop.exporttrial27";
pkg.build.productName="Moallem 2027";
pkg.build.artifactName="Moallem-2.8.0-Windows.exe";
pkg.build.nsis.shortcutName="معلّم الأساسي";
pkg.build.nsis.deleteAppDataOnUninstall=false;
writeFileSync("package.json",JSON.stringify(pkg,null,2)+"\n");
// Use a permanent ID independent of debug-signed APKs. Signing is offline.
const config=JSON.parse(readFileSync("capacitor.config.json","utf8"));
config.appId="com.taifdigital.moallem.safe202627.primary";
config.appName="معلّم الأساسي";
writeFileSync("capacitor.config.json",JSON.stringify(config,null,2)+"\n");
