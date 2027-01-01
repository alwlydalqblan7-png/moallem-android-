// A draft is never a persisted score. In particular, don't coerce a blank,
// a missing assessment or an explicit absence to a numeric zero.
export function readMark(raw, max) {
  if (raw == null || raw === "") return { kind: "missing", value: "" };
  const normalized = String(raw).trim()
    .replace(/[٠-٩۰-۹]/g, ch => "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹".indexOf(ch) % 10)
    .replace(/[٫,،]/g, ".");
  const value = Number(normalized);
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) ||
      !Number.isFinite(value) || !Number.isFinite(Number(max)) || value > Number(max)) {
    return { kind: "invalid", message: `أدخل علامة بين 0 و${max}. لم تُحفظ هذه القيمة.` };
  }
  return { kind: value === 0 ? "zero" : "score", value };
}

export function cellMark(book, sid, column) {
  const mark = readMark(book.marks?.[sid]?.[column.id], column.max);
  if (mark.kind === "missing" && book.absences?.[sid]?.[column.id] === true) {
    return { kind: "absent", value: "غائب" };
  }
  return mark;
}

export function writeMark(book, sid, column, raw, absent = false) {
  const mark = readMark(raw, column.max);
  if (mark.kind === "invalid") return book;
  const marks = { ...book.marks, [sid]: { ...book.marks?.[sid], [column.id]: absent ? "" : mark.value } };
  if (!absent && !book.absences?.[sid]?.[column.id]) return { ...book, marks };
  const flags = { ...book.absences?.[sid] };
  if (absent) flags[column.id] = true;
  else delete flags[column.id];
  return { ...book, marks, absences: { ...book.absences, [sid]: flags } };
}

export const markKey = (bookKey, sid, cid) => JSON.stringify([bookKey, sid, cid]);
const isExam = c => ["term1_exam", "official_final_exam", "exam"].includes(c.id) ||
  /امتحان/.test(c.type || "") || /امتحان/.test(c.name || "");

export function rowStatus(book, sid) {
  const columns = book?.columns || [];
  const kinds = columns.map(c => cellMark(book, sid, c).kind);
  const unfinished = kind => ["missing", "absent", "invalid"].includes(kind);
  const workPending = kinds.some((kind, i) => unfinished(kind) && !isExam(columns[i]));
  const label = kinds.includes("invalid") ? "راجع العلامات" :
    kinds.includes("absent") ? "غياب مسجّل" :
    workPending || !columns.length ? "رصد غير مكتمل" :
    kinds.includes("missing") ? "بانتظار الامتحان" : "";
  return { label, workPending };
}

export const categories = { invalid: "غير صالح", missing: "غير مرصود", absent: "غائب", zero: "صفر" };
export function reviewBook(students, book, bookKey, drafts = {}) {
  const groups = { invalid: [], missing: [], absent: [], zero: [] };
  students.forEach((student, i) => {
    book.columns.forEach((column, j) => {
      const key = markKey(bookKey, student.id, column.id);
      const draft = drafts[key];
      const { kind } = draft != null ? readMark(draft, column.max) : cellMark(book, student.id, column);
      if (kind !== "score") groups[kind].push({ student, column, i, j, key });
    });
  });
  return groups;
}
