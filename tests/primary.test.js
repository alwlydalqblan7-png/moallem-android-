import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { validateMoallemBackup } from "../src/backup-format.js";
import {previewTransfer} from "../src/primary-data.js";
const source=file=>new URL("../"+file,import.meta.url);
test("primary desktop upgrades Export identity; permanent Android ID and no debug signing",()=>{
  const dir=mkdtempSync(join(tmpdir(),"moallem-package-"));
  try {
    for(const f of ["package.json","capacitor.config.json"]) copyFileSync(source(f),join(dir,f));
    execFileSync(process.execPath,[fileURLToPath(source("scripts/prepare-primary.mjs"))],{cwd:dir});
    const pkg=JSON.parse(readFileSync(join(dir,"package.json")));
    const cap=JSON.parse(readFileSync(join(dir,"capacitor.config.json")));
    const main=readFileSync(source("desktop/main.cjs"),"utf8");
    const build=readFileSync(source(".github/workflows/export-sync-trial.yml"),"utf8");
    assert.equal(pkg.name,"moallem-export-trial-2027");
    assert.equal(pkg.build.appId,"com.taifdigital.moallem.desktop.exporttrial27");
    assert.equal(pkg.build.nsis.deleteAppDataOnUninstall,false);
    assert.ok(main.includes('primary ? "MoallemExportTrial2027"'));
    assert.equal(pkg.build.nsis.shortcutName,cap.appName);
    assert.equal(pkg.version,"2.8.0");
    assert.equal(cap.appId,"com.taifdigital.moallem.safe202627.primary");
    assert.ok(build.includes("assembleRelease") && build.includes(cap.appId));
    assert.ok(!build.includes("assembleDebug"));
  }finally{ rmSync(dir,{recursive:true,force:true}); }
});
const item={format:"moallem-backup-v3",photos:[],pdfs:[{id:"b",data:"data:application/pdf;base64,JVBERi0xLjQK"}],data:{
  m2_students:JSON.stringify([{id:1,name:"مثال"}]),
  m2_gradebooks:JSON.stringify({demo:{columns:[],marks:{1:{oral:0,quiz:23.5,exam:""}}}}),
  m2_library_books:'[{"id":"b"},{"id":2}]',m2_saved_preparations:'[{"id":1}]',m2_knowledge_bank:'[{"id":2}]'
}};
test("read-only Export transfer preview counts zero, fractions and local PDFs separately",()=>{
  const before=JSON.stringify(item);
  assert.deepEqual(previewTransfer(validateMoallemBackup(item),item.format),{students:1,marks:2,preparations:1,bank:1,pdfs:1,missing:1});
  assert.equal(JSON.stringify(item),before);
});
test("reject incomplete export before any restore writes",()=>{
  const valid=validateMoallemBackup(item);
  for(const data of [{}, {...valid.data,m2_students:'{}'}, {...valid.data,m2_gradebooks:'[]'}, {...valid.data,m2_knowledge_bank:'false'}]) {
    assert.throws(()=>previewTransfer({...valid,data},item.format));
  }
});
test("desktop and mobile home screens identify the same primary edition",()=>{
  const text=readFileSync(source("src/main.jsx"),"utf8");
  assert.ok(text.includes("معلّم الأساسي • 2.8.0"));
  assert.ok(!text.includes("معلّم V2.5"));
  assert.ok(text.includes("const seedStudents = [];"));
});
