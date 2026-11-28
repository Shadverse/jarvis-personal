import { analyzeDocument, readDocument } from "./document-analysis.mjs";

export const reportTypes = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const rootParts = { docx: "word/document.xml", xlsx: "xl/workbook.xml", pptx: "ppt/presentation.xml" };

export async function documentReport(document, processor, format, rtl, signal) {
  if (!Object.hasOwn(reportTypes, format) || !processor?.write.includes(format))
    return { error: "file_processor" };
  const extracted = await readDocument(document, processor, signal);
  if (extracted.error) return extracted;
  if (signal?.aborted) return { error: "file_processor" };
  const analysis = analyzeDocument(document.name, extracted, "");
  const lines = analysis.passages.map(({ label, text }) => `${label} · ${text}`);
  if (analysis.truncated)
    lines.push(rtl ? "بخشی از محتوا به دلیل محدودیت پردازش حذف شد." : "Processing limits omitted part of the content.");
  for (const table of analysis.tables) {
    lines.push(`${table.label} · ${rtl ? "تعداد" : "Count"}: ${table.rowCount}`);
    for (const column of table.columns)
      lines.push(`${column.label} · ${rtl ? "مجموع" : "Total"}: ${column.total ?? "—"} · ${rtl ? "کمینه" : "Min"}: ${column.min ?? "—"} · ${rtl ? "بیشینه" : "Max"}: ${column.max ?? "—"}`);
  }
  return renderReport(processor, format, document.name, lines.slice(0, 24), rtl, extracted.tables, signal);
}

export async function renderReport(processor, format, title, lines, rtl, tables = [], signal) {
  if (!Object.hasOwn(reportTypes, format) || !processor?.write.includes(format))
    return { error: "file_processor" };
  const output = await processor.run({ operation: "generate", kind: format, title, lines, tables, rtl }, signal);
  if (output.error) return output;
  if (typeof output.content !== "string" || output.content.length > 2_800_000)
    return { error: "file_processor" };
  const bytes = Buffer.from(output.content, "base64");
  if (bytes.length > 2 * 1024 * 1024 || bytes.toString("base64") !== output.content)
    return { error: "file_processor" };
  const valid = format === "pdf"
    ? bytes.subarray(0, 5).toString() === "%PDF-" && bytes.subarray(-1024).includes("%%EOF")
    : bytes.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4])) &&
      bytes.includes("[Content_Types].xml") && bytes.includes(rootParts[format]) &&
      bytes.subarray(-65_557).includes(Buffer.from([80, 75, 5, 6]));
  return valid ? { bytes } : { error: "file_processor" };
}
