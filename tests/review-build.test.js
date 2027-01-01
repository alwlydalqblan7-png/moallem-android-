import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { strFromU8, unzipSync } from "fflate";
import { gradeWorkbook } from "../src/grade-export.js";

test("review build does not use either previous application identity or desktop data directory", () => {
  const dir = mkdtempSync(join(tmpdir(), 'moallem-review-test-'));
  try {
    const path = join(dir, "package.json");
    copyFileSync(new URL("../package.json", import.meta.url),path);
    execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/prepare-desktop-trial.mjs",import.meta.url))],
      { cwd:dir, env:{...process.env, GITHUB_RUN_NUMBER:"2"} });
    const pkg = JSON.parse(readFileSync(path,"utf8"));
    assert.equal(pkg.build.appId,"com.taifdigital.moallem.desktop.reviewtrial27");
    assert.equal(pkg.moallemTrial,true);
    assert.equal(pkg.build.nsis.deleteAppDataOnUninstall,false);
    assert.equal(pkg.build.nsis.shortcutName,"معلّم - تجربة التدقيق");
    const desktop = readFileSync(new URL("../desktop/main.cjs",import.meta.url),"utf8");
    assert.match(desktop,/trial \? "MoallemReviewTrial2027" : "MoallemDesktop"/);
    const ci = readFileSync(new URL("../.github/workflows/export-sync-trial.yml",import.meta.url),"utf8");
    assert.ok(ci.includes('MOALLEM_DEBUG_APP_ID_SUFFIX: .reviewtrial27'));
    assert.ok(ci.includes("package: name='com.taifdigital.moallem.safe202627.reviewtrial27'"));
  } finally {
    rmSync(dir,{force:true,recursive:true});
  }
});

test("Excel print setup repeats titles, identifies each page and fits across one A4 sheet", () => {
  const workbook = unzipSync(gradeWorkbook({title:"التدقيق",subtitle:"الشعبة أ",headers:["رقم","الاسم"],rows:[[1,"تجربة"]],percent:8}));
  const sheet = strFromU8(workbook["xl/worksheets/sheet1.xml"]);
  assert.ok(strFromU8(workbook["xl/workbook.xml"]).includes("'دفتر العلامات'!$1:$3"));
  assert.ok(sheet.includes("صفحة &amp;P من &amp;N"));
  assert.ok(sheet.includes('orientation="landscape" paperSize="9" fitToWidth="1"'));
});
