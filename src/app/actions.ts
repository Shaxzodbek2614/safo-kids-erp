"use server";

// Every write goes through here. The UI hides what a role cannot do, but these
// checks are the real rules (docs/TZ.md sections 3, 5 and 13).
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema as s } from "@/db";
import { canEditPayments, canMarkStaff, canSetContractTerms, canSeeExternalFlow, canSeeInternalFlow, canSetSalaryRates, paymentCashTypes } from "@/lib/data/permissions";
import { LEAD_STATUSES, ROLES, STATUSES, type ActionResult, type DB, type FileRef, type LeadStatus, type Role, type TelegramReport } from "@/lib/data/types";
import { createMonthlyCharges } from "@/lib/server/charges";
import { allowedBranches, allowedGroupIds, seesAll } from "@/lib/server/load";
import { hashPassword } from "@/lib/server/password";
import { login, loginWithTelegram, logout, requireUser, type SessionUser } from "@/lib/server/session";
import { todayIso } from "@/lib/today";
import { contractStatus, financeIndex } from "@/lib/data/calc";
import { money as formatSum, phoneDigits } from "@/lib/format";

class Denied extends Error {}
const deny = (msg = "Bu amal uchun ruxsat yoʻq"): never => {
  throw new Denied(msg);
};
const newId = () => randomBytes(6).toString("hex");
const period = (date: string) => ({ year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) });
const money = (n: unknown) => {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v <= 0 || v > 100_000_000_000) deny("Summa notoʻgʻri");
  return v;
};
const clean = (v: string | null | undefined) => v?.trim() || null;
const whole = (v: unknown, min: number, max: number, what: string) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : deny(`${what} notoʻgʻri`);
};

async function act<T = undefined>(fn: (u: SessionUser) => Promise<T>): Promise<ActionResult<T>> {
  const user = await requireUser();
  try {
    return { ok: true, value: await fn(user) };
  } catch (e) {
    if (e instanceof Denied) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Saqlab boʻlmadi, qayta urining" };
  }
}

async function log(table: string, rowId: string, action: string, before: unknown, after: unknown, u: SessionUser) {
  await db.insert(s.auditLog).values({ tableName: table, rowId, action, before: before ?? null, after: after ?? null, userId: u.id });
}

async function inScope(u: SessionUser, branchId: string) {
  if (!(await allowedBranches(u)).includes(branchId)) deny();
}

const isOffice = (r: Role) => ["Admin", "Bosh menejer", "Filial menejeri", "Administrator+Hisobchi", "Administrator", "Hisobchi"].includes(r);
const isCashDesk = (r: Role) => ["Admin", "Bosh menejer", "Administrator+Hisobchi", "Hisobchi"].includes(r);
const daysSince = (ts: string) => (Date.now() - Date.parse(`${ts.slice(0, 10)}T00:00:00Z`)) / 86_400_000;

// ── Auth ─────────────────────────────────────────────────────────────────
export async function signIn(_: string | null, form: FormData) {
  const error = await login(String(form.get("login") ?? ""), String(form.get("password") ?? ""));
  if (error) return error;
  redirect("/");
}

/** Called by /tg inside the Telegram Mini App. */
export async function telegramSignIn(initData: string): Promise<{ ok: boolean; error?: string }> {
  const error = await loginWithTelegram(String(initData ?? ""));
  return error ? { ok: false, error } : { ok: true };
}

export async function signOut() {
  await logout();
  redirect("/login");
}

// ── Payments ─────────────────────────────────────────────────────────────
/** Payment day: never ahead of today; Admin and Bosh menejer may go further back than others. */
function paymentDay(u: SessionUser, d: string | null | undefined) {
  const today = todayIso();
  if (!d) return today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) deny("Sana notoʻgʻri");
  if (d > today) deny("Kelajak sana boʻlishi mumkin emas");
  const oldest = new Date(Date.parse(today) - (seesAll(u) ? 366 : 31) * 86_400_000).toISOString().slice(0, 10);
  if (d < oldest) deny(seesAll(u) ? "Sana bir yildan eski" : "Sana 31 kundan eski boʻlishi mumkin emas");
  return d;
}

/** The month a payment is for: as AppSheet's Year/Month, chosen apart from the payment day. */
function payFor(date: string, year?: number, month?: number) {
  if (year === undefined || month === undefined) return period(date);
  const now = period(todayIso());
  const y = whole(year, now.year - 2, now.year + 1, "Yil");
  const m = whole(month, 1, 12, "Oy");
  return { year: y, month: m };
}

export async function addPayment(p: { contractId: string; amount: number; cashType: string; accountId: string; discountTypeId: string | null; discount: number; comment: string | null; date?: string | null; year?: number; month?: number }) {
  return act(async (u) => {
    const accounts = await db.select({ cashType: s.accounts.cashType, responsibles: s.accounts.responsibles }).from(s.accounts);
    if (!paymentCashTypes(u.role, u.id, accounts).includes(p.cashType as never)) deny("Bu pul shaklini kiritish huquqi sizda yoʻq");
    const [c] = await db.select().from(s.contracts).where(eq(s.contracts.id, p.contractId));
    if (!c) deny("Shartnoma topilmadi");
    await inScope(u, c.branchId);
    // A closed contract may only pay off what it still owes.
    if (contractStatus(c, todayIso()) === "Nofaol") {
      const [charges, payments] = await Promise.all([db.select().from(s.charges).where(eq(s.charges.contractId, c.id)), db.select().from(s.payments).where(eq(s.payments.contractId, c.id))]);
      const debt = financeIndex({ charges, payments } as unknown as DB, period(todayIso())).get(c.id)?.debt ?? 0;
      if (debt <= 0) deny("Shartnoma nofaol: toʻlov kiritib boʻlmaydi");
      if (money(p.amount) > debt) deny(`Shartnoma nofaol: faqat qarzigacha (${formatSum(debt)} soʻm) toʻlov qabul qilinadi`);
    }
    const [acc] = await db.select().from(s.accounts).where(eq(s.accounts.id, p.accountId));
    if (!acc || acc.cashType !== p.cashType) deny("Hisob notoʻgʻri");
    if (!acc.responsibles.includes(u.id)) deny("Bu hisobga masʼul emassiz");
    let discount = 0;
    if (p.discountTypeId) {
      const [t] = await db.select().from(s.discountTypes).where(eq(s.discountTypes.id, p.discountTypeId));
      discount = Math.round(Number(p.discount) || 0);
      if (!t || discount < 0 || discount > t.maxAmount) deny("Chegirma ruxsat etilgan miqdordan oshdi");
    }
    const date = paymentDay(u, p.date);
    const [g] = c.groupId ? await db.select().from(s.groups).where(eq(s.groups.id, c.groupId)) : [];
    const row = {
      id: newId(),
      branchId: c.branchId,
      contractId: c.id,
      date,
      ...payFor(date, p.year, p.month),
      amount: money(p.amount),
      cashType: p.cashType,
      accountId: acc.id,
      accountantId: u.id,
      teacherId: g?.teacherId ?? null,
      groupId: c.groupId,
      discountTypeId: p.discountTypeId,
      discount,
      discountStatus: discount ? "Tasdiqlashga" : null,
      nonCashStatus: p.cashType === "Cash" ? null : "Tasdiqlashga",
      comment: clean(p.comment),
      createdBy: u.id,
    };
    await db.insert(s.payments).values(row);
    await log("payments", row.id, "insert", null, row, u);
  });
}

export async function updatePayment(id: string, patch: { amount: number; date: string; cashType: string; accountId: string; comment: string | null; year?: number; month?: number }) {
  return act(async (u) => {
    if (!canEditPayments(u.role)) deny();
    const [before] = await db.select().from(s.payments).where(eq(s.payments.id, id));
    if (!before) deny("Toʻlov topilmadi");
    if (patch.date > todayIso()) deny("Kelajak sana kiritib boʻlmaydi");
    const [acc] = await db.select().from(s.accounts).where(eq(s.accounts.id, patch.accountId));
    if (!acc || acc.cashType !== patch.cashType) deny("Hisob notoʻgʻri");
    const forMonth = patch.year !== undefined ? payFor(patch.date, patch.year, patch.month) : { year: before.year, month: before.month };
    // A payment turned into cash needs no confirmation; one turned into card or bank waits for it again.
    const kind = patch.cashType === before.cashType ? {} : patch.cashType === "Cash" ? { nonCashStatus: null, nonCashConfirmedBy: null } : { nonCashStatus: "Tasdiqlashga", nonCashConfirmedBy: null };
    const after = { amount: money(patch.amount), date: patch.date, ...forMonth, cashType: patch.cashType, accountId: acc.id, ...kind, comment: clean(patch.comment), updatedAt: sql`now()` as never, updatedBy: u.id };
    await db.update(s.payments).set(after).where(eq(s.payments.id, id));
    await log("payments", id, "update", before, patch, u);
  });
}

