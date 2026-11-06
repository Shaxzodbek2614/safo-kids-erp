import "server-only";
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { canSeeExternalFlow, canSeeInternalFlow } from "@/lib/data/permissions";
import type { DB, LeadStatus } from "@/lib/data/types";
import type { SessionUser } from "./session";

export type Part =
  | "crm"
  | "leads"
  | "charges"
  | "payments"
  | "paymentTotals"
  | "pendingApprovals"
  | "accountMoves"
  | "transfers"
  | "pendingTransfers"
  | "expenses"
  | "cashFlows"
  | "salaries"
  | "staffAttendance"
  | "attendance"
  | "latestAttendance"
  | "grades"
  | "balances"
  | "settings";

export const seesAll = (u: SessionUser) => u.role === "Admin" || u.role === "Bosh menejer";
const isStaff = (u: SessionUser) => ["Ustoz", "Yordamchi", "Ustoz+Yordamchi"].includes(u.role);
const isOffice = (u: SessionUser) => !isStaff(u) && u.role !== "Metodist";

export async function allowedBranches(u: SessionUser) {
  if (!seesAll(u)) return u.branchIds;
  return (await db.select({ id: s.branches.id }).from(s.branches)).map((b) => b.id);
}

export async function allowedGroupIds(u: SessionUser) {
  const scope = await allowedBranches(u);
  const rows = await db.select({ id: s.groups.id, teacherId: s.groups.teacherId, supporterId: s.groups.supporterId }).from(s.groups).where(inArray(s.groups.branchId, scope));
  return rows.filter((g) => !isStaff(u) || g.teacherId === u.id || g.supporterId === u.id).map((g) => g.id);
}

/** AppSheet's Accounts2[Now]: a movement counts only under its own cash type. */
export async function accountBalances() {
  const rows = await db.execute<{ id: string; balance: string }>(sql`
    select a.id, a.initial_balance
      + coalesce((select sum(amount) from payments p where p.account_id = a.id and p.cash_type = a.cash_type), 0)
      + coalesce((select sum(amount) from transfers t where t.to_account_id = a.id and t.status = 'Tasdiqlandi' and t.cash_type = a.cash_type), 0)
      - coalesce((select sum(amount) from transfers t where t.from_account_id = a.id and t.status = 'Tasdiqlandi' and t.cash_type = a.cash_type), 0)
      - coalesce((select sum(quantity * unit_price) from expenses e where e.account_id = a.id and e.cash_type = a.cash_type), 0)
      - coalesce((select sum(amount) from salary_payments p where p.account_id = a.id and p.cash_type = a.cash_type), 0)
      - coalesce((select sum(amount) from cash_flows f where f.account_id = a.id), 0) as balance
    from accounts a`);
  return Object.fromEntries(rows.map((r) => [r.id, Number(r.balance)]));
}

