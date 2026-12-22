// Calculation rules from docs/TZ.md section 6. These become SQL views later.
import type { Charge, Contract, ContractStatus, DB, Group, SalaryRate, Session, User } from "./types";
import { MONTHS } from "../format";
import { recentDays, THIS_MONTH, THIS_YEAR, TODAY } from "../today";

export { TODAY, THIS_MONTH, THIS_YEAR };
export const SCHOOL_DAYS_DESC = recentDays(15);

/** Contracts sitting in a group on a given day (TakeAttendance.Students). */
export function groupRoster(db: DB, groupId: string, day: string): Contract[] {
  return db.contracts.filter((c) => c.groupId === groupId && c.startDate <= day && (!c.endDate || c.endDate >= day));
}

const ym = (y: number, m: number) => y * 12 + m;
const monthOf = (isoDate: string) => {
  const [y, m] = isoDate.split("-").map(Number);
  return { y, m };
};

// Months as one number, year * 12 + month - 1, so pickers and ranges cross the new year.
/** The books start in January 2026. */
export const FIRST_MONTH = 2026 * 12;
export const NOW_MONTH = THIS_YEAR * 12 + THIS_MONTH - 1;
/** This month and up to eleven before it, oldest first. */
export const RECENT_MONTHS = Array.from({ length: 12 }, (_, i) => NOW_MONTH - 11 + i).filter((t) => t >= FIRST_MONTH);
export const monthParts = (t: number) => ({ year: Math.floor(t / 12), month: (t % 12) + 1 });
export const monthLabel = (t: number) => `${MONTHS[t % 12]} ${Math.floor(t / 12)}`;

/** A card or bank payment still waiting for its confirmation. Cash never needs one (old AppSheet rows may still carry the mark). */
export const awaitsNonCash = (p: { cashType: string | null; nonCashStatus: string | null }) => p.cashType !== "Cash" && p.nonCashStatus === "Tasdiqlashga";

// ── Access ───────────────────────────────────────────────────────────────
export function seesAllBranches(s: Session) {
  return s.role === "Admin" || s.role === "Bosh menejer";
}

/** Branch filter applied to every list: the topbar choice, limited by role. */
export function branchScope(db: DB, s: Session): string[] {
  const me = db.users.find((u) => u.id === s.userId)!;
  const allowed = seesAllBranches(s) ? db.branches.map((b) => b.id) : me.branchIds;
  return s.branchId === "all" ? allowed : allowed.filter((b) => b === s.branchId);
}

/** The server already limits teachers to their own groups. Closed (Nofaol) groups stay in history only. */
export function visibleGroups(db: DB, s: Session): Group[] {
  const scope = branchScope(db, s);
  return db.groups.filter((g) => scope.includes(g.branchId) && g.status !== "Nofaol");
}

// ── Lookups ──────────────────────────────────────────────────────────────
export function lookups(db: DB) {
  const by = <T extends { id: string }>(xs: T[]) => {
    const m = new Map(xs.map((x) => [x.id, x]));
    return { get: (id: string | null | undefined) => (id ? m.get(id) : undefined) };
  };
  return {
    branch: by(db.branches),
    user: by(db.users),
    group: by(db.groups),
    room: by(db.rooms),
    student: by(db.students),
    contract: by(db.contracts),
    account: by(db.accounts),
    source: by(db.leadSources),
    category: by(db.expenseCategories),
    creditor: by(db.creditors),
    discountType: by(db.discountTypes),
  };
}
export type Lookups = ReturnType<typeof lookups>;

export function studentName(l: Lookups, studentId: string | null | undefined) {
  const s = l.student.get(studentId ?? "");
  return s ? `${s.firstName} ${s.lastName}` : "—";
}

export function groupLabel(l: Lookups, groupId: string | null) {
  if (!groupId) return "—";
  const g = l.group.get(groupId);
  if (!g) return "—";
  return `${g.name} · ${l.user.get(g.teacherId ?? "")?.fullName ?? ""}`;
}

