import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { gradePrint, gradeSheet, gradeWorkbook } from "../src/grade-export.js";

const example = {
  title: "الإحصاء", subtitle: "الحادي عشر",
  students: [{ id:1, name:"=1+1" }, { id:2, name:"<نور> & علي" }, { id:3, name:"تجربة" }],
  book: { columns:[{id:"term1_exam", name:"امتحان", max:100}], marks:{1:{term1_exam:0}, 2:{term1_exam:87.5}} },
  calc: ({id}) => {
    const score = [null, 0, 87.5, null][id];
    return { split:true, works:score, got:score, final:score, pct:score, max:100 };
  },
  science:()=>({science:75, physicsChemistry:50, total:125}), stats:true, eleventh:true, term:true
};
test("export distinguishes zero, fractional and pending totals without changing grades",()=>{
  const before = JSON.stringify(example);
  const {rows,headers} = gradeSheet(example);
  assert.equal(headers[2], "الامتحان الأخير /100");
  assert.equal(rows[0][4],0);
  assert.equal(rows[1][4],87.5);
  assert.equal(rows[1][5],0.875);
  assert.match(rows[1].at(-1),/ونصف/);
  assert.equal(rows[1].at(-2),125);
  assert.equal(rows[2][2],null);
  assert.equal(rows[2][4],"بانتظار الامتحان");
  assert.equal(rows[2][5],null);
  assert.equal(JSON.stringify(example),before);
});
test("RTL worksheet and printout escape labels, keep literal names, and export numeric marks",()=>{
  const sheet = gradeSheet(example);
  const files=unzipSync(gradeWorkbook(sheet));
  const xml=strFromU8(files["xl/worksheets/sheet1.xml"]);
  assert.match(xml,/rightToLeft="1"/);
  assert.match(xml,/&lt;نور&gt; &amp; علي/);
  assert.match(xml,/B4" s="0" t="inlineStr".*?=1\+1/);
  assert.doesNotMatch(xml,/<f>/);
  assert.match(xml,/<v>87.5<\/v>/);
  assert.match(gradePrint(sheet),/87.5%/);
  assert.match(gradePrint(sheet),/&lt;نور&gt; &amp; علي/);
});
