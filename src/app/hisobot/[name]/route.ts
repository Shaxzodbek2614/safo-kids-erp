import { canSee, NAV } from "@/components/shell/nav";
import { branchScope, FIRST_MONTH, lookups, monthLabel, salaryRows } from "@/lib/data/calc";
import { CASH_LABEL } from "@/lib/data/types";
import { date, money, percent } from "@/lib/format";
import { loadData } from "@/lib/server/load";
import { ReportPdf } from "@/lib/server/report-pdf";
import { currentUser, type SessionUser } from "@/lib/server/session";
import { todayIso } from "@/lib/today";

interface Ask {
  user: SessionUser;
  year: number;
  month: number;
  label: string;
  /** The branch picked in the top bar, or "all". */
  branchId: string;
}

const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

/** One month's expenses: totals by category, then every entry. */
async function expenses({ user, year, month, label, branchId }: Ask) {
  const db = await loadData(user, ["expenses"]);
  const L = lookups(db);
  const scope = branchScope(db, { role: user.role, userId: user.id, branchId });
  const rows = db.expenses.filter((e) => (e.branchId === null || scope.includes(e.branchId)) && e.year === year && e.month === month).sort((a, b) => a.date.localeCompare(b.date));
  const cost = (e: (typeof rows)[number]) => e.quantity * e.unitPrice;
  const total = sum(rows, cost);
  const share = (n: number) => percent(total ? n / total : 0);
  const group = (key: (e: (typeof rows)[number]) => string) => {
    const out = new Map<string, { n: number; total: number }>();
    for (const e of rows) {
      const g = out.get(key(e)) ?? { n: 0, total: 0 };
      out.set(key(e), { n: g.n + 1, total: g.total + cost(e) });
    }
    return [...out].sort((a, b) => b[1].total - a[1].total).map(([name, g]) => [name, String(g.n), money(g.total), share(g.total)]);
  };
  const columns = (first: string) => [{ label: first }, { label: "Yozuvlar", right: true, width: 26 }, { label: "Summa (soʻm)", right: true, width: 38 }, { label: "Ulushi", right: true, width: 22 }];
  const totals = ["Jami", String(rows.length), money(total), rows.length ? "100%" : "—"];

  const pdf = new ReportPdf("Xarajatlar hisoboti", label);
  pdf.table("Kategoriyalar boʻyicha", { columns: columns("Kategoriya"), rows: group((e) => L.category.get(e.categoryId)?.name ?? "Kategoriyasiz"), total: totals });
  pdf.table("Toʻlov shakli boʻyicha", { columns: columns("Toʻlov shakli"), rows: group((e) => CASH_LABEL[e.cashType ?? ""] ?? "—"), total: totals });
  pdf.table("Barcha xarajatlar", {
    columns: [{ label: "Sana", width: 20 }, { label: "Nomi" }, { label: "Kategoriya", width: 34 }, { label: "Soni", right: true, width: 14 }, { label: "Narxi", right: true, width: 23 }, { label: "Jami", right: true, width: 24 }, { label: "Toʻlov", width: 17 }],
    rows: rows.map((e) => [date(e.date), e.comment && e.comment.trim().toLowerCase() !== e.name.trim().toLowerCase() ? `${e.name}\n${e.comment}` : e.name, L.category.get(e.categoryId)?.name ?? "—", String(e.quantity), money(e.unitPrice), money(cost(e)), CASH_LABEL[e.cashType ?? ""] ?? "—"]),
    total: ["Jami", "", "", "", "", money(total), ""],
  });
  return pdf;
}