// ── Contracts ────────────────────────────────────────────────────────────
export function contractStatus(c: Pick<Contract, "startDate" | "endDate">, today = TODAY): ContractStatus {
  if (c.startDate > today) return "Rejada";
  // Closing a contract sets its end to the day it is closed, so that day already counts as closed.
  if (c.endDate && c.endDate <= today) return "Nofaol";
  return "Faol";
}

/** AppSheet's Oxirgi_summa: the discount counts unless it still waits for approval. */
export function chargeFinal(ch: Charge) {
  return ch.discountStatus === "Tasdiqlashga" ? ch.basePrice : ch.basePrice - ch.discount;
}

export interface ChargeRow extends Charge {
  final: number;
  paid: number;
  monthDebt: number;
  prevDebt: number;
  endDebt: number;
}

/** Year-aware version of AppSheet's Shartnoma_summalari virtual columns. */
export function chargeRows(db: DB, contractId: string): ChargeRow[] {
  const rows = db.charges
    .filter((c) => c.contractId === contractId)
    .sort((a, b) => ym(a.year, a.month) - ym(b.year, b.month));
  const pays = db.payments.filter((p) => p.contractId === contractId);
  let carried = 0;
  return rows.map((ch) => {
    const final = chargeFinal(ch);
    const paid = pays.filter((p) => p.year === ch.year && p.month === ch.month).reduce((s, p) => s + p.amount, 0);
    const monthDebt = final - paid;
    const prevDebt = carried;
    carried += monthDebt;
    return { ...ch, final, paid, monthDebt, prevDebt, endDebt: prevDebt + monthDebt };
  });
}

export interface ContractFinance {
  base: number;
  discount: number;
  final: number;
  paid: number;
  debt: number;
  monthDebt: number;
  monthlyPrice: number;
}

export function financeIndex(db: DB, now = { year: THIS_YEAR, month: THIS_MONTH }): Map<string, ContractFinance> {
  if (db.finance) return new Map(Object.entries(db.finance));
  const out = new Map<string, ContractFinance>();
  const get = (id: string) => {
    let f = out.get(id);
    if (!f) {
      f = { base: 0, discount: 0, final: 0, paid: 0, debt: 0, monthDebt: 0, monthlyPrice: 0 };
      out.set(id, f);
    }
    return f;
  };
  for (const ch of db.charges) {
    const f = get(ch.contractId);
    const fin = chargeFinal(ch);
    f.monthlyPrice = Math.max(f.monthlyPrice, fin);
    // Charges are created ahead of time; a month that has not come yet is not a debt.
    if (ym(ch.year, ch.month) > ym(now.year, now.month)) continue;
    f.base += ch.basePrice;
    f.discount += ch.basePrice - fin;
    f.final += fin;
    if (ch.year === now.year && ch.month === now.month) f.monthDebt += fin;
  }
  for (const p of db.payments) {
    if (!p.contractId) continue;
    const f = get(p.contractId);
    f.paid += p.amount;
    if (p.year === now.year && p.month === now.month) f.monthDebt -= p.amount;
  }
  for (const f of out.values()) f.debt = f.final - f.paid;
  return out;
}

// ── Creditors (TZ 6.3) ───────────────────────────────────────────────────
export function creditorBalance(db: DB, creditorId: string) {
  const c = db.creditors.find((x) => x.id === creditorId)!;
  return c.initialBalance - db.cashFlows.filter((f) => f.creditorId === creditorId).reduce((s, f) => s + f.amount, 0);
}

// ── Groups (TZ 6.4) ──────────────────────────────────────────────────────
export function groupFill(db: DB, g: Group) {
  const capacity = db.rooms.find((r) => r.id === g.roomId)?.capacity ?? 0;
  const active = db.contracts.filter((c) => c.groupId === g.id && contractStatus(c) === "Faol").length;
  const ratio = capacity ? active / capacity : 0;
  const grade =
    ratio === 0 ? "Boʻsh" : ratio <= 0.5 ? "Yomon" : ratio <= 0.75 ? "Oʻrtacha" : ratio <= 0.85 ? "Yaxshi" : "Zoʻr";
  return { capacity, active, open: capacity - active, ratio, grade };
}