export async function deletePayment(id: string) {
  return act(async (u) => {
    if (!canEditPayments(u.role)) deny();
    const [before] = await db.select().from(s.payments).where(eq(s.payments.id, id));
    if (!before) deny("Toʻlov topilmadi");
    await db.delete(s.payments).where(eq(s.payments.id, id));
    await log("payments", id, "delete", before, null, u);
  });
}

export async function confirmPayment(id: string, what: "discount" | "noncash") {
  return act(async (u) => {
    const [p] = await db.select().from(s.payments).where(eq(s.payments.id, id));
    if (!p) deny("Toʻlov topilmadi");
    await inScope(u, p.branchId);
    const age = daysSince(p.createdAt);
    const allowed =
      u.role === "Admin" || (u.role === "Bosh menejer" && age <= 30) || (what === "discount" && u.role === "Filial menejeri" && age <= 7);
    if (!allowed) deny("Tasdiqlash muddati oʻtgan yoki ruxsat yoʻq");
    if (what === "noncash" && p.cashType === "Cash") deny("Naqd toʻlov tasdiqlanmaydi");
    await db.update(s.payments).set(what === "discount" ? { discountStatus: "Tasdiqlandi", discountConfirmedBy: u.fullName } : { nonCashStatus: "Tasdiqlandi", nonCashConfirmedBy: u.fullName }).where(eq(s.payments.id, id));
    await log("payments", id, `confirm-${what}`, null, null, u);
  });
}

// ── Day visitors ──────────────────────────────────────────────────────────
/** Cash goes to the branch's own daily box, never the branch box; card to the card account the user runs. */
async function dailyAccount(u: SessionUser, branchId: string, cashType: string) {
  const accounts = await db.select().from(s.accounts);
  if (!paymentCashTypes(u.role, u.id, accounts).includes(cashType as never)) deny("Bu pul shaklini kiritish huquqi sizda yoʻq");
  if (cashType === "Cash") {
    const [b] = await db.select().from(s.branches).where(eq(s.branches.id, branchId));
    const acc = accounts.find((a) => a.id === b?.dailyAccountId);
    if (!acc) deny("Filialning kunlik kassasi belgilanmagan (Sozlamalar → Filiallar)");
    if (!acc!.responsibles.includes(u.id)) deny("Bu kunlik kassaga masʼul emassiz");
    return acc!;
  }
  if (cashType !== "Card") deny("Pul shakli notoʻgʻri");
  return accounts.find((a) => a.cashType === "Card" && a.responsibles.includes(u.id)) ?? deny("Karta hisobiga masʼul emassiz");
}

export async function addDailyPayment(p: { branchId: string; date: string | null; amount: number; cashType: string; comment: string | null }) {
  return act(async (u) => {
    await inScope(u, p.branchId);
    const acc = await dailyAccount(u, p.branchId, p.cashType);
    const date = paymentDay(u, p.date);
    const row = {
      id: newId(),
      branchId: p.branchId,
      date,
      ...period(date),
      amount: money(p.amount),
      cashType: acc.cashType,
      accountId: acc.id,
      nonCashStatus: acc.cashType === "Cash" ? null : "Tasdiqlashga",
      comment: clean(p.comment),
      createdBy: u.id,
    };
    await db.insert(s.dailyPayments).values(row);
    await log("daily_payments", row.id, "insert", null, row, u);
  });
}

export async function updateDailyPayment(id: string, p: { date: string; amount: number; cashType: string; comment: string | null }) {
  return act(async (u) => {
    if (!canEditPayments(u.role)) deny();
    const [before] = await db.select().from(s.dailyPayments).where(eq(s.dailyPayments.id, id));
    if (!before) deny("Toʻlov topilmadi");
    await inScope(u, before.branchId);
    if (p.date > todayIso()) deny("Kelajak sana kiritib boʻlmaydi");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) deny("Sana notoʻgʻri");
    const acc = p.cashType === before.cashType ? { id: before.accountId, cashType: before.cashType } : await dailyAccount(u, before.branchId, p.cashType);
    // Turned into card it waits for confirmation again; turned into cash it needs none.
    const kind = p.cashType === before.cashType ? {} : { nonCashStatus: acc.cashType === "Cash" ? null : "Tasdiqlashga", nonCashConfirmedBy: null };
    const after = { date: p.date, ...period(p.date), amount: money(p.amount), cashType: acc.cashType, accountId: acc.id, ...kind, comment: clean(p.comment), updatedAt: sql`now()` as never, updatedBy: u.id };
    await db.update(s.dailyPayments).set(after).where(eq(s.dailyPayments.id, id));
    await log("daily_payments", id, "update", before, p, u);
  });
}

export async function deleteDailyPayment(id: string) {
  return act(async (u) => {
    if (!canEditPayments(u.role)) deny();
    const [before] = await db.select().from(s.dailyPayments).where(eq(s.dailyPayments.id, id));
    if (!before) deny("Toʻlov topilmadi");
    await inScope(u, before.branchId);
    await db.delete(s.dailyPayments).where(eq(s.dailyPayments.id, id));
    await log("daily_payments", id, "delete", before, null, u);
  });
}

/** The same rule as a contract payment made by card. */
export async function confirmDailyPayment(id: string) {
  return act(async (u) => {
    const [p] = await db.select().from(s.dailyPayments).where(eq(s.dailyPayments.id, id));
    if (!p) deny("Toʻlov topilmadi");
    await inScope(u, p.branchId);
    if (!(u.role === "Admin" || (u.role === "Bosh menejer" && daysSince(p.createdAt) <= 30))) deny("Tasdiqlash muddati oʻtgan yoki ruxsat yoʻq");
    if (p.cashType === "Cash") deny("Naqd toʻlov tasdiqlanmaydi");
    await db.update(s.dailyPayments).set({ nonCashStatus: "Tasdiqlandi", nonCashConfirmedBy: u.fullName }).where(eq(s.dailyPayments.id, id));
    await log("daily_payments", id, "confirm-noncash", null, null, u);
  });
}

export async function confirmChargeDiscount(id: string) {
  return act(async (u) => {
    if (u.role !== "Admin" && u.role !== "Bosh menejer") deny();
    await db.update(s.charges).set({ discountStatus: "Tasdiqlandi", updatedBy: u.id }).where(eq(s.charges.id, id));
    await log("charges", id, "confirm-discount", null, null, u);
  });
}

// ── Transfers, expenses, external cash flow ──────────────────────────────
export async function addTransfer(t: { fromAccountId: string; toAccountId: string; amount: number; comment: string | null }) {
  return act(async (u) => {
    if (!canSeeInternalFlow(u.role) || !isCashDesk(u.role)) deny();
    const accs = await db.select().from(s.accounts).where(inArray(s.accounts.id, [t.fromAccountId, t.toAccountId]));
    const from = accs.find((a) => a.id === t.fromAccountId);
    const to = accs.find((a) => a.id === t.toAccountId);
    if (!from || !to || from.id === to.id) deny("Hisoblar notoʻgʻri");
    if (from!.kind !== to!.kind) deny("Kunlik hisoblar puli faqat kunlik hisoblar orasida oʻtkaziladi");
    if (!seesAll(u) && !from!.responsibles.includes(u.id)) deny("Bu hisobga masʼul emassiz");
    const row = { id: newId(), date: todayIso(), cashType: from!.cashType, fromAccountId: from!.id, toAccountId: to!.id, amount: money(t.amount), comment: clean(t.comment), createdBy: u.id };
    await db.insert(s.transfers).values(row);
    await log("transfers", row.id, "insert", null, row, u);
  });
}

