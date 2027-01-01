import test from "node:test";
import assert from "node:assert/strict";
import { gradePrint } from "../src/grade-export.js";

test("the repeating head includes school, subject, class and section; the printer counts actual pages", () => {
  const headers = ["#", "اسم الطالب", "اختبار /50", "المجموع", "النسبة", "كتابة"];
  const rows = Array.from({ length: 38 }, (_, i) =>
    [i + 1, "طالب تجريبي " + (i + 1), 23, 23, 0.46, "ثلاث وعشرون درجة"]);
  const html = gradePrint({
    title: "مدرسة <تجريبية> • العلوم", subtitle: "السابع • الشعبة ب", headers, rows, percent: 4,
  });
  const head = html.match(/<thead>([\s\S]*?)<\/thead>/)?.[1];
  assert.match(head, /colspan="6"/);
  assert.match(head, /مدرسة &lt;تجريبية&gt; • العلوم/);
  assert.match(head, /السابع • الشعبة ب/);
  assert.match(head, /اختبار<small>من 50<\/small>/);
  assert.match(html, /@page\s*\{\s*size:\s*A4 landscape/);
  assert.match(html, /@top-left\s*\{[^}]*counter\(page\)[^}]*counter\(pages\)/);
  assert.match(html, /display:\s*table-header-group/);
  assert.match(html, /break-inside:\s*avoid/);
  assert.equal(html.match(/طالب تجريبي/g)?.length, rows.length);
  assert.equal(html.match(/class="failing-mark"/g)?.length, 2 * rows.length);
});