// ── Salaries (TZ 6.5, 13) ────────────────────────────────────────────────
/** The person's rate for a month: the latest start month up to it; of the same month, the one set last. A rate of 0 marks where a period ended with none after it. */
export function rateFor(db: Pick<DB, "salaryRates">, user: Pick<User, "id">, year: number, month: number): SalaryRate | null {
  const t = ym(year, month);
  let best: SalaryRate | null = null;
  for (const r of db.salaryRates) if (r.userId === user.id && ym(r.fromYear, r.fromMonth) <= t && (!best || ym(r.fromYear, r.fromMonth) >= ym(best.fromYear, best.fromMonth))) best = r;
  return best?.amount ? best : null;
}

export function salaryRows(db: DB, year: number, month: number, branchIds: string[]) {
  const days = new Map<string, number>();
  for (const a of db.staffAttendance) {
    if (a.status !== "1") continue;
    const { y, m } = monthOf(a.date);
    const k = `${a.userId}-${ym(y, m)}`;
    days.set(k, (days.get(k) ?? 0) + 1);
  }
  const given = new Map<string, number>();
  for (const p of db.salaryPayments) {
    const k = `${p.userId}-${ym(p.year, p.month)}`;
    given.set(k, (given.get(k) ?? 0) + p.amount);
  }
  // A person can have one assignment per branch in the same month.
  const extras = new Map<string, { fixed: number | null; teacherKpi: number; bonus: number; fine: number; revenueKpi: number; branchId: string }>();
  for (const a of db.salaryAssignments) {
    const k = `${a.userId}-${ym(a.year, a.month)}`;
    const e = extras.get(k);
    if (!e) extras.set(k, { fixed: a.fixed, teacherKpi: a.teacherKpi, bonus: a.bonus, fine: a.fine, revenueKpi: a.revenueKpi, branchId: a.branchId });
    else {
      e.fixed = a.fixed === null ? e.fixed : (e.fixed ?? 0) + a.fixed;
      e.teacherKpi += a.teacherKpi;
      e.bonus += a.bonus;
      e.fine += a.fine;
      e.revenueKpi += a.revenueKpi;
    }
  }

  const monthFor = (u: User, y: number, m: number) => {
    const k = `${u.id}-${ym(y, m)}`;
    const a = extras.get(k);
    const rate = rateFor(db, u, y, m);
    const present = days.get(k) ?? 0;
    const imported = a?.fixed !== null && a?.fixed !== undefined;
    const fixed = imported ? a.fixed! : rate?.kind === "Belgilangan" ? rate.amount : 0;
    const kpi = (a?.teacherKpi ?? 0) + (!imported && rate?.kind === "KPI" ? rate.amount * present : 0);
    const bonus = a?.bonus ?? 0;
    const fine = a?.fine ?? 0;
    const revenueKpi = a?.revenueKpi ?? 0;
    return { rate, present, imported, fixed, kpi, bonus, fine, revenueKpi, total: fixed + kpi + bonus + revenueKpi - fine, given: given.get(k) ?? 0 };
  };

  return db.users
    .filter((u) => {
      const a = extras.get(`${u.id}-${ym(year, month)}`);
      if (a) return branchIds.includes(a.branchId);
      return u.active && rateFor(db, u, year, month) !== null && u.branchIds.some((b) => branchIds.includes(b));
    })
    .map((user) => {
      const cur = monthFor(user, year, month);
      let prev = 0;
      for (let t = ym(2026, 1); t < ym(year, month); t++) {
        const y = Math.floor((t - 1) / 12);
        const x = monthFor(user, y, t - y * 12);
        prev += x.total - x.given;
      }
      const branchId = extras.get(`${user.id}-${ym(year, month)}`)?.branchId ?? user.branchIds[0] ?? "";
      return { id: user.id, user, userId: user.id, branchId, year, month, ...cur, prev, balance: cur.total + prev - cur.given };
    });
}