export async function confirmTransfer(id: string) {
  return act(async (u) => {
    const [t] = await db.select().from(s.transfers).where(eq(s.transfers.id, id));
    if (!t) deny("Oʻtkazma topilmadi");
    const [to] = await db.select().from(s.accounts).where(eq(s.accounts.id, t.toAccountId));
    if (u.role !== "Bosh menejer" && !to?.responsibles.includes(u.id)) deny("Faqat qabul qiluvchi hisob masʼuli tasdiqlaydi");
    if (!canSeeInternalFlow(u.role)) deny();
    await db.update(s.transfers).set({ status: "Tasdiqlandi", confirmedBy: u.id }).where(eq(s.transfers.id, id));
    await log("transfers", id, "confirm", null, null, u);
  });
}

type ExpenseInput = { categoryId: string; name: string; quantity: number; unitPrice: number; cashType: "Cash" | "Card"; comment: string | null; date?: string | null };

/** Checks an expense form; cash always leaves the head account, never a branch cash desk. */
async function expenseRow(u: SessionUser, e: ExpenseInput) {
  if (!isCashDesk(u.role) || u.role === "Administrator+Hisobchi") deny();
  const [cat] = await db.select().from(s.expenseCategories).where(eq(s.expenseCategories.id, e.categoryId));
  if (!cat) deny("Kategoriya topilmadi");
  if (u.role !== "Admin" && !cat.allowedRoles.includes(u.role)) deny("Bu kategoriyaga xarajat kirita olmaysiz");
  if (e.cashType !== "Cash" && e.cashType !== "Card") deny("Toʻlov shakli notoʻgʻri");
  const accounts = await db.select().from(s.accounts);
  const account = e.cashType === "Cash" ? accounts.find((a) => a.name === "Bosh hisob") : accounts.find((a) => a.cashType === "Card");
  if (!account) deny("Hisob topilmadi");
  const name = clean(e.name) ?? deny("Nomi kerak");
  const quantity = Number(e.quantity);
  if (!(quantity > 0)) deny("Soni notoʻgʻri");
  const unitPrice = money(e.unitPrice);
  if (!(unitPrice > 0)) deny("Narxi notoʻgʻri");
  const date = paymentDay(u, e.date);
  return { date, ...period(date), categoryId: cat.id, name: name as string, quantity, unitPrice, cashType: e.cashType, accountId: account!.id, comment: clean(e.comment) };
}

/** Admin and Bosh menejer change any expense; others only their own. */
async function ownExpense(u: SessionUser, id: string) {
  if (!isCashDesk(u.role) || u.role === "Administrator+Hisobchi") deny();
  const [x] = await db.select().from(s.expenses).where(eq(s.expenses.id, id));
  if (!x) deny("Xarajat topilmadi");
  if (!seesAll(u) && x.createdBy !== u.id) deny("Faqat oʻzingiz kiritgan xarajatni oʻzgartira olasiz");
  return x;
}

export async function addExpense(e: ExpenseInput) {
  return act(async (u) => {
    const row = { id: newId(), branchId: null, ...(await expenseRow(u, e)), createdBy: u.id };
    await db.insert(s.expenses).values(row);
    await log("expenses", row.id, "insert", null, row, u);
  });
}

export async function updateExpense(id: string, e: ExpenseInput) {
  return act(async (u) => {
    const old = await ownExpense(u, id);
    const row = await expenseRow(u, e);
    await db.update(s.expenses).set({ ...row, updatedBy: u.id }).where(eq(s.expenses.id, id));
    await log("expenses", id, "update", old, row, u);
  });
}

export async function deleteExpense(id: string) {
  return act(async (u) => {
    const old = await ownExpense(u, id);
    await db.delete(s.expenses).where(eq(s.expenses.id, id));
    await log("expenses", id, "delete", old, null, u);
  });
}

type CashFlowInput = { creditorId: string; kind: "in" | "out"; amount: number; cashType: "Cash" | "Card"; comment: string | null; date?: string | null };

/** Borrowed money comes into, and repayments leave, the head account (cash) or the card account. */
async function cashFlowRow(u: SessionUser, c: CashFlowInput) {
  if (!canSeeExternalFlow(u.role)) deny();
  const [cr] = await db.select({ id: s.creditors.id }).from(s.creditors).where(eq(s.creditors.id, c.creditorId));
  if (!cr) deny("Qarz beruvchi topilmadi");
  if (c.kind !== "in" && c.kind !== "out") deny();
  const accounts = await db.select().from(s.accounts);
  const account = c.cashType === "Card" ? accounts.find((a) => a.cashType === "Card") : c.cashType === "Cash" ? accounts.find((a) => a.name === "Bosh hisob") : deny("Toʻlov shakli notoʻgʻri");
  if (!account) deny("Hisob topilmadi");
  const amount = money(c.amount);
  if (!(amount > 0)) deny("Summa notoʻgʻri");
  return { date: paymentDay(u, c.date), creditorId: c.creditorId, amount: c.kind === "in" ? -amount : amount, accountId: account!.id, comment: clean(c.comment) };
}

export async function addCashFlow(c: CashFlowInput) {
  return act(async (u) => {
    const row = { id: newId(), ...(await cashFlowRow(u, c)), createdBy: u.id };
    await db.insert(s.cashFlows).values(row);
    await log("cash_flows", row.id, "insert", null, row, u);
  });
}

export async function updateCashFlow(id: string, c: CashFlowInput) {
  return act(async (u) => {
    if (!canSeeExternalFlow(u.role)) deny();
    const [old] = await db.select().from(s.cashFlows).where(eq(s.cashFlows.id, id));
    if (!old) deny("Yozuv topilmadi");
    const row = await cashFlowRow(u, c);
    await db.update(s.cashFlows).set({ ...row, updatedBy: u.id }).where(eq(s.cashFlows.id, id));
    await log("cash_flows", id, "update", old, row, u);
  });
}

export async function deleteCashFlow(id: string) {
  return act(async (u) => {
    if (!canSeeExternalFlow(u.role)) deny();
    const [old] = await db.select().from(s.cashFlows).where(eq(s.cashFlows.id, id));
    if (!old) deny("Yozuv topilmadi");
    await db.delete(s.cashFlows).where(eq(s.cashFlows.id, id));
    await log("cash_flows", id, "delete", old, null, u);
  });
}

// ── Salaries ─────────────────────────────────────────────────────────────
/**
 * Pays a salary. A bonus (extra pay outside KPI, set by Admin or Bosh menejer) is added to
 * the month's salary first, so "Jami" and the balance include it; the payment may then be 0.
 */
export async function addSalaryPayment(p: { branchId: string; userId: string; year: number; month: number; amount: number; accountId: string; comment: string | null; bonus?: number; bonusReason?: string | null }) {
  return act(async (u) => {
    if (!isCashDesk(u.role) || u.role === "Administrator+Hisobchi") deny();
    await inScope(u, p.branchId);
    const bonus = p.bonus ? money(p.bonus) : 0;
    if (bonus && !seesAll(u)) deny("Bonusni faqat Admin yoki Bosh menejer beradi");
    const amount = Number(p.amount) ? money(p.amount) : 0;
    if (!bonus && !amount) deny("Summa notoʻgʻri");
    const [acc] = await db.select().from(s.accounts).where(eq(s.accounts.id, p.accountId));
    if (!acc) deny("Hisob topilmadi");
    const [staff] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.id, p.userId));
    if (!staff) deny("Xodim topilmadi");
    const year = whole(p.year, 2020, 2100, "Yil");
    const month = whole(p.month, 1, 12, "Oy");
    await db.transaction(async (tx) => {
      if (bonus) {
        const note = `Bonus ${bonus.toLocaleString("ru-RU")}${clean(p.bonusReason) ? `: ${clean(p.bonusReason)}` : ""}`;
        const [a] = await tx
          .select()
          .from(s.salaryAssignments)
          .where(and(eq(s.salaryAssignments.userId, p.userId), eq(s.salaryAssignments.branchId, p.branchId), eq(s.salaryAssignments.year, year), eq(s.salaryAssignments.month, month)));
        if (a) await tx.update(s.salaryAssignments).set({ bonus: a.bonus + bonus, comment: a.comment ? `${a.comment}; ${note}` : note, updatedBy: u.id }).where(eq(s.salaryAssignments.id, a.id));
        else await tx.insert(s.salaryAssignments).values({ id: newId(), branchId: p.branchId, userId: p.userId, year, month, fixed: null, bonus, comment: note, createdBy: u.id });
      }
      if (amount) {
        const row = { id: newId(), branchId: p.branchId, userId: p.userId, year, month, date: todayIso(), amount, cashType: acc!.cashType, accountId: acc!.id, comment: clean(p.comment), createdBy: u.id };
        await tx.insert(s.salaryPayments).values(row);
      }
    });
    await log("salary_payments", p.userId, "insert", null, { ...p, bonus, amount }, u);
  });
}

