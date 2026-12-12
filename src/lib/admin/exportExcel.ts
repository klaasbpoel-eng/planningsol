/** One way to download a Beheer list as Excel: plain rows, Dutch column names, real numbers. */
export async function downloadExcel(fileName: string, sheetName: string, rows: Record<string, string | number | null>[]) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.json_to_sheet(rows);
  const headers = Object.keys(rows[0] ?? {});
  sheet["!cols"] = headers.map((header) => ({
    wch: Math.min(50, Math.max(header.length, ...rows.map((row) => String(row[header] ?? "").length)) + 2),
  }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName.slice(0, 31));
  XLSX.writeFile(book, fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`);
}
