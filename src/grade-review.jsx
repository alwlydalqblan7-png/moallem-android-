import React from "react";
import { categories, cellMark, readMark } from "./grade-review.js";
import "./grade-review.css";

export function MarkCell({ student, column, book, draft, onDraft, onCommit, cellId }) {
  const mark = cellMark(book, student.id, column);
  const absent = mark.kind === "absent" && draft == null;
  const raw = draft ?? (absent ? "" : book.marks?.[student.id]?.[column.id] ?? "");
  const error = readMark(raw, column.max).message;
  const description = student.name + " • " + column.name;
  const reset = () => onDraft(undefined);
  const toggle = () => {
    if (!absent && raw !== "" && !window.confirm("استبدال علامة " + description + " بحالة غائب؟")) return;
    onCommit("", !absent);
  };
  return <td className="mark-cell">
    <div className="mark-entry">
      <input className="mark" type="text" inputMode="decimal" autoComplete="off"
        id={cellId} value={raw} placeholder={absent ? "غائب" : "—"}
        aria-label={description} aria-invalid={Boolean(error)}
        aria-describedby={error ? cellId + "-error" : undefined}
        onChange={event => onDraft(event.target.value)}
        onBlur={() => { if (draft != null && !error) onCommit(raw, false); }}
        onKeyDown={event => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") reset();
        }} />
      <button type="button" aria-pressed={absent} title={absent ? "إلغاء الغياب" : "تسجيل غياب"}
        aria-label={(absent ? "إلغاء غياب " : "تسجيل غياب ") + description}
        disabled={Boolean(error)} onClick={toggle}>غ</button>
    </div>
    {error && <div className="mark-error" id={cellId + "-error"} role="alert">
      {error}{draft != null && <button type="button" onClick={reset}>تراجع</button>}
    </div>}
  </td>;
}

export function ReviewList({ groups, jump }) {
  return <div className="review-list">
    {Object.entries(categories).map(([kind, label]) => {
      const entries = groups[kind];
      if (!entries.length) return null;
      return <details key={kind} open={kind !== "zero"}>
        <summary>{label} ({entries.length})</summary>
        {entries.map(({student, column, i, j, key}) =>
          <button key={key} type="button" onClick={()=>jump(i, j)}>
            <span>{i + 1}. {student.name} · {column.name}</span><span>تعديل ←</span>
          </button>)}
      </details>;
    })}
  </div>;
}