/** Admin and Bosh menejer fix any salary payment; others only the ones they entered. */
async function ownSalaryPayment(u: SessionUser, id: string) {
  if (!isCashDesk(u.role) || u.role === "Administrator+Hisobchi") deny();
  const [p] = await db.select().from(s.salaryPayments).where(eq(s.salaryPayments.id, id));
  if (!p) deny("Toʻlov topilmadi");
  await inScope(u, p.branchId);
  if (!seesAll(u) && p.createdBy !== u.id) deny("Faqat oʻzingiz kiritgan toʻlovni oʻzgartira olasiz");
  return p;
}

export async function updateSalaryPayment(id: string, p: { amount: number; accountId: string; year: number; month: number; comment: string | null }) {
  return act(async (u) => {
    const old = await ownSalaryPayment(u, id);
    const [acc] = await db.select().from(s.accounts).where(eq(s.accounts.id, p.accountId));
    if (!acc) deny("Hisob topilmadi");
    const row = { amount: money(p.amount), accountId: acc!.id, cashType: acc!.cashType, year: whole(p.year, 2020, 2100, "Yil"), month: whole(p.month, 1, 12, "Oy"), comment: clean(p.comment) };
    await db.update(s.salaryPayments).set({ ...row, updatedBy: u.id }).where(eq(s.salaryPayments.id, id));
    await log("salary_payments", id, "update", old, row, u);
  });
}

export async function deleteSalaryPayment(id: string) {
  return act(async (u) => {
    const old = await ownSalaryPayment(u, id);
    await db.delete(s.salaryPayments).where(eq(s.salaryPayments.id, id));
    await log("salary_payments", id, "delete", old, null, u);
  });
}

/** Corrects a month's bonus (0 removes it). Only Admin and Bosh menejer give bonuses. */
export async function setSalaryBonus(assignmentId: string, bonus: number, comment: string | null) {
  return act(async (u) => {
    if (!seesAll(u)) deny("Bonusni faqat Admin yoki Bosh menejer oʻzgartiradi");
    const [a] = await db.select().from(s.salaryAssignments).where(eq(s.salaryAssignments.id, assignmentId));
    if (!a) deny("Yozuv topilmadi");
    const value = Number(bonus) ? money(bonus) : 0;
    // A row made only to hold a bonus goes away with it.
    const empty = a.fixed === null && !a.teacherKpi && !a.fine && !a.revenueKpi;
    if (!value && empty) await db.delete(s.salaryAssignments).where(eq(s.salaryAssignments.id, a.id));
    else await db.update(s.salaryAssignments).set({ bonus: value, comment: clean(comment), updatedBy: u.id }).where(eq(s.salaryAssignments.id, a.id));
    await log("salary_assignments", a.id, value ? "update" : "delete-bonus", { bonus: a.bonus, comment: a.comment }, { bonus: value, comment }, u);
  });
}

/**
 * Pays a person at this rate from one month up to another, or with no end. Months outside the period
 * keep what they had: after its end the rate that was due there goes on. An amount brought
 * from AppSheet for a month of the period gives way too. Months up to a year back can be chosen, never a future one.
 */
export async function setSalaryRate(p: { userId: string; kind: string; amount: number; fromYear: number; fromMonth: number; toYear?: number | null; toMonth?: number | null }) {
  return act(async (u) => {
    if (!canSetSalaryRates(u.role)) deny();
    const [who] = await db.select({ role: s.users.role, active: s.users.active }).from(s.users).where(eq(s.users.id, p.userId));
    if (!who?.active) deny("Xodim topilmadi");
    if (p.kind !== "KPI" && p.kind !== "Belgilangan") deny();
    const values = { kind: p.kind, amount: money(p.amount), fromYear: whole(p.fromYear, 2020, 2100, "Yil"), fromMonth: whole(p.fromMonth, 1, 12, "Oy") };
    const now = period(todayIso());
    const cur = now.year * 12 + now.month;
    const from = values.fromYear * 12 + values.fromMonth;
    const to = p.toYear && p.toMonth ? whole(p.toYear, 2020, 2100, "Yil") * 12 + whole(p.toMonth, 1, 12, "Oy") : null;
    if (from > cur || from < cur - 11 || (to !== null && (to < from || to > cur))) deny("Oy notoʻgʻri");
    await db.transaction(async (tx) => {
      const audit = (tableName: string, rowId: string, action: string, before: unknown, after: unknown) => tx.insert(s.auditLog).values({ tableName, rowId, action, before, after, userId: u.id });
      const old = await tx.select().from(s.salaryRates).where(eq(s.salaryRates.userId, p.userId)).orderBy(s.salaryRates.fromYear, s.salaryRates.fromMonth, s.salaryRates.createdAt).for("update");
      const at = (r: { fromYear: number; fromMonth: number }) => r.fromYear * 12 + r.fromMonth;
      const row = { id: newId(), role: who.role, userId: p.userId, ...values, createdBy: u.id };
      const gone = old.filter((r) => at(r) >= from && (to === null || at(r) <= to));
      if (gone.length) await tx.delete(s.salaryRates).where(inArray(s.salaryRates.id, gone.map((r) => r.id)));
      await tx.insert(s.salaryRates).values(row);
      for (const x of gone) await audit("salary_rates", x.id, "replace", x, { by: row.id });
      await audit("salary_rates", row.id, "insert", null, row);
      if (to !== null && !old.some((r) => at(r) === to + 1)) {
        // The month after the period goes back to the rate it had; 0 means it had none.
        const due = old.filter((r) => at(r) <= to).at(-1);
        const next = { id: newId(), role: who.role, userId: p.userId, kind: due?.kind ?? "Belgilangan", amount: due?.amount ?? 0, fromYear: Math.floor(to / 12), fromMonth: (to % 12) + 1, createdBy: u.id };
        await tx.insert(s.salaryRates).values(next);
        await audit("salary_rates", next.id, "insert", null, next);
      }
      const imported = await tx
        .select()
        .from(s.salaryAssignments)
        .where(and(eq(s.salaryAssignments.userId, p.userId), sql`${s.salaryAssignments.fixed} is not null`, sql`${s.salaryAssignments.year} * 12 + ${s.salaryAssignments.month} between ${from} and ${to ?? cur}`));
      for (const a of imported) {
        await tx.update(s.salaryAssignments).set({ fixed: null, updatedBy: u.id }).where(eq(s.salaryAssignments.id, a.id));
        await audit("salary_assignments", a.id, "replace", a, { by: row.id });
      }
    });
  });
}

/** Removes a person's rate, with the replaced entries of the same month; their earlier rate, if any, applies again. */
export async function deleteSalaryRate(id: string) {
  return act(async (u) => {
    if (!canSetSalaryRates(u.role)) deny();
    const [r] = await db.select().from(s.salaryRates).where(eq(s.salaryRates.id, id));
    if (!r) deny("Narx topilmadi, sahifani yangilang");
    const gone = await db
      .delete(s.salaryRates)
      .where(and(eq(s.salaryRates.userId, r.userId), eq(s.salaryRates.fromYear, r.fromYear), eq(s.salaryRates.fromMonth, r.fromMonth)))
      .returning();
    for (const x of gone) await log("salary_rates", x.id, "delete", x, null, u);
  });
}