/** One month's salaries: what each branch pays in total, then every branch's staff on pages of its own. */
async function salaries({ user, year, month, label, branchId }: Ask) {
  const db = await loadData(user, ["salaries", "staffAttendance"]);
  const scope = branchScope(db, { role: user.role, userId: user.id, branchId });
  const rows = salaryRows(db, year, month, scope).sort((a, b) => b.total - a.total || a.user.fullName.localeCompare(b.user.fullName));
  // Someone who works for several branches is no single branch's cost.
  const shared = (r: (typeof rows)[number]) => r.user.branchIds.length > 1;
  const sections = [
    ...db.branches
      .filter((b) => scope.includes(b.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((b) => ({ name: b.name, rows: rows.filter((r) => !shared(r) && r.branchId === b.id) })),
    { name: "Umumiy xodimlar (bir nechta filial)", rows: rows.filter(shared) },
  ].filter((s) => s.rows.length);
  const num = (label: string, width = 24) => ({ label, right: true, width });
  const totals = (xs: typeof rows) => [money(sum(xs, (r) => r.total)), money(sum(xs, (r) => r.prev)), money(sum(xs, (r) => r.given)), money(sum(xs, (r) => r.balance))];

  const pdf = new ReportPdf("Oyliklar hisoboti", label, "landscape");
  pdf.table("Filiallar boʻyicha", {
    columns: [{ label: "Filial" }, num("Xodimlar"), num("Hisoblangan", 36), num("Avvalgi oydan", 36), num("Berildi", 36), num("Qoldiq", 36)],
    rows: sections.map((s) => [s.name, String(s.rows.length), ...totals(s.rows)]),
    total: ["Jami", String(rows.length), ...totals(rows)],
  });
  pdf.note("Summalar soʻmda. Qoldiq = hisoblangan + avvalgi oydan − berildi. Manfiy qoldiq — ortiqcha berilgan.");
  for (const s of sections) {
    pdf.newPage();
    pdf.table(`${s.name} — ${label}`, {
      columns: [{ label: "№", right: true, width: 9 }, { label: "Xodim" }, { label: "Lavozim", width: 36 }, num("Belgilangan"), num("KPI", 21), num("Bonus", 21), num("Jarima", 19), num("Hisoblangan"), num("Avvalgi oydan"), num("Berildi"), num("Qoldiq")],
      rows: s.rows.map((r, i) => [String(i + 1), r.user.fullName, r.user.role, ...[r.fixed, r.kpi + r.revenueKpi, r.bonus, -r.fine].map((n) => (n ? money(n) : "—")), ...totals([r])]),
      total: ["", "Jami", `${s.rows.length} ta xodim`, ...[sum(s.rows, (r) => r.fixed), sum(s.rows, (r) => r.kpi + r.revenueKpi), sum(s.rows, (r) => r.bonus), -sum(s.rows, (r) => r.fine)].map((n) => (n ? money(n) : "—")), ...totals(s.rows)],
    });
  }
  return pdf;
}

const REPORTS = { xarajatlar: { page: "/xarajatlar", build: expenses }, oyliklar: { page: "/oyliklar", build: salaries } };

/** A month's report as a PDF file, with the same role and branch limits as its page. */
export async function GET(req: Request, ctx: RouteContext<"/hisobot/[name]">) {
  const user = await currentUser();
  if (!user) return new Response("Avval tizimga kiring", { status: 401 });
  const { name } = await ctx.params;
  if (!Object.hasOwn(REPORTS, name)) return new Response("Topilmadi", { status: 404 });
  const report = REPORTS[name as keyof typeof REPORTS];
  const item = NAV.flatMap((n) => n.items).find((i) => i.href === report.page);
  if (!item || !canSee(item, user.role)) return new Response("Ruxsat yoʻq", { status: 403 });

  const q = new URL(req.url).searchParams;
  const [, y, m] = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(q.get("oy") ?? "") ?? [];
  const at = Number(y) * 12 + Number(m) - 1;
  const today = todayIso();
  if (!(at >= FIRST_MONTH && at <= Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1)) return new Response("Oy notoʻgʻri", { status: 400 });

  const pdf = await report.build({ user, year: Number(y), month: Number(m), label: monthLabel(at), branchId: q.get("filial") || "all" });
  return new Response(pdf.finish(), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}-${y}-${m}.pdf"`, "Cache-Control": "no-store" },
  });
}
