import ExcelJS from "exceljs";
import { canSee, NAV } from "@/components/shell/nav";
import { awaitsNonCash, contractStatus, financeIndex, lookups, studentName } from "@/lib/data/calc";
import { CASH_LABEL } from "@/lib/data/types";
import { loadData } from "@/lib/server/load";
import { currentUser } from "@/lib/server/session";
import { todayIso } from "@/lib/today";

type Cell = string | number | null | undefined;
interface Sheet {
  page: string;
  title: string;
  columns: [header: string, width: number][];
  rows: Cell[][];
}

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
const tel = (p: string | null | undefined) => (p ? `+998${p}` : "");

/** Each list as an .xlsx file, with the same role and branch limits as its page. */
export async function GET(req: Request, ctx: RouteContext<"/export/[name]">) {
  const user = await currentUser();
  if (!user) return new Response("Avval tizimga kiring", { status: 401 });
  const { name } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const branch = q.get("filial");
  const inBranch = (id: string | null) => !branch || branch === "all" || id === branch;
  const year = Number(todayIso().slice(0, 4));

  const build: Record<string, () => Promise<Sheet>> = {
    async lidlar() {
      const d = await loadData(user, ["crm", "leads"]);
      const L = lookups(d);
      return {
        page: "/lidlar",
        title: "Lidlar",
        columns: [["Sana", 12], ["Bola", 30], ["Filial", 14], ["Status", 28], ["Yoshi", 7], ["Manba", 20], ["Manzil", 18], ["Ota", 20], ["Ota telefoni", 16], ["Ona", 20], ["Ona telefoni", 16], ["Sinov darsi", 12]],
        rows: d.leads
          .filter((l) => inBranch(l.branchId))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((l) => [l.createdAt.slice(0, 10), studentName(L, l.studentId), L.branch.get(l.branchId)?.name, l.status, l.ageGroup, L.source.get(l.sourceId)?.name, l.address, l.fatherName, tel(l.fatherPhone), l.motherName, tel(l.motherPhone), l.demoDate]),
      };
    },
    async shartnomalar() {
      const d = await loadData(user, ["crm", "contacts", "finance"]);
      const L = lookups(d);
      const fin = financeIndex(d);
      return {
        page: "/shartnomalar",
        title: "Shartnomalar",
        columns: [["№", 7], ["Bola", 30], ["Filial", 14], ["Guruh", 18], ["Status", 10], ["Turi", 9], ["Boshlangan", 12], ["Tugagan", 12], ["Oylik narx", 13], ["Hisoblangan", 14], ["Toʻlangan", 14], ["Qarz", 14], ["Shu oy qarzi", 14], ["Ota", 20], ["Ota telefoni", 16], ["Ona", 20], ["Ona telefoni", 16], ["Manzil", 18]],
        rows: d.contracts
          .filter((c) => inBranch(c.branchId))
          .sort((a, b) => b.startDate.localeCompare(a.startDate))
          .map((c) => {
            const f = fin.get(c.id);
            return [c.number, studentName(L, c.studentId), L.branch.get(c.branchId)?.name, L.group.get(c.groupId)?.name, contractStatus(c), c.type, c.startDate, c.endDate, f?.monthlyPrice ?? 0, f?.final ?? 0, f?.paid ?? 0, f?.debt ?? 0, f?.monthDebt ?? 0, c.fatherName, tel(c.fatherPhone), c.motherName, tel(c.motherPhone), c.address];
          }),
      };
    },
    async tolovlar() {
      const month = Number(q.get("oy")) || undefined;
      const d = await loadData(user, ["crm", "payments"], { month: month && month >= 1 && month <= 12 ? month : undefined });
      const L = lookups(d);
      return {
        page: "/tolovlar",
        title: month ? `Toʻlovlar ${MONTHS[month - 1]} ${year}` : "Toʻlovlar",
        columns: [["Sana", 12], ["Bola", 30], ["Shartnoma №", 12], ["Filial", 14], ["Yil", 7], ["Oy", 11], ["Summa", 14], ["Pul shakli", 11], ["Hisob", 24], ["Chegirma", 12], ["Chegirma holati", 16], ["Naqdsiz holati", 16], ["Qabul qildi", 24], ["Izoh", 30]],
        rows: d.payments
          .filter((p) => inBranch(p.branchId))
          .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
          .map((p) => {
            const c = L.contract.get(p.contractId);
            return [p.date, c ? studentName(L, c.studentId) : "—", c?.number, L.branch.get(p.branchId)?.name, p.year, MONTHS[p.month - 1], p.amount, CASH_LABEL[p.cashType ?? ""] ?? "", L.account.get(p.accountId)?.name, p.discount || null, p.discount ? p.discountStatus : null, p.cashType === "Cash" ? null : awaitsNonCash(p) ? "Tasdiqlashga" : p.nonCashStatus, L.user.get(p.accountantId)?.fullName, p.comment];
          }),
      };
    },
    /** Day visitors' payments (To'lovlar -> Kunlik to'lovlar). */
    async kunlik() {
      const month = Number(q.get("oy")) || undefined;
      const d = await loadData(user, ["dailyPayments"], { month: month && month >= 1 && month <= 12 ? month : undefined });
      const L = lookups(d);
      return {
        page: "/tolovlar",
        title: month ? `Kunlik toʻlovlar ${MONTHS[month - 1]} ${year}` : `Kunlik toʻlovlar ${year}`,
        columns: [["Sana", 12], ["Filial", 14], ["Summa", 14], ["Pul shakli", 11], ["Hisob", 24], ["Naqdsiz holati", 16], ["Qabul qildi", 24], ["Izoh", 30]],
        rows: d.dailyPayments
          .filter((p) => inBranch(p.branchId))
          .map((p) => [p.date, L.branch.get(p.branchId)?.name, p.amount, CASH_LABEL[p.cashType] ?? p.cashType, L.account.get(p.accountId)?.name, p.cashType === "Cash" ? null : awaitsNonCash(p) ? "Tasdiqlashga" : p.nonCashStatus, L.user.get(p.createdBy)?.fullName, p.comment]),
      };
    },
    async qarzdorlik() {
      const d = await loadData(user, ["crm", "contacts", "finance"]);
      const L = lookups(d);
      const fin = financeIndex(d);
      return {
        page: "/qarzdorlik",
        title: "Qarzdorlik",
        columns: [["Bola", 30], ["Shartnoma №", 12], ["Filial", 14], ["Guruh", 18], ["Status", 10], ["Umumiy qarz", 14], ["Shu oy qarzi", 14], ["Oylik narx", 13], ["Ota", 20], ["Ota telefoni", 16], ["Ona", 20], ["Ona telefoni", 16]],
        rows: d.contracts
          .filter((c) => inBranch(c.branchId) && ((fin.get(c.id)?.debt ?? 0) > 0 || (fin.get(c.id)?.monthDebt ?? 0) > 0))
          .sort((a, b) => (fin.get(b.id)?.debt ?? 0) - (fin.get(a.id)?.debt ?? 0))
          .map((c) => {
            const f = fin.get(c.id)!;
            return [studentName(L, c.studentId), c.number, L.branch.get(c.branchId)?.name, L.group.get(c.groupId)?.name, contractStatus(c), f.debt, f.monthDebt, f.monthlyPrice, c.fatherName, tel(c.fatherPhone), c.motherName, tel(c.motherPhone)];
          }),
      };
    },
    async xarajatlar() {
      const d = await loadData(user, ["expenses"]);
      const L = lookups(d);
      return {
        page: "/xarajatlar",
        title: "Xarajatlar",
        columns: [["Sana", 12], ["Kategoriya", 24], ["Nomi", 30], ["Miqdor", 9], ["Narxi", 13], ["Jami", 14], ["Pul shakli", 11], ["Hisob", 24], ["Filial", 14], ["Izoh", 30]],
        rows: d.expenses
          .filter((e) => !branch || branch === "all" || e.branchId === branch || e.branchId === null)
          .map((e) => [e.date, L.category.get(e.categoryId)?.name, e.name, e.quantity, e.unitPrice, e.quantity * e.unitPrice, CASH_LABEL[e.cashType ?? ""] ?? "", L.account.get(e.accountId)?.name, e.branchId ? L.branch.get(e.branchId)?.name : "Umumiy", e.comment]),
      };
    },
  };

  if (!Object.hasOwn(build, name)) return new Response("Topilmadi", { status: 404 });
  const sheet = await build[name]();
  const item = NAV.flatMap((n) => n.items).find((i) => i.href === sheet.page);
  if (item && !canSee(item, user.role)) return new Response("Ruxsat yoʻq", { status: 403 });

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheet.title.slice(0, 31));
  ws.columns = sheet.columns.map(([header, width]) => ({ header, width }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const r of sheet.rows) ws.addRow(r.map((v) => v ?? ""));
  sheet.columns.forEach(([h], i) => {
    if (/summa|narx|qarz|jami|hisoblangan|toʻlangan|chegirma$/i.test(h)) ws.getColumn(i + 1).numFmt = "#,##0";
  });
  const body = await wb.xlsx.writeBuffer();
  const file = `${name}-${todayIso()}.xlsx`;
  return new Response(body, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