// ── Leads and contracts ──────────────────────────────────────────────────
export async function addLead(l: { branchId: string; firstName: string; lastName: string; gender: string; ageGroup: number; address: string; sourceId: string; status: string; fatherName: string; fatherPhone: string; motherName: string; motherPhone: string }) {
  return act(async (u) => {
    if (!isOffice(u.role)) deny();
    await inScope(u, l.branchId);
    if (l.firstName.trim().length < 3 || l.lastName.trim().length < 3) deny("Ism va familiya kamida 3 harf boʻlishi kerak");
    l = { ...l, fatherPhone: phoneDigits(l.fatherPhone), motherPhone: phoneDigits(l.motherPhone ?? "") };
    if (!/^\d{9}$/.test(l.fatherPhone)) deny("Otasining telefoni 9 ta raqam boʻlishi kerak");
    if (l.motherPhone && !/^\d{9}$/.test(l.motherPhone)) deny("Onasining telefoni 9 ta raqam boʻlishi kerak");
    if (!LEAD_STATUSES.slice(0, 4).includes(l.status as LeadStatus)) deny();
    const studentId = newId();
    const leadId = newId();
    await db.transaction(async (tx) => {
      await tx.insert(s.students).values({ id: studentId, branchId: l.branchId, firstName: l.firstName.trim(), lastName: l.lastName.trim(), gender: l.gender, createdBy: u.id });
      await tx.insert(s.leads).values({ id: leadId, studentId, branchId: l.branchId, sourceId: l.sourceId, status: l.status, address: l.address, ageGroup: l.ageGroup, fatherName: l.fatherName, motherName: l.motherName, fatherPhone: l.fatherPhone, motherPhone: l.motherPhone, createdBy: u.id });
      await tx.insert(s.leadEvents).values({ leadId, kind: "new", toStatus: l.status, createdBy: u.id });
    });
  });
}

/** Fixes a child's and parents' details everywhere they are kept: student, leads and contracts. */
export async function updatePerson(p: {
  studentId: string;
  firstName: string;
  lastName: string;
  gender: string;
  birthDate: string | null;
  address: string;
  fatherName: string;
  fatherPhone: string;
  motherName: string;
  motherPhone: string;
  lead?: { sourceId: string | null; ageGroup: number; demoDate: string | null; branchId?: string };
}) {
  return act(async (u) => {
    if (!isOffice(u.role)) deny();
    const [st] = await db.select().from(s.students).where(eq(s.students.id, p.studentId));
    if (!st) deny("Bola topilmadi");
    await inScope(u, st.branchId);
    const firstName = clean(p.firstName) ?? deny("Ism kerak");
    if ((firstName as string).length < 2) deny("Ism juda qisqa");
    const phone9 = (v: string, need: boolean) => {
      const d = v.replace(/\D/g, "");
      if (!d && !need) return "";
      return /^\d{9}$/.test(d) ? d : deny("Telefon 9 ta raqam boʻlishi kerak");
    };
    const day = (v: string | null) => (v ? (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : deny("Sana notoʻgʻri")) : null);
    const birthDate = day(p.birthDate);
    if (birthDate && birthDate > todayIso()) deny("Tugʻilgan sana kelajakda boʻlishi mumkin emas");
    if (p.gender !== "Erkak" && p.gender !== "Ayol") deny("Jinsi notoʻgʻri");
    const contact = { fatherName: p.fatherName.trim(), motherName: p.motherName.trim(), fatherPhone: phone9(p.fatherPhone, true), motherPhone: phone9(p.motherPhone, false), address: p.address.trim() };
    const student = { firstName: firstName as string, lastName: p.lastName.trim(), gender: p.gender, birthDate };
    const lead = p.lead ? { sourceId: p.lead.sourceId || null, ageGroup: whole(p.lead.ageGroup, 0, 18, "Yosh"), demoDate: day(p.lead.demoDate) } : null;
    // Moving a lead to another branch: the child follows; a group from the old branch is dropped.
    // Compared with the lead's own branch: a contract's correction may already have moved the child elsewhere.
    const branchTo = p.lead?.branchId;
    const move = branchTo && (await db.select({ branchId: s.leads.branchId }).from(s.leads).where(eq(s.leads.studentId, st.id))).some((l) => l.branchId !== branchTo) ? branchTo : null;
    if (move) {
      await inScope(u, move);
      const [b] = await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.id, move));
      if (!b) deny("Filial topilmadi");
    }
    await db.transaction(async (tx) => {
      await tx.update(s.students).set({ ...student, ...(move ? { branchId: move } : {}), updatedBy: u.id }).where(eq(s.students.id, st.id));
      await tx.update(s.leads).set({ ...contact, ...(lead ?? {}), updatedBy: u.id }).where(eq(s.leads.studentId, st.id));
      if (move) {
        const moved = await tx.update(s.leads).set({ branchId: move }).where(eq(s.leads.studentId, st.id)).returning({ id: s.leads.id, groupId: s.leads.groupId });
        for (const l of moved) {
          if (!l.groupId) continue;
          const [g] = await tx.select({ branchId: s.groups.branchId }).from(s.groups).where(eq(s.groups.id, l.groupId));
          if (g?.branchId !== move) await tx.update(s.leads).set({ groupId: null }).where(eq(s.leads.id, l.id));
        }
      }
      await tx.update(s.contracts).set({ ...contact, updatedBy: u.id }).where(eq(s.contracts.studentId, st.id));
    });
    await log("students", st.id, "update", { firstName: st.firstName, lastName: st.lastName, gender: st.gender, birthDate: st.birthDate }, { ...student, ...contact, ...(lead ?? {}), ...(move ? { branchId: move } : {}) }, u);
  });
}

async function ownLead(u: SessionUser, id: string) {
  if (!isOffice(u.role)) deny();
  const [l] = await db.select().from(s.leads).where(eq(s.leads.id, id));
  if (!l) deny("Lid topilmadi");
  await inScope(u, l.branchId);
  return l;
}

export async function setLeadStatus(id: string, status: string, groupId?: string | null) {
  return act(async (u) => {
    const l = await ownLead(u, id);
    if (!LEAD_STATUSES.includes(status as LeadStatus)) deny();
    if (status === LEAD_STATUSES[4] && !l.certificate) {
      const [c] = await db.select({ id: s.contracts.id }).from(s.contracts).where(eq(s.contracts.studentId, l.studentId));
      if (!c) deny("Avval tugʻilganlik guvohnomasini yuklang");
    }
    await db.transaction(async (tx) => {
      await tx.update(s.leads).set({ status, ...(groupId !== undefined ? { groupId } : {}), updatedBy: u.id }).where(eq(s.leads.id, id));
      if (status !== l.status) await tx.insert(s.leadEvents).values({ leadId: id, kind: "status", fromStatus: l.status, toStatus: status, createdBy: u.id });
    });
  });
}

export async function addLeadComment(leadId: string, text: string) {
  return act(async (u) => {
    await ownLead(u, leadId);
    const t = clean(text) ?? deny("Izoh boʻsh");
    await db.insert(s.leadComments).values({ id: newId(), leadId, text: t as string, createdBy: u.id });
  });
}

export async function addDebtComment(contractId: string, text: string) {
  return act(async (u) => {
    if (!isOffice(u.role)) deny();
    const [c] = await db.select({ branchId: s.contracts.branchId }).from(s.contracts).where(eq(s.contracts.id, contractId));
    if (!c) deny("Shartnoma topilmadi");
    await inScope(u, c.branchId);
    const t = clean(text) ?? deny("Izoh boʻsh");
    await db.insert(s.debtComments).values({ id: newId(), contractId, text: t as string, createdBy: u.id });
  });
}

const UPLOADS = path.resolve(process.env.UPLOAD_DIR ?? "./uploads");

/** Keeps an uploaded birth certificate (image or PDF, up to 10 MB) under `folder`. */
async function saveCertificate(form: FormData, folder: string): Promise<FileRef> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) deny("Fayl tanlanmagan");
  const f = file as File;
  if (f.size > 10 * 1024 * 1024) deny("Fayl 10 MB dan oshmasligi kerak");
  const ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf" }[f.type];
  if (!ext) deny("Faqat rasm yoki PDF yuklash mumkin");
  const rel = `${folder}/${newId()}${ext}`;
  await mkdir(path.dirname(path.join(UPLOADS, rel)), { recursive: true });
  await writeFile(path.join(UPLOADS, rel), Buffer.from(await f.arrayBuffer()));
  return { name: f.name, url: `/files/${rel}`, isImage: f.type.startsWith("image/") };
}

