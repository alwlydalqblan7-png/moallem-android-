import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { readMark, cellMark, markKey, reviewBook, rowStatus, writeMark } from "../src/grade-review.js";
import { gradeSheet, gradePrint, gradeWorkbook } from "../src/grade-export.js";
import { calculateSciencePairSummary, displayedSciencePair } from "../src/science-summary.js";
import { FIRST_TERM_SCHEME_ID, createFirstTermColumns, migrateStatisticsGradebooks } from "../src/semester-grade-scheme.js";
import { validateMoallemBackup } from "../src/backup-format.js";
import { checkRecords } from "../src/sync-reconcile.js";
import { collectStudentProfile } from "../src/student-profile.js";

const students = [{id:1, name:"تجربة", grade:"السابع", section:"أ"}];
const key = "السابع|أ|العلوم";
const other = "السابع|أ|الفيزياء والكيمياء";
const book = {
  gradingScheme: FIRST_TERM_SCHEME_ID, columns: createFirstTermColumns(200),
  marks: {1: {term1_oral:40, term1_homework:0, term1_quiz:76, term1_exam:180}}
};
const [oral, , quiz, exam] = book.columns;
const asSheet = data => gradeSheet({title:"علوم", subtitle:"الشعبة أ", students, book:data, term:true,
  calc:()=>({works:116, final:148, got:148, pct:74, max:200, split:true})});

test("an invalid draft blocks the sheet without replacing any saved score", () => {
  for (const input of ["55", "-1", "٥٠٫٥", "abc", "1e1", " ", Infinity]) {
    assert.equal(readMark(input, 50).kind, "invalid");
    assert.equal(writeMark(book, 1, oral, input), book);
    assert.equal(book.marks[1].term1_oral, 40);
    const invalid = reviewBook(students, book, key, {[markKey(key,1,oral.id)]:input}).invalid;
    assert.deepEqual(invalid.map(({i,j})=>[i,j]), [[0,0]]);
  }
  assert.equal(writeMark(book,1,oral,"۴۰٫۵").marks[1].term1_oral,40.5);
  assert.equal(readMark("٥٠",50).value,50);
  assert.throws(()=>asSheet({...book,marks:{1:{term1_oral:55}}}), /صحّح/);
});

test("zero, explicit blank, absence and out-of-range entries remain distinct across sync and backup", () => {
  let current = writeMark(book,1,oral,"");
  current = writeMark(current,1,quiz,"",true);
  const data = checkRecords({m2_students: JSON.stringify(students),m2_gradebooks:JSON.stringify({[key]:current})});
  const restored = JSON.parse(validateMoallemBackup({format:"moallem-backup-v3",data,pdfs:[],photos:[]}).data.m2_gradebooks)[key];
  const groups = reviewBook(students,restored,key);
  assert.deepEqual(Object.values(groups).map(group=>group.map(entry=>entry.j)), [[],[0],[2],[1]]);
  const sheet = asSheet(restored);
  assert.match(sheet.title,/مسوّدة/);
  assert.deepEqual(sheet.rows[0].slice(2),[null,0,"غائب",180,null,"غياب مسجّل",null,null]);
  assert.match(gradePrint(sheet),/غائب/);
  const xml = strFromU8(unzipSync(gradeWorkbook(sheet))["xl/worksheets/sheet1.xml"]);
  assert.match(xml,/غائب/);
  assert.match(xml,/<v>0<\/v>/);
  assert.equal(collectStudentProfile({student:students[0],gradebooks:{[key]:restored}}).grades[0].value,"—");
  assert.equal(cellMark(writeMark(restored,1,quiz,0),1,quiz).kind,"zero");
  assert.equal(cellMark(writeMark(restored,1,quiz,""),1,quiz).kind,"missing");
});

test("science totals await both complete subjects, not just the creation of two gradebooks", () => {
  const summary = change => displayedSciencePair({[key]:change,[other]:book},"السابع","أ",1,()=>200);
  const pending = writeMark(book,1,exam,"");
  assert.equal(summary(pending).science,"بانتظار الامتحان");
  assert.equal(calculateSciencePairSummary({[key]:pending,[other]:book},"السابع","أ",1,()=>200).total,null);
  assert.equal(summary(writeMark(book,1,quiz,"")).total,"بانتظار المادتين");
  assert.equal(summary(writeMark(book,1,quiz,"",true)).total,"بانتظار المادتين");
  assert.equal(summary(book).total,296);
  assert.equal(summary(writeMark(book,1,exam,0)).total,206);
  assert.equal(rowStatus(book,1).label,"");
});

test("a saved absence cannot be overwritten by an old statistics mark after restart", () => {
  const stats = "الحادي عشر|أ|الإحصاء";
  const columns = createFirstTermColumns();
  const old = {...book,columns,gradingMaximum:100,marks:{1:{official_0:13,term1_oral:20}}};
  const updated = writeMark(old,1,columns[0],"",true);
  assert.equal(cellMark(migrateStatisticsGradebooks({[stats]:updated})[stats],1,columns[0]).kind,"absent");
});
