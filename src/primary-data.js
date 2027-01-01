// Verification for transferring a single teacher's records. Never guess which
// copy is newer and never add grades from different snapshots together.
export function gradebookCounts(students, books) {
  const validMap = x => x != null && typeof x === "object" && !Array.isArray(x);
  const invalid = () => { throw new Error("تعذّر التحقق من الطلاب أو دفاتر العلامات. لم تُستبدل البيانات."); };
  if (!Array.isArray(students) || !validMap(books) || students.some(s => !s || s.id == null || typeof s.name !== "string")) invalid();
  let marks = 0;
  for (const book of Object.values(books)) {
    if (!validMap(book) || !Array.isArray(book.columns) || !validMap(book.marks)) invalid();
    for (const row of Object.values(book.marks)) {
      if (!validMap(row)) invalid();
      for (const score of Object.values(row)) {
        if (score !== "" && score != null) marks++;
      }
    }
  }
  return {students: students.length, marks};
}

export function previewTransfer({data,pdfs}, format) {
  if (format === "moallem-backup-v3" && (!data.m2_students || !data.m2_gradebooks)) {
    throw new Error("النسخة غير مكتملة. أعد تصدير النسخة الكاملة من الجهاز المصدر.");
  }
  const parse = (key, fallback) => data[key] == null ? fallback : JSON.parse(data[key]);
  const count = key => {
    const value = parse(key, []);
    if (!Array.isArray(value)) throw new Error("ملف النسخة غير صالح. لم تُستبدل بياناتك.");
    return value.length;
  };
  const totals = gradebookCounts(parse("m2_students", []), parse("m2_gradebooks", {}));
  const ids = new Set(pdfs.map(item=>String(item.id)));
  if (ids.size !== pdfs.length) throw new Error("تتكرر معرّفات الكتب في النسخة. احفظ نسخة جديدة من الجهاز المصدر.");
  const catalog = parse("m2_library_books", []);
  if (!Array.isArray(catalog)) throw new Error("تعذّر التحقق من قائمة الكتب.");
  return {...totals, preparations:count("m2_saved_preparations"), bank:count("m2_knowledge_bank"),
    pdfs:pdfs.length, missing:catalog.filter(book => !ids.has(String(book?.id))).length};
}