export async function uploadLeadCertificate(leadId: string, form: FormData) {
  return act(async (u): Promise<FileRef> => {
    await ownLead(u, leadId);
    const ref = await saveCertificate(form, "Leads_Images");
    await db.update(s.leads).set({ certificate: ref, updatedBy: u.id }).where(eq(s.leads.id, leadId));
    return ref;
  });
}

/** Adds or replaces a contract's birth certificate. */
export async function uploadContractCertificate(contractId: string, form: FormData) {
  return act(async (u): Promise<FileRef> => {
    if (!isOffice(u.role)) deny();
    const [c] = await db.select({ branchId: s.contracts.branchId, certificate: s.contracts.certificate }).from(s.contracts).where(eq(s.contracts.id, contractId));
    if (!c) deny("Shartnoma topilmadi");
    await inScope(u, c.branchId);
    const ref = await saveCertificate(form, "Contracts_Images");
    await db.update(s.contracts).set({ certificate: ref, hasCertificate: true, updatedBy: u.id }).where(eq(s.contracts.id, contractId));
    await log("contracts", contractId, "certificate", { certificate: c.certificate }, { certificate: ref }, u);
    return ref;
  });
}

export async function createContractFromLead(leadId: string, grant = false) {
  return act(async (u): Promise<string> => {
    if (grant && !canSetContractTerms(u.role)) deny("Grant belgilashga ruxsat yoʻq");
    const l = await ownLead(u, leadId);
    if (!l.groupId) deny("Avval guruh tanlang");
    if (!l.certificate) deny("Avval tugʻilganlik guvohnomasini yuklang");
    const [existing] = await db.select({ id: s.contracts.id }).from(s.contracts).where(eq(s.contracts.studentId, l.studentId));
    if (existing) return existing.id;
    const [{ n }] = await db.select({ n: sql<number>`coalesce(max(number), 0)` }).from(s.contracts).where(eq(s.contracts.branchId, l.branchId));
    const today = todayIso();
    const id = newId();
    await db.transaction(async (tx) => {
      await tx.insert(s.contracts).values({ id, branchId: l.branchId, studentId: l.studentId, groupId: l.groupId, number: Number(n) + 1, type: grant ? "Grant" : "Pullik", startDate: l.demoDate ?? today, fatherName: l.fatherName, motherName: l.motherName, fatherPhone: l.fatherPhone, motherPhone: l.motherPhone, address: l.address, hasCertificate: true, certificate: l.certificate, createdBy: u.id });
      const { year, month } = period(today);
      // No price for this month yet: use the branch's latest earlier one, as the monthly worker does.
      const [price] = await tx.select().from(s.coursePrices).where(and(eq(s.coursePrices.branchId, l.branchId), sql`${s.coursePrices.year} * 12 + ${s.coursePrices.month} <= ${year * 12 + month}`)).orderBy(desc(s.coursePrices.year), desc(s.coursePrices.month)).limit(1);
      if (price && !grant) await tx.insert(s.charges).values({ id: newId(), contractId: id, branchId: l.branchId, year, month, basePrice: price.price, createdBy: u.id });
      await tx.update(s.leads).set({ status: LEAD_STATUSES[4], updatedBy: u.id }).where(eq(s.leads.id, leadId));
      await tx.insert(s.leadEvents).values({ leadId, kind: "contract", fromStatus: l.status, toStatus: LEAD_STATUSES[4], contractId: id, createdBy: u.id });
    });
    return id;
  });
}

export async function updateContract(id: string, patch: { branchId?: string; groupId: string | null; startDate?: string; endDate: string | null; stopReason: string | null; comment?: string | null; type?: string; fixedDiscount?: number; fixedDiscountReason?: string | null }) {
  return act(async (u) => {
    if (!isOffice(u.role)) deny();
    const [c] = await db.select().from(s.contracts).where(eq(s.contracts.id, id));
    if (!c) deny("Shartnoma topilmadi");
    await inScope(u, c.branchId);
    const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
    const startDate = patch.startDate ?? c.startDate;
    if (!isDay(startDate) || (patch.endDate && !isDay(patch.endDate))) deny("Sana notoʻgʻri");
    if (patch.endDate && patch.endDate < startDate) deny("Tugash sanasi boshlanishdan oldin boʻlishi mumkin emas");
    if (patch.endDate && !patch.stopReason) deny("Toʻxtatish sababini tanlang");
    // A wrong branch is corrected for the whole contract: its charges and payments follow.
    const branchId = patch.branchId ?? c.branchId;
    if (branchId !== c.branchId) {
      await inScope(u, branchId);
      const [b] = await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.id, branchId));
      if (!b) deny("Filial topilmadi");
    }
    if (patch.groupId) {
      const [g] = await db.select({ branchId: s.groups.branchId }).from(s.groups).where(eq(s.groups.id, patch.groupId));
      if (!g || g.branchId !== branchId) deny("Guruh shu filialda emas");
    }
    const type = patch.type ?? c.type;
    if (type !== "Pullik" && type !== "Grant") deny("Shartnoma turi notoʻgʻri");
    if (type !== c.type && !canSetContractTerms(u.role)) deny("Shartnoma turini oʻzgartirishga ruxsat yoʻq");
    // Standing monthly discount: manager-only, applied (already approved) to this month and the following ones.
    const fixedDiscount = patch.fixedDiscount === undefined ? c.fixedDiscount : whole(Math.round(Number(patch.fixedDiscount) || 0), 0, 100_000_000, "Chegirma");
    const fixedReason = fixedDiscount > 0 ? (patch.fixedDiscountReason === undefined ? c.fixedDiscountReason : clean(patch.fixedDiscountReason)) : null;
    const fixedChanged = fixedDiscount !== c.fixedDiscount || fixedReason !== c.fixedDiscountReason;
    if (fixedChanged && !canSetContractTerms(u.role)) deny("Doimiy chegirma belgilashga ruxsat yoʻq");
    if (fixedDiscount > 0 && !fixedReason) deny("Chegirma sababini yozing");
    const comment = patch.comment === undefined ? c.comment : clean(patch.comment);
    await db.transaction(async (tx) => {
      if (fixedChanged) {
        const now = period(todayIso());
        const from = now.year * 12 + now.month;
        await tx
          .update(s.charges)
          .set({
            discount: sql`least(${fixedDiscount}::bigint, ${s.charges.basePrice})`,
            discountReason: fixedReason,
            discountStatus: fixedDiscount > 0 ? "Tasdiqlandi" : null,
            updatedBy: u.id,
          })
          .where(and(eq(s.charges.contractId, id), sql`${s.charges.year} * 12 + ${s.charges.month} >= ${from}`));
      }
      await tx.update(s.contracts).set({ type, fixedDiscount, fixedDiscountReason: fixedReason, branchId, groupId: patch.groupId, startDate, endDate: patch.endDate, stopReason: patch.endDate ? patch.stopReason : null, comment, updatedBy: u.id }).where(eq(s.contracts.id, id));
      if (branchId !== c.branchId) {
        await tx.update(s.charges).set({ branchId }).where(eq(s.charges.contractId, id));
        await tx.update(s.payments).set({ branchId }).where(eq(s.payments.contractId, id));
        await tx.update(s.students).set({ branchId, updatedBy: u.id }).where(eq(s.students.id, c.studentId));
      }
    });
    await log("contracts", id, "update", { type: c.type, fixedDiscount: c.fixedDiscount, branchId: c.branchId, groupId: c.groupId, startDate: c.startDate, endDate: c.endDate, stopReason: c.stopReason, comment: c.comment }, { ...patch, type, fixedDiscount, branchId, startDate, comment }, u);
  });
}