/** Everything a page may see, already limited by role and branch on the server. */
export async function loadData(user: SessionUser, parts: Part[], opts: { contractId?: string; since?: string } = {}): Promise<DB> {
  const has = (p: Part) => parts.includes(p);
  const scope = await allowedBranches(user);
  const groupIds = await allowedGroupIds(user);
  const myAccounts = (rows: { id: string; responsibles: string[] }[]) => rows.filter((a) => seesAll(user) || a.responsibles.includes(user.id)).map((a) => a.id);

  const [branches, usersAll, rooms, groups, accounts, discountTypes, leadSources, rates] = await Promise.all([
    db.select().from(s.branches),
    db.select({ id: s.users.id, fullName: s.users.fullName, role: s.users.role, branchIds: s.users.branchIds, phone: s.users.phone, email: s.users.email, kpi: s.users.kpi }).from(s.users).where(eq(s.users.active, true)),
    db.select().from(s.rooms).where(inArray(s.rooms.branchId, scope)),
    db.select({ id: s.groups.id, branchId: s.groups.branchId, name: s.groups.name, number: s.groups.number, teacherId: s.groups.teacherId, supporterId: s.groups.supporterId, roomId: s.groups.roomId, status: s.groups.status }).from(s.groups).where(groupIds.length ? inArray(s.groups.id, groupIds) : sql`false`),
    db.select().from(s.accounts),
    db.select().from(s.discountTypes),
    db.select().from(s.leadSources),
    db.select().from(s.salaryRates).orderBy(s.salaryRates.createdAt),
  ]);

  const data: DB = {
    branches,
    users: usersAll.map((u) => ({ ...u, role: u.role as DB["users"][number]["role"], phone: seesAll(user) || u.id === user.id ? u.phone : "", email: seesAll(user) ? u.email : null, kpi: seesAll(user) ? u.kpi : 0 })),
    rooms,
    groups,
    accounts: accounts.map((a) => ({ ...a, responsibles: a.responsibles })),
    accountBalances: {},
    discountTypes,
    leadSources,
    salaryRates: [],
    students: [],
    leads: [],
    leadComments: [],
    contracts: [],
    charges: [],
    payments: [],
    transfers: [],
    expenseCategories: [],
    expenses: [],
    creditors: [],
    cashFlows: [],
    salaryAssignments: [],
    salaryPayments: [],
    attendance: [],
    staffAttendance: [],
    grades: [],
    coursePrices: [],
    lessonDays: [],
    telegramReport: { weekday: 5, time: "18:00", recipients: [] },
    pendingApprovals: 0,
  };

  // Contracts and student names: teachers only get their own groups, without parent phones.
  if (has("crm")) {
    const rows = await db
      .select({ c: s.contracts })
      .from(s.contracts)
      .where(and(isStaff(user) ? (groupIds.length ? inArray(s.contracts.groupId, groupIds) : sql`false`) : inArray(s.contracts.branchId, scope), opts.contractId ? eq(s.contracts.id, opts.contractId) : undefined));
    data.contracts = rows.map(({ c }) => (isOffice(user) ? c : { ...c, fatherPhone: "", motherPhone: "", fatherName: "", motherName: "", address: "", certificate: null, comment: null }));
    const ids = data.contracts.map((c) => c.studentId);
    const cols = { id: s.students.id, branchId: s.students.branchId, firstName: s.students.firstName, lastName: s.students.lastName, parentName: s.students.parentName, gender: s.students.gender, birthDate: s.students.birthDate };
    data.students = await db.select(cols).from(s.students).where(has("leads") ? inArray(s.students.branchId, scope) : ids.length ? inArray(s.students.id, ids) : sql`false`);
  }

  if (has("leads")) {
    const leads = await db.select().from(s.leads).where(inArray(s.leads.branchId, scope));
    data.leads = leads.map((l) => ({ ...l, status: l.status as LeadStatus, certificate: l.certificate ?? null }));
    const lead = new Set(leads.map((l) => l.id));
    data.leadComments = (await db.select().from(s.leadComments)).filter((c) => lead.has(c.leadId));
  }

  if (has("charges")) {
    data.charges = await db
      .select()
      .from(s.charges)
      .where(and(inArray(s.charges.branchId, scope), opts.contractId ? eq(s.charges.contractId, opts.contractId) : undefined));
  }

  if (has("payments")) {
    data.payments = await db
      .select()
      .from(s.payments)
      .where(and(inArray(s.payments.branchId, scope), opts.contractId ? eq(s.payments.contractId, opts.contractId) : undefined));
  } else if (has("paymentTotals")) {
    // Just what debts and profit need; the full rows are several times larger.
    const rows = await db
      .select({ id: s.payments.id, branchId: s.payments.branchId, contractId: s.payments.contractId, year: s.payments.year, month: s.payments.month, amount: s.payments.amount })
      .from(s.payments)
      .where(inArray(s.payments.branchId, scope));
    data.payments = rows as DB["payments"];
  }

  if (has("pendingApprovals")) {
    const pay = await db
      .select()
      .from(s.payments)
      .where(and(inArray(s.payments.branchId, scope), or(eq(s.payments.discountStatus, "Tasdiqlashga"), eq(s.payments.nonCashStatus, "Tasdiqlashga"))));
    const ch = await db
      .select()
      .from(s.charges)
      .where(and(inArray(s.charges.branchId, scope), eq(s.charges.discountStatus, "Tasdiqlashga"), sql`${s.charges.discount} > 0`));
    data.pendingApprovals = pay.length + ch.length;
    if (!has("payments") && !has("paymentTotals")) data.payments = pay;
    if (!has("charges")) data.charges = ch;
  }

  if (has("accountMoves")) {
    // The latest movements of each account the user can see, no more.
    const mine = myAccounts(accounts);
    const take = 60;
    const lists = await Promise.all(
      mine.map(async (id) => ({
        payments: await db.select().from(s.payments).where(eq(s.payments.accountId, id)).orderBy(desc(s.payments.date)).limit(take),
        expenses: await db.select().from(s.expenses).where(eq(s.expenses.accountId, id)).orderBy(desc(s.expenses.date)).limit(take),
        salaries: await db.select().from(s.salaryPayments).where(eq(s.salaryPayments.accountId, id)).orderBy(desc(s.salaryPayments.date)).limit(take),
        transfers: canSeeInternalFlow(user.role) ? await db.select().from(s.transfers).where(or(eq(s.transfers.fromAccountId, id), eq(s.transfers.toAccountId, id))).orderBy(desc(s.transfers.date)).limit(take) : [],
        flows: canSeeExternalFlow(user.role) ? await db.select().from(s.cashFlows).where(eq(s.cashFlows.accountId, id)).orderBy(desc(s.cashFlows.date)).limit(take) : [],
      })),
    );
    data.payments = lists.flatMap((l) => l.payments);
    data.expenses = lists.flatMap((l) => l.expenses);
    data.salaryPayments = lists.flatMap((l) => l.salaries);
    data.transfers = [...new Map(lists.flatMap((l) => l.transfers).map((t) => [t.id, t])).values()];
    data.cashFlows = lists.flatMap((l) => l.flows);
    if (canSeeExternalFlow(user.role)) data.creditors = await db.select().from(s.creditors);
    const contractIds = [...new Set(data.payments.flatMap((p) => (p.contractId ? [p.contractId] : [])))];
    if (contractIds.length) {
      const cs = await db.select().from(s.contracts).where(inArray(s.contracts.id, contractIds));
      data.contracts = cs;
      data.students = await db
        .select({ id: s.students.id, branchId: s.students.branchId, firstName: s.students.firstName, lastName: s.students.lastName, parentName: s.students.parentName, gender: s.students.gender, birthDate: s.students.birthDate })
        .from(s.students)
        .where(inArray(s.students.id, cs.map((c) => c.studentId)));
    }
  }

  if (has("transfers") && canSeeInternalFlow(user.role)) {
    const mine = myAccounts(accounts);
    data.transfers = await db
      .select()
      .from(s.transfers)
      .where(seesAll(user) ? undefined : mine.length ? or(inArray(s.transfers.fromAccountId, mine), inArray(s.transfers.toAccountId, mine)) : sql`false`)
      .orderBy(desc(s.transfers.date));
  } else if (has("pendingTransfers") && canSeeInternalFlow(user.role) && seesAll(user)) {
    data.transfers = await db.select().from(s.transfers).where(eq(s.transfers.status, "Tasdiqlashga"));
  }

  if (has("expenses")) {
    data.expenses = await db.select().from(s.expenses).orderBy(desc(s.expenses.date));
    data.expenseCategories = await db.select().from(s.expenseCategories);
  }

  if (has("cashFlows") && canSeeExternalFlow(user.role)) {
    data.creditors = await db.select().from(s.creditors);
    data.cashFlows = await db.select().from(s.cashFlows).orderBy(desc(s.cashFlows.date));
  }

  if (has("salaries")) {
    const onlyOwn = !isOffice(user);
    data.salaryRates = rates;
    data.salaryAssignments = await db
      .select()
      .from(s.salaryAssignments)
      .where(and(inArray(s.salaryAssignments.branchId, scope), onlyOwn ? eq(s.salaryAssignments.userId, user.id) : undefined));
    data.salaryPayments = await db
      .select()
      .from(s.salaryPayments)
      .where(and(inArray(s.salaryPayments.branchId, scope), onlyOwn ? eq(s.salaryPayments.userId, user.id) : undefined));
  }

  if (has("staffAttendance")) {
    data.salaryRates = rates;
    data.staffAttendance = await db
      .select()
      .from(s.staffAttendance)
      .where(opts.since ? gte(s.staffAttendance.date, opts.since) : undefined);
  }

  const groupsCond = (c: typeof s.attendance.groupId) => (groupIds.length ? inArray(c, groupIds) : sql`false`);
  if (has("attendance")) {
    data.attendance = await db
      .select({ id: s.attendance.id, groupId: s.attendance.groupId, contractId: s.attendance.contractId, date: s.attendance.date, status: s.attendance.status })
      .from(s.attendance)
      .where(and(groupsCond(s.attendance.groupId), opts.contractId ? eq(s.attendance.contractId, opts.contractId) : undefined, opts.since ? gte(s.attendance.date, opts.since) : undefined));
  } else if (has("latestAttendance")) {
    const [row] = await db.select({ d: sql<string>`max(date)` }).from(s.attendance).where(groupsCond(s.attendance.groupId));
    if (row?.d)
      data.attendance = await db
        .select({ id: s.attendance.id, groupId: s.attendance.groupId, contractId: s.attendance.contractId, date: s.attendance.date, status: s.attendance.status })
        .from(s.attendance)
        .where(and(groupsCond(s.attendance.groupId), eq(s.attendance.date, row.d)));
  }

  if (has("grades")) {
    data.grades = await db
      .select({ id: s.grades.id, groupId: s.grades.groupId, contractId: s.grades.contractId, date: s.grades.date, poem: s.grades.poem, habit: s.grades.habit })
      .from(s.grades)
      .where(and(groupsCond(s.grades.groupId as never), opts.contractId ? eq(s.grades.contractId, opts.contractId) : undefined));
  }

  if (has("balances")) {
    const all = await accountBalances();
    data.accountBalances = Object.fromEntries(myAccounts(accounts).map((id) => [id, all[id] ?? 0]));
  }

  if (has("settings")) {
    data.salaryRates = rates;
    data.expenseCategories = await db.select().from(s.expenseCategories);
    data.coursePrices = await db.select().from(s.coursePrices);
    data.lessonDays = await db.select().from(s.lessonDays);
    const [t] = await db.select().from(s.settings).where(eq(s.settings.key, "telegramReport"));
    if (t) data.telegramReport = t.value as DB["telegramReport"];
  }

  return data;
}
