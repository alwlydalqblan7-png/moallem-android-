// Reconcile complete localStorage snapshots. A gradebook and its student
// roster share IDs; never silently combine independent edits to the two.
export const sameData = (a, b) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => a[k] === b[k]);

export function checkRecords(data) {
  const invalid = () => { throw new Error("تعذر التحقق من السجلات. لم تُستبدل البيانات."); };
  if (!data || typeof data !== "object" || Array.isArray(data)) invalid();
  for (const [key, value] of Object.entries(data)) {
    if (!key.startsWith("m2_") || typeof value !== "string") invalid();
    try { JSON.parse(value); } catch { invalid(); }
  }
  const students = JSON.parse(data.m2_students ?? "null");
  const books = JSON.parse(data.m2_gradebooks ?? "null");
  if (!Array.isArray(students) || students.some(s => !s || s.id == null) ||
      !books || typeof books !== "object" || Array.isArray(books)) invalid();
  return data;
}

export function mergeThreeWay(base, local, remote) {
  const merged = {}, conflicts = [];
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  for (const key of keys) {
    const b = base[key], l = local[key], r = remote[key];
    if (l === b) { if (r !== undefined) merged[key] = r; }
    else if (r === b || l === r) { if (l !== undefined) merged[key] = l; }
    else conflicts.push(key);
  }
  if (local.m2_students !== remote.m2_students) {
    const dependent = ["m2_gradebooks", "m2_attendance", "m2_attendance_history", "m2_student_notes"];
    const changed = (a,b) => a.m2_students !== base.m2_students &&
      dependent.some(k => b[k] !== base[k] && b[k] !== a[k]);
    if (changed(local,remote) || changed(remote,local)) conflicts.push("roster");
  }
  return { merged, conflicts };
}

// Restore the previous snapshot on a quota error. Write only modified fields.
export function replaceRecords(store, before, after) {
  const write = (a,b) => {
    for (const key of Object.keys(a)) if (a[key] !== b[key]) store.removeItem(key);
    for (const [key, value] of Object.entries(b)) if (value !== a[key]) store.setItem(key, value);
  };
  try { write(before, after); }
  catch (err) { write(after, before); throw err; }
}