/** Monthly charges of one contract with what was paid for each month (for the discount dialog). */
export async function contractCharges(contractId: string) {
  return act(async (u) => {
    if (!isOffice(u.role)) deny();
    const [c] = await db.select().from(s.contracts).where(eq(s.contracts.id, contractId));
    if (!c) deny("Shartnoma topilmadi");
    await inScope(u, c.branchId);
    const [charges, pays] = await Promise.all([
      db.select().from(s.charges).where(eq(s.charges.contractId, contractId)),
      db.select({ year: s.payments.year, month: s.payments.month, amount: s.payments.amount }).from(s.payments).where(eq(s.payments.contractId, contractId)),
    ]);
    return charges
      .sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month))
      .map((ch) => ({
        id: ch.id,
        year: ch.year,
        month: ch.month,
        basePrice: ch.basePrice,
        discount: ch.discount,
        discountReason: ch.discountReason,
        discountStatus: ch.discountStatus,
        paid: pays.filter((p) => p.year === ch.year && p.month === ch.month).reduce((x, p) => x + p.amount, 0),
      }));
  });
}

/**
 * A month's charge of a contract (AppSheet's "Oylik summa biriktirish"): add a month
 * or change its price and discount. Discounts by Admin and Bosh menejer count at once;
 * others wait for approval.
 */
export async function saveCharge(p: { id: string | null; contractId: string; year: number; month: number; basePrice: number; discount: number; reason: string | null }) {
  return act(async (u) => {
    if (!isOffice(u.role)) deny();
    const [c] = await db.select().from(s.contracts).where(eq(s.contracts.id, p.contractId));
    if (!c) deny("Shartnoma topilmadi");
    await inScope(u, c.branchId);
    const now = period(todayIso());
    const year = whole(p.year, now.year - 2, now.year + 1, "Yil");
    const month = whole(p.month, 1, 12, "Oy");
    const basePrice = whole(Math.round(Number(p.basePrice)), 0, 100_000_000, "Narx");
    const discount = whole(Math.round(Number(p.discount) || 0), 0, basePrice, "Chegirma");
    const why = clean(p.reason);
    if (discount > 0 && !why) deny("Chegirma sababini yozing");
    const same = await db.select().from(s.charges).where(and(eq(s.charges.contractId, c.id), eq(s.charges.year, year), eq(s.charges.month, month)));
    const before = p.id ? same.find((x) => x.id === p.id) ?? (await db.select().from(s.charges).where(eq(s.charges.id, p.id)))[0] : null;
    if (p.id && (!before || before.contractId !== c.id)) deny("Oylik hisoblanma topilmadi");
    if (same.some((x) => x.id !== p.id)) deny("Bu oy uchun hisoblanma allaqachon bor, uni tahrirlang");
    const status = discount === 0 ? null : before && before.discount === discount ? before.discountStatus : seesAll(u) ? "Tasdiqlandi" : "Tasdiqlashga";
    const values = { year, month, basePrice, discount, discountReason: discount ? why : null, discountStatus: status, updatedBy: u.id };
    const id = p.id ?? newId();
    if (p.id) await db.update(s.charges).set(values).where(eq(s.charges.id, id));
    else await db.insert(s.charges).values({ id, contractId: c.id, branchId: c.branchId, ...values, createdBy: u.id });
    await log("charges", id, p.id ? "update" : "insert", before ? { year: before.year, month: before.month, basePrice: before.basePrice, discount: before.discount, discountStatus: before.discountStatus } : null, values, u);
  });
}

// ── Attendance and grades ────────────────────────────────────────────────
async function ownGroup(u: SessionUser, groupId: string) {
  if (!(await allowedGroupIds(u)).includes(groupId)) deny();
}

export async function markAttendance(groupId: string, contractId: string, date: string, status: "1" | "X" | null) {
  return act(async (u) => {
    await ownGroup(u, groupId);
    if (date > todayIso()) deny("Kelajak sana");
    const where = and(eq(s.attendance.groupId, groupId), eq(s.attendance.contractId, contractId), eq(s.attendance.date, date));
    if (status === null) return void (await db.delete(s.attendance).where(where));
    await db
      .insert(s.attendance)
      .values({ id: newId(), groupId, contractId, date, status, teacherId: u.id, createdBy: u.id })
      .onConflictDoUpdate({ target: [s.attendance.groupId, s.attendance.contractId, s.attendance.date], set: { status } });
  });
}

/** Izoh on a child's attendance mark; the day must be marked first. */
export async function setAttendanceComment(groupId: string, contractId: string, date: string, comment: string | null) {
  return act(async (u) => {
    await ownGroup(u, groupId);
    const text = clean(comment);
    if (text && text.length > 500) deny("Izoh juda uzun");
    const rows = await db
      .update(s.attendance)
      .set({ comment: text })
      .where(and(eq(s.attendance.groupId, groupId), eq(s.attendance.contractId, contractId), eq(s.attendance.date, date)))
      .returning({ id: s.attendance.id });
    if (!rows.length) deny("Avval keldi yoki kelmadi deb belgilang");
  });
}

export async function markStaffAttendance(groupId: string, userId: string, date: string, status: "1" | "X" | null) {
  return act(async (u) => {
    if (!canMarkStaff(u.role)) deny();
    await ownGroup(u, groupId);
    if (date > todayIso()) deny("Kelajak sana");
    const [g] = await db.select().from(s.groups).where(eq(s.groups.id, groupId));
    if (g?.teacherId !== userId && g?.supporterId !== userId) deny("Xodim bu guruhda emas");
    const where = and(eq(s.staffAttendance.userId, userId), eq(s.staffAttendance.date, date));
    if (status === null) return void (await db.delete(s.staffAttendance).where(where));
    await db
      .insert(s.staffAttendance)
      .values({ id: newId(), groupId, userId, date, status, createdBy: u.id })
      .onConflictDoUpdate({ target: [s.staffAttendance.userId, s.staffAttendance.date], set: { status, groupId } });
    await log("staff_attendance", `${userId}:${date}`, "mark", null, { status }, u);
  });
}

export async function markGrade(groupId: string, contractId: string, date: string, field: "poem" | "habit", mark: string | null) {
  return act(async (u) => {
    await ownGroup(u, groupId);
    if (date > todayIso()) deny("Kelajak sana");
    await db
      .insert(s.grades)
      .values({ id: newId(), groupId, contractId, date, [field]: mark, createdBy: u.id })
      .onConflictDoUpdate({ target: [s.grades.groupId, s.grades.contractId, s.grades.date], set: { [field]: mark } });
  });
}

// ── Settings ─────────────────────────────────────────────────────────────
export async function saveUser(p: { id: string | null; fullName: string; role: string; branchIds: string[]; phone: string; email: string; password: string }) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    if (p.role === "Admin" && u.role !== "Admin") deny("Admin rolini faqat Admin beradi");
    if (!ROLES.includes(p.role as Role)) {
      // A role no longer offered is kept only on the person who already has it.
      const [was] = p.id ? await db.select({ role: s.users.role }).from(s.users).where(eq(s.users.id, p.id)) : [];
      if (was?.role !== p.role) deny("Lavozim notoʻgʻri");
    }
    const fullName = clean(p.fullName) ?? deny("Ism kerak");
    const phone = p.phone.replace(/\D/g, "").slice(-9);
    if (phone && phone.length !== 9) deny("Telefon 9 ta raqam boʻlishi kerak");
    if (p.password && p.password.length < 8) deny("Parol kamida 8 belgi boʻlishi kerak");
    const email = clean(p.email)?.toLowerCase() ?? null;
    const taken = await db.select({ id: s.users.id, phone: s.users.phone, email: s.users.email }).from(s.users).where(and(eq(s.users.active, true), or(email ? eq(s.users.email, email) : undefined, phone ? eq(s.users.phone, phone) : undefined)));
    if (taken.some((x) => x.id !== p.id)) deny("Bu telefon yoki email boshqa xodimda bor");
    const values = { fullName: fullName as string, role: p.role, branchIds: p.branchIds, phone, email, ...(p.password ? { passwordHash: await hashPassword(p.password) } : {}) };
    const id = p.id ?? newId();
    if (p.id) await db.update(s.users).set(values).where(eq(s.users.id, p.id));
    else await db.insert(s.users).values({ id, ...values });
    await log("users", id, p.id ? "update" : "insert", null, { fullName: values.fullName, role: values.role, branchIds: values.branchIds, passwordChanged: Boolean(p.password) }, u);
  });
}

