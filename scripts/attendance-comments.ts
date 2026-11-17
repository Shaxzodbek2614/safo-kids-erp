// Copies AppSheet's attendance notes (Attendance.Comment) into an existing database
// without re-importing anything else:  npx tsx scripts/attendance-comments.ts Kids.xlsx
// Only fills notes that are still empty, so notes written in the new system stay.
import ExcelJS from "exceljs";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "../src/db";

const file = process.argv[2];

function day(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const m = String(v ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

async function main() {
  if (!file) throw new Error("Usage: npx tsx scripts/attendance-comments.ts <Kids.xlsx>");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet("Attendance");
  if (!ws) throw new Error("Attendance sheet not found");
  const head = ws.getRow(1).values as unknown[];
  const col = (name: string) => head.indexOf(name);
  const [g, c, d, n] = [col("GroupID"), col("ContractID"), col("Date"), col("Comment")];
  let found = 0;
  let filled = 0;
  for (let i = 2; i <= ws.rowCount; i++) {
    const r = ws.getRow(i);
    const text = String(r.getCell(n).value ?? "").trim();
    const date = day(r.getCell(d).value);
    if (!text || !date) continue;
    found++;
    const rows = await db
      .update(s.attendance)
      .set({ comment: text.slice(0, 500) })
      .where(and(eq(s.attendance.groupId, String(r.getCell(g).value)), eq(s.attendance.contractId, String(r.getCell(c).value)), eq(s.attendance.date, date), isNull(s.attendance.comment)))
      .returning({ id: s.attendance.id });
    filled += rows.length;
  }
  console.log(`Izohlar: Excel'da ${found} ta, bazaga ${filled} ta yozildi`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
