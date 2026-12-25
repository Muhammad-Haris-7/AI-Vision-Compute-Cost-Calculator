// Bill of materials as CSV and Excel (spec 14.5).
import ExcelJS from 'exceljs';

const COLUMNS = [['line', 'Line'], ['item', 'Item'], ['qty', 'Quantity'], ['unitPrice', 'Unit price (Rs)'], ['total', 'Total (Rs)'], ['tag', 'Price tag'], ['date', 'Price date'], ['derivation', 'Where the quantity comes from'], ['flags', 'Flags']];
const value = (row, key) => (key === 'flags' ? (row.flags || []).join(', ') : row[key] ?? '');
// text that starts like a formula is prefixed so a spreadsheet does not run it
const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const cell = (v) => `"${String(safe(v)).replaceAll('"', '""')}"`;

export function bomCsv(plan) {
  const rows = [COLUMNS.map(([, h]) => h), ...plan.bom.map((r) => COLUMNS.map(([k]) => value(r, k)))];
  return `\uFEFF${[...rows.map((r) => r.map(cell).join(',')), cell(plan.note)].join('\r\n')}\r\n`;
}

export async function bomXlsx(plan) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Bill of materials');
  sheet.columns = COLUMNS.map(([key, header]) => ({ key, header, width: key === 'item' || key === 'derivation' ? 40 : 16 }));
  for (const r of plan.bom) sheet.addRow(Object.fromEntries(COLUMNS.map(([k]) => [k, safe(value(r, k))])));
  sheet.getRow(1).font = { bold: true };
  for (const k of ['unitPrice', 'total']) sheet.getColumn(k).numFmt = '#,##0';
  sheet.addRow([]);
  sheet.addRow([plan.note]);
  return Buffer.from(await book.xlsx.writeBuffer());
}
