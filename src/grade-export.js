import { zipSync, strToU8 } from "fflate";
import { formatGradeInArabicWords } from "./arabic-grade-words.js";

export function gradeSheet({ title, subtitle, students, book, calc, science, stats, eleventh, term, split }) {
  const labels = book.columns.map(c => {
    const label = stats && c.id === "term1_quiz" ? "مذاكرة" :
      stats && c.id === "term1_exam" ? "الامتحان الأخير" : c.name;
    return label + " /" + c.max;
  });
  const results = students.map(calc);
  const max = results[0]?.max;
  const work = term || split || results.some(c => c.split);
  const final = term ? (eleventh ? "المحصلة النهائية" : "المعدل النهائي") : split ? "العلامة النهائية" : "المجموع";
  const headers = ["#", "اسم الطالب", ...labels, ...(work ? [(eleventh ? "محصلة الأعمال" : "درجة الأعمال") + " /" + max] : []),
    final + (max ? " /" + max : ""), "النسبة",
    ...(science ? ["محصلة العلوم", "محصلة الفيزياء والكيمياء", "مجموع المحصلتين"] : []), "كتابة"];
  const percent = 3 + labels.length + Number(work);
  const rows = students.map((s, i) => {
    const c = results[i], pair = science?.(s);
    const marks = book.columns.map(col => {
      const value = book.marks[s.id]?.[col.id];
      return value == null || value === "" ? null : Number(value);
    });
    const empty = marks.every(v => v == null);
    const pending = c.split && (c.final == null || c.pendingExam);
    return [i+1, s.name, ...marks, ...(work ? [empty ? null : c.works] : []),
      pending ? "بانتظار الامتحان" : empty ? null : c.got,
      empty || pending ? null : Math.round(c.pct * 10) / 1000,
      ...(science ? [pair?.science, pair?.physicsChemistry, pair?.total] : []),
      empty || pending ? null : formatGradeInArabicWords(c.got)];
  });
  return { title, subtitle, headers, rows, percent };
}

const escape = v => String(v ?? "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function gradePrint({title, subtitle, headers, rows, percent}) {
  const table = rows.map(row => "<tr>" + row.map((v,i) => {
    const value = i === percent && v != null ? Math.round(v * 1000)/10 + "%" : v;
    const low = (i === percent-1 || i === headers.length-1) && row[percent] != null && row[percent] < 0.5;
    return '<td' + (low ? ' class="failing-mark"' : '') + '>' + escape(value) + '</td>';
  }).join("") + "</tr>").join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>دفتر العلامات</title><style>
  @page{size:A4 landscape;margin:10mm}body{font-family:Arial,sans-serif;text-align:center;color:#152f4d}
  h1{font-size:17pt;margin:0}p{font-size:11pt}table{border-collapse:collapse;width:100%;font-size:${headers.length>13?8:10}pt}
  th,td{padding:5px 3px;border:1px solid #8292a5;overflow-wrap:break-word}thead{display:table-header-group}
  th{background:#e4eef7}td:nth-child(2){width:13%;text-align:right}td:last-child{width:14%}tr{break-inside:avoid}
  .failing-mark{color:#ac1919;text-decoration:underline}</style></head><body><h1>${escape(title)}</h1>
  <p>${escape(subtitle)}</p><table><thead><tr>${headers.map(h=>"<th>"+escape(h)+"</th>").join("")}</tr></thead>
  <tbody>${table}</tbody></table></body></html>`;
}

const colName = i => (i >= 26 ? colName(Math.floor(i/26)-1) : "") + String.fromCharCode(65 + i%26);
const sheetNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rels = entries => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries.map(([type,target],i)=>`<Relationship Id="rId${i+1}" Type="${relNS}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
const styles = `<styleSheet xmlns="${sheetNS}">
<fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1C3F66"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF176B73"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">${[0,2,3,0].map((fill,i)=>`<xf xfId="0" fontId="${fill?1:0}" fillId="${fill}" borderId="0" numFmtId="${i===3?10:0}" applyNumberFormat="1" applyAlignment="1" applyFont="1" applyFill="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>`).join("")}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

// Only inline strings for human-entered labels and names, never spreadsheet formulae.
export function gradeWorkbook({title, subtitle, headers, rows, percent}) {
  const last = colName(headers.length-1);
  const columns = headers.map((_,i)=>`<col min="${i+1}" max="${i+1}" width="${i===0?6:i===1?31:i===headers.length-1?37:17}" customWidth="1"/>`).join("");
  const body = [[title],[subtitle],headers,...rows].map((row,r)=>{
    const cells = row.map((v,i)=>{
      if(v==null) return "";
      const style = r<2?1:r===2?2:i===percent?3:0;
      const attrs = `r="${colName(i)}${r+1}" s="${style}"`;
      if(typeof v==="number") {
        if(!Number.isFinite(v)) throw new Error("تحقّق من العلامات غير الرقمية.");
        return `<c ${attrs}><v>${v}</v></c>`;
      }
      return `<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${escape(v)}</t></is></c>`;
    }).join("");
    return `<row r="${r+1}" ht="${r===2?48:31}" customHeight="1">${cells}</row>`;
  }).join("");
  const files = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": rels([["officeDocument","xl/workbook.xml"]]),
    "xl/workbook.xml": `<workbook xmlns="${sheetNS}" xmlns:r="${relNS}"><sheets><sheet name="دفتر العلامات" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": rels([["worksheet","worksheets/sheet1.xml"],["styles","styles.xml"]]),
    "xl/styles.xml": styles,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${sheetNS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
      <sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>${columns}</cols><sheetData>${body}</sheetData>
      <autoFilter ref="A3:${last}${rows.length+3}"/><mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells>
      <pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>`
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([path,xml])=>[path,strToU8(xml)])));
}
