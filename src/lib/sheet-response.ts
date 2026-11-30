import "server-only";
import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { toCSV } from "@/lib/csv";
import { todayISO } from "@/lib/format";

export type Cell = string | number | null;
export interface Sheet { name: string; headers: string[]; rows: Cell[][]; money: number[]; pct?: number[] }
export const brDate = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

/** Gera a resposta de download (CSV com “;” ou XLSX formatado em R$). */
export async function sheetResponse(sheet: Sheet, formato: "csv" | "xlsx", orgName: string) {
  return sheetsResponse([sheet], formato, orgName);
}

/** Várias abas no Excel; no CSV vai só a primeira. */
export async function sheetsResponse(sheets: Sheet[], formato: "csv" | "xlsx", orgName: string) {
  const sheet = sheets[0]!;
  const file = `${sheet.name.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-")}-${todayISO()}`;
  if (formato === "csv") {
    return new NextResponse(toCSV(sheet.headers, sheet.rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file}.csv"`, "cache-control": "no-store" } });
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "Bambolê - Gestão 360°";
  for (const sh of sheets) addSheet(wb, sh, orgName);
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf as ArrayBuffer, { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${file}.xlsx"`, "cache-control": "no-store" } });
}

function addSheet(wb: ExcelJS.Workbook, sheet: Sheet, orgName: string) {
  const ws = wb.addWorksheet(sheet.name.slice(0, 31));
  ws.addRow([`${orgName} · ${sheet.name} · gerado em ${brDate(todayISO())}`]).font = { bold: true, size: 12 };
  ws.addRow([]);
  const head = ws.addRow(sheet.headers);
  head.font = { bold: true, color: { argb: "FFFFFDF9" } };
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF695044" } }; });
  sheet.rows.forEach((r) => ws.addRow(r));
  sheet.money.forEach((i) => { ws.getColumn(i + 1).numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00'; });
  (sheet.pct ?? []).forEach((i) => { ws.getColumn(i + 1).numFmt = '0.0"%"'; });
  ws.columns.forEach((col, i) => { col.width = i === 0 ? 30 : Math.min(40, Math.max(12, (sheet.headers[i]?.length ?? 10) + 4)); });
  ws.views = [{ state: "frozen", ySplit: 3 }];
}