/** Removes a staff member from the list and from the system; their old records stay. */
export async function removeUser(id: string) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    if (id === u.id) deny("Oʻzingizni oʻchira olmaysiz");
    const [target] = await db.select().from(s.users).where(eq(s.users.id, id));
    if (!target?.active) deny("Xodim topilmadi");
    if (target.role === "Admin" && u.role !== "Admin") deny("Admin'ni faqat Admin oʻchiradi");
    // The email is unique; free it so it can be given to someone else.
    await db.update(s.users).set({ active: false, telegramChatId: null, email: null, passwordHash: null }).where(eq(s.users.id, id));
    await db.delete(s.sessions).where(eq(s.sessions.userId, id));
    await log("users", id, "remove", { fullName: target.fullName, role: target.role }, { active: false }, u);
  });
}

export async function setCoursePrice(branchId: string, year: number, month: number, price: number) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const value = money(price);
    whole(month, 1, 12, "Oy");
    whole(year, 2020, 2100, "Yil");
    await db
      .insert(s.coursePrices)
      .values({ id: newId(), branchId, year, month, price: value })
      .onConflictDoUpdate({ target: [s.coursePrices.branchId, s.coursePrices.year, s.coursePrices.month], set: { price: value } });
    await log("course_prices", `${branchId}:${year}-${month}`, "set", null, { price: value }, u);
  });
}

// ── Reference data (Sozlamalar), Admin and Bosh menejer only ─────────────
const status = (v: string) => (STATUSES.includes(v as never) ? v : deny("Status notoʻgʻri"));
async function settingsWrite<T>(table: string, id: string | null, fn: (id: string) => Promise<T>, u: SessionUser, after: unknown) {
  const rowId = id ?? newId();
  const out = await fn(rowId);
  await log(table, rowId, id ? "update" : "insert", null, after, u);
  return out;
}
const isUnique = (e: unknown) => (e as { code?: string })?.code === "23505";

export async function saveBranch(p: { id: string | null; name: string; accountId: string | null; dailyAccountId?: string | null; status: string }) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const name = clean(p.name) ?? deny("Nomi kerak");
    const values = { name, accountId: p.accountId || null, ...(p.dailyAccountId !== undefined ? { dailyAccountId: p.dailyAccountId || null } : {}), status: status(p.status) };
    if (values.accountId && !(await db.select({ id: s.accounts.id }).from(s.accounts).where(eq(s.accounts.id, values.accountId))).length) deny("Hisob topilmadi");
    if (values.dailyAccountId && !(await db.select({ id: s.accounts.id }).from(s.accounts).where(and(eq(s.accounts.id, values.dailyAccountId), eq(s.accounts.kind, "daily")))).length) deny("Kunlik kassa topilmadi");
    if (values.dailyAccountId && values.dailyAccountId === values.accountId) deny("Kunlik kassa filial kassasidan alohida boʻlishi kerak");
    await settingsWrite("branches", p.id, async (id) => {
      try {
        if (p.id) await db.update(s.branches).set(values).where(eq(s.branches.id, id));
        else await db.insert(s.branches).values({ id, ...values });
      } catch (e) {
        if (isUnique(e)) deny("Bu nomli filial bor");
        throw e;
      }
    }, u, values);
  });
}

export async function saveRoom(p: { id: string | null; branchId: string; name: string; capacity: number; status: string }) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const values = { branchId: p.branchId, name: clean(p.name) ?? deny("Nomi kerak"), capacity: whole(p.capacity, 0, 500, "Sigʻim"), status: status(p.status) };
    if (!(await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.id, values.branchId))).length) deny("Filial topilmadi");
    await settingsWrite("rooms", p.id, async (id) => {
      if (p.id) await db.update(s.rooms).set(values).where(eq(s.rooms.id, id));
      else await db.insert(s.rooms).values({ id, ...values });
    }, u, values);
  });
}

export async function saveGroup(p: { id: string | null; branchId: string; name: string; number: number; teacherId: string | null; supporterId: string | null; roomId: string | null; status: string }) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const values = {
      branchId: p.branchId,
      name: clean(p.name) ?? deny("Nomi kerak"),
      number: whole(p.number || 0, 0, 10_000, "Raqam"),
      teacherId: p.teacherId || null,
      supporterId: p.supporterId || null,
      roomId: p.roomId || null,
      status: status(p.status),
    };
    if (!(await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.id, values.branchId))).length) deny("Filial topilmadi");
    if (values.roomId) {
      const [r] = await db.select().from(s.rooms).where(eq(s.rooms.id, values.roomId));
      if (!r || r.branchId !== values.branchId) deny("Xona shu filialda emas");
    }
    const people = [values.teacherId, values.supporterId].filter((x): x is string => Boolean(x));
    if (people.length && (await db.select({ id: s.users.id }).from(s.users).where(inArray(s.users.id, people))).length !== new Set(people).size) deny("Xodim topilmadi");
    await settingsWrite("groups", p.id, async (id) => {
      if (p.id) await db.update(s.groups).set(values).where(eq(s.groups.id, id));
      else await db.insert(s.groups).values({ id, ...values });
    }, u, values);
  });
}

export async function saveLeadSource(p: { id: string | null; name: string }) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const values = { name: clean(p.name) ?? deny("Nomi kerak") };
    await settingsWrite("lead_sources", p.id, async (id) => {
      if (p.id) await db.update(s.leadSources).set(values).where(eq(s.leadSources.id, id));
      else await db.insert(s.leadSources).values({ id, ...values });
    }, u, values);
  });
}

export async function saveDiscountType(p: { id: string | null; name: string; maxAmount: number }) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const values = { name: clean(p.name) ?? deny("Nomi kerak"), maxAmount: money(p.maxAmount) };
    await settingsWrite("discount_types", p.id, async (id) => {
      try {
        if (p.id) await db.update(s.discountTypes).set(values).where(eq(s.discountTypes.id, id));
        else await db.insert(s.discountTypes).values({ id, ...values });
      } catch (e) {
        if (isUnique(e)) deny("Bu nomli chegirma bor");
        throw e;
      }
    }, u, values);
  });
}

export async function saveExpenseCategory(p: { id: string | null; name: string; allowedRoles: string[] }) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    let allowedRoles = [...new Set(p.allowedRoles)];
    // Roles no longer offered drop out of the list when it is saved.
    allowedRoles = allowedRoles.filter((r) => ROLES.includes(r as Role));
    const values = { name: clean(p.name) ?? deny("Nomi kerak"), allowedRoles };
    await settingsWrite("expense_categories", p.id, async (id) => {
      if (p.id) await db.update(s.expenseCategories).set(values).where(eq(s.expenseCategories.id, id));
      else await db.insert(s.expenseCategories).values({ id, ...values });
    }, u, values);
  });
}

export async function setLessonDays(branchId: string, year: number, month: number, days: number) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const value = whole(days, 0, 31, "Kunlar soni");
    whole(month, 1, 12, "Oy");
    whole(year, 2020, 2100, "Yil");
    await db
      .insert(s.lessonDays)
      .values({ id: newId(), branchId, year, month, days: value })
      .onConflictDoUpdate({ target: [s.lessonDays.branchId, s.lessonDays.year, s.lessonDays.month], set: { days: value } });
    await log("lesson_days", `${branchId}:${year}-${month}`, "set", null, { days: value }, u);
  });
}

export async function runMonthlyCharges() {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const { year, month } = period(todayIso());
    return createMonthlyCharges(year, month);
  });
}

export async function setTelegramReport(value: TelegramReport) {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    await db.insert(s.settings).values({ key: "telegramReport", value }).onConflictDoUpdate({ target: s.settings.key, set: { value } });
  });
}

/** Asks the worker to send this week's report to the caller's own Telegram. */
export async function requestTelegramTest() {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    const [me] = await db.select({ chat: s.users.telegramChatId }).from(s.users).where(eq(s.users.id, u.id));
    if (!me?.chat) deny("Avval botga /start yuborib, telefon raqamingizni ulang");
    await db.insert(s.settings).values({ key: "telegramTest", value: { userId: u.id } }).onConflictDoUpdate({ target: s.settings.key, set: { value: { userId: u.id } } });
  });
}

export async function recentLogs() {
  return act(async (u) => {
    if (!seesAll(u)) deny();
    return db.select().from(s.auditLog).orderBy(desc(s.auditLog.at)).limit(100);
  });
}