// ── Grades (TZ 13) ───────────────────────────────────────────────────────
const shift = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

export type GradePeriod = "week" | "month";

export function gradePeriods(day: string, period: GradePeriod) {
  if (period === "week") {
    const monday = shift(day, -((new Date(day).getUTCDay() + 6) % 7));
    return { cur: [monday, shift(monday, 6)], prev: [shift(monday, -7), shift(monday, -1)], curLabel: "Bu hafta", prevLabel: "Oʻtgan hafta" };
  }
  const first = `${day.slice(0, 7)}-01`;
  const lastPrev = shift(first, -1);
  const nextFirst = shift(first, 32).slice(0, 7) + "-01";
  return { cur: [first, shift(nextFirst, -1)], prev: [`${lastPrev.slice(0, 7)}-01`, lastPrev], curLabel: "Bu oy", prevLabel: "Oʻtgan oy" };
}

/** Share of children who passed, among those graded (absent ones are not counted). */
export function gradeStats(db: DB, groupId: string, field: "poem" | "habit" | "both", [from, to]: string[]) {
  const xs = db.grades.filter((g) => g.groupId === groupId && g.date >= from && g.date <= to);
  // "both": a child who failed either the poem or the habit did not pass that day.
  const mark = (g: (typeof xs)[number]) => {
    if (field !== "both") return g[field];
    const ms = [g.poem, g.habit];
    return ms.includes("Topshirolmadi") ? "Topshirolmadi" : ms.includes("Kelmadi") ? "Kelmadi" : ms.includes("Topshirdi") ? "Topshirdi" : null;
  };
  const ms = xs.map(mark);
  const ok = ms.filter((m) => m === "Topshirdi").length;
  const no = ms.filter((m) => m === "Topshirolmadi").length;
  const absent = ms.filter((m) => m === "Kelmadi").length;
  return { ok, no, absent, rate: ok + no ? ok / (ok + no) : null };
}

// ── Profit (TZ 6.6) ──────────────────────────────────────────────────────
/** The day-visitor boxes (each branch's daily box and Kunlik bosh hisob): contract money never goes there. */
export function dailyAccountIds(db: Pick<DB, "accounts">) {
  return new Set(db.accounts.filter((a) => a.kind === "daily").map((a) => a.id));
}

/** Where a box's money is collected: Kunlik bosh hisob for daily boxes, Bosh hisob for the rest. */
export function headAccount(db: Pick<DB, "accounts">, kind: string) {
  return db.accounts.find((a) => a.cashType === "Cash" && a.kind === kind && (kind === "daily" ? a.name === "Kunlik bosh hisob" : a.name === "Bosh hisob"));
}

export function profit(db: DB, branchIds: string[], year: number, month: number | null) {
  const inPeriod = (x: { year: number; month: number }) => x.year === year && (month === null || x.month === month);
  const fromContracts = db.payments.filter((p) => branchIds.includes(p.branchId) && inPeriod(p)).reduce((s, p) => s + p.amount, 0);
  // Day visitors pay without a contract; their money counts as income, shown on its own line.
  const daily = (db.dailyPayments ?? []).filter((p) => branchIds.includes(p.branchId) && inPeriod(p)).reduce((s, p) => s + p.amount, 0);
  const income = fromContracts + daily;
  // Company-wide expenses have no branch, so they only count for the whole company.
  const whole = branchIds.length === db.branches.length;
  const expense = db.expenses
    .filter((e) => (e.branchId === null ? whole : branchIds.includes(e.branchId)) && inPeriod(e))
    .reduce((s, e) => s + e.quantity * e.unitPrice, 0);
  const salary = db.salaryPayments.filter((p) => branchIds.includes(p.branchId) && inPeriod(p)).reduce((s, p) => s + p.amount, 0);
  return { income, fromContracts, daily, expense, salary, profit: income - expense - salary };
}
