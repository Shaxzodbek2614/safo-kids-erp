import "server-only";
import { and, desc, eq, gte, inArray, lt, ne, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { canSeeExternalFlow, canSeeHeadTreasury, canSeeInternalFlow, HEAD_ACCOUNTS } from "@/lib/data/permissions";
import { financeIndex } from "@/lib/data/calc";
import { OFFICE_ROLES, type Contract, type DB, type LeadStatus, type Role } from "@/lib/data/types";
import { todayIso } from "@/lib/today";
import type { SessionUser } from "./session";

export type Part =
  /** Contracts (id, group, dates) and the names of their students. */
  | "crm"
  /** With crm: parent names, phones, address and certificate of each contract. */
  | "contacts"
  /** Debt and payment totals per contract, worked out here instead of sending every charge and payment. */
  | "finance"
  /** With crm: the months each contract still owes for. */
  | "monthDebts"
  /** With crm: notes written on debtors. */
  | "debtComments"
  /** "Kelmaganlar": every absence since opts.since, with teacher and who marked it. */
  | "absences"
  | "leads"
  | "leadComments"
  /** The 6 newest open leads of each branch. */
  | "recentLeads"
  | "charges"
  | "payments"
  | "paymentTotals"
  /** Day visitors' payments of the current year (opts.month: that month only). */
  | "dailyPayments"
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
const isOffice = (u: SessionUser) => OFFICE_ROLES.includes(u.role as Role);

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
      + coalesce((select sum(amount) from daily_payments d where d.account_id = a.id and d.cash_type = a.cash_type), 0)
      + coalesce((select sum(amount) from transfers t where t.to_account_id = a.id and t.status = 'Tasdiqlandi' and t.cash_type = a.cash_type), 0)
      - coalesce((select sum(amount) from transfers t where t.from_account_id = a.id and t.status = 'Tasdiqlandi' and t.cash_type = a.cash_type), 0)
      - coalesce((select sum(quantity * unit_price) from expenses e where e.account_id = a.id and e.cash_type = a.cash_type), 0)
      - coalesce((select sum(amount) from salary_payments p where p.account_id = a.id and p.cash_type = a.cash_type), 0)
      - coalesce((select sum(amount) from cash_flows f where f.account_id = a.id), 0) as balance
    from accounts a`);
  return Object.fromEntries(rows.map((r) => [r.id, Number(r.balance)]));
}

// Only the columns the browser uses; audit columns and comments stay on the server.
const contractLite = {
  id: s.contracts.id,
  branchId: s.contracts.branchId,
  studentId: s.contracts.studentId,
  groupId: s.contracts.groupId,
  type: s.contracts.type,
  number: s.contracts.number,
  startDate: s.contracts.startDate,
  endDate: s.contracts.endDate,
};
const contractFull = {
  ...contractLite,
  stopReason: s.contracts.stopReason,
  fatherName: s.contracts.fatherName,
  motherName: s.contracts.motherName,
  fatherPhone: s.contracts.fatherPhone,
  motherPhone: s.contracts.motherPhone,
  address: s.contracts.address,
  hasCertificate: s.contracts.hasCertificate,
  certificate: s.contracts.certificate,
  comment: s.contracts.comment,
  fixedDiscount: s.contracts.fixedDiscount,
  fixedDiscountReason: s.contracts.fixedDiscountReason,
  createdAt: s.contracts.createdAt,
};
const chargeCols = {
  id: s.charges.id,
  contractId: s.charges.contractId,
  branchId: s.charges.branchId,
  year: s.charges.year,
  month: s.charges.month,
  basePrice: s.charges.basePrice,
  discount: s.charges.discount,
  discountReason: s.charges.discountReason,
  discountStatus: s.charges.discountStatus,
};
const dailyCols = {
  id: s.dailyPayments.id,
  branchId: s.dailyPayments.branchId,
  date: s.dailyPayments.date,
  year: s.dailyPayments.year,
  month: s.dailyPayments.month,
  amount: s.dailyPayments.amount,
  cashType: s.dailyPayments.cashType,
  accountId: s.dailyPayments.accountId,
  nonCashStatus: s.dailyPayments.nonCashStatus,
  comment: s.dailyPayments.comment,
  nonCashConfirmedBy: s.dailyPayments.nonCashConfirmedBy,
  createdBy: s.dailyPayments.createdBy,
  createdAt: s.dailyPayments.createdAt,
  updatedAt: s.dailyPayments.updatedAt,
  updatedBy: s.dailyPayments.updatedBy,
};

const paymentCols = {
  id: s.payments.id,
  branchId: s.payments.branchId,
  contractId: s.payments.contractId,
  date: s.payments.date,
  year: s.payments.year,
  month: s.payments.month,
  amount: s.payments.amount,
  cashType: s.payments.cashType,
  accountId: s.payments.accountId,
  accountantId: s.payments.accountantId,
  discountTypeId: s.payments.discountTypeId,
  discount: s.payments.discount,
  discountStatus: s.payments.discountStatus,
  nonCashStatus: s.payments.nonCashStatus,
  comment: s.payments.comment,
  createdAt: s.payments.createdAt,
  createdBy: s.payments.createdBy,
  updatedAt: s.payments.updatedAt,
  updatedBy: s.payments.updatedBy,
};
const studentCols = { id: s.students.id, branchId: s.students.branchId, firstName: s.students.firstName, lastName: s.students.lastName, parentName: s.students.parentName, gender: s.students.gender, birthDate: s.students.birthDate };

/** Payments dated within that month, whatever month they pay for. */
function paidIn(year: number, month: number) {
  const iso = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01`;
  return and(gte(s.payments.date, iso(year, month)), lt(s.payments.date, month === 12 ? iso(year + 1, 1) : iso(year, month + 1)));
}

export interface LoadOptions {
  contractId?: string;
  since?: string;
  /** payments: only this month of the current year. */
  month?: number;
  /** With month: also the payments made in that month for another month, for daily totals. */
  paidInMonth?: boolean;
  /** paymentTotals: only from this month of the current year on. */
  paymentsFromMonth?: number;
  /** crm: skip the students of the contracts (the page shows no child names). */
  noContractStudents?: boolean;
  /** leads: only id, branch, source and status, and no students (source statistics). */
  leadsLite?: boolean;
}

/** Everything a page may see, already limited by role and branch on the server. */
export async function loadData(user: SessionUser, parts: Part[], opts: LoadOptions = {}): Promise<DB> {
  // Teachers, assistants and Metodist never get money, leads or parents' contacts, whatever a page asks for.
  const officeOnly: Part[] = ["contacts", "leads", "leadComments", "recentLeads", "finance", "monthDebts", "debtComments", "charges", "payments", "paymentTotals", "dailyPayments", "pendingApprovals", "accountMoves", "transfers", "pendingTransfers", "expenses", "cashFlows", "salaries", "balances"];
  const has = (p: Part) => parts.includes(p) && (isOffice(user) || !officeOnly.includes(p));
  const today = todayIso();
  const now = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
  const scope = await allowedBranches(user);
  const groupIds = await allowedGroupIds(user);
  const myAccounts = (rows: { id: string; name: string; responsibles: string[] }[]) =>
    rows.filter((a) => (seesAll(user) || a.responsibles.includes(user.id)) && (canSeeHeadTreasury(user.role) || !HEAD_ACCOUNTS.includes(a.name))).map((a) => a.id);

  const [branches, usersAll, rooms, groups, accounts, discountTypes, leadSources, allRates] = await Promise.all([
    db.select().from(s.branches),
    db.select({ id: s.users.id, fullName: s.users.fullName, role: s.users.role, branchIds: s.users.branchIds, phone: s.users.phone, email: s.users.email, kpi: s.users.kpi, active: s.users.active }).from(s.users),
    db.select().from(s.rooms).where(inArray(s.rooms.branchId, scope)),
    db.select({ id: s.groups.id, branchId: s.groups.branchId, name: s.groups.name, number: s.groups.number, teacherId: s.groups.teacherId, supporterId: s.groups.supporterId, roomId: s.groups.roomId, status: s.groups.status }).from(s.groups).where(groupIds.length ? inArray(s.groups.id, groupIds) : sql`false`),
    db.select().from(s.accounts),
    db.select().from(s.discountTypes),
    db.select().from(s.leadSources),
    db.select().from(s.salaryRates).orderBy(s.salaryRates.createdAt),
  ]);

  // Office staff see everyone's pay; others only their own.
  const rates = isOffice(user) ? allRates : allRates.filter((r) => r.userId === user.id);

  const data: DB = {
    branches,
    users: usersAll.map((u) => ({ ...u, role: u.role as DB["users"][number]["role"], phone: seesAll(user) || u.id === user.id ? u.phone : "", email: seesAll(user) ? u.email : null, kpi: seesAll(user) ? u.kpi : 0 })),
    rooms,
    groups,
    accounts: accounts.map((a) => ({ ...a, responsibles: a.responsibles })),
    accountBalances: {},
    discountTypes: isOffice(user) ? discountTypes : [],
    leadSources,
    salaryRates: [],
    students: [],
    leads: [],
    leadComments: [],
    contracts: [],
    charges: [],
    payments: [],
    dailyPayments: [],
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
  const contractWhere = and(
    isStaff(user) ? (groupIds.length ? inArray(s.contracts.groupId, groupIds) : sql`false`) : inArray(s.contracts.branchId, scope),
    opts.contractId ? eq(s.contracts.id, opts.contractId) : undefined,
  );
  if (has("crm")) {
    if (has("contacts")) {
      const rows = await db.select(contractFull).from(s.contracts).where(contractWhere);
      data.contracts = rows.map((c) => (isOffice(user) ? c : { ...c, fatherPhone: "", motherPhone: "", fatherName: "", motherName: "", address: "", certificate: null }));
    } else {
      // Pages without parent details get the short form; they never read the other fields.
      data.contracts = (await db.select(contractLite).from(s.contracts).where(contractWhere)) as Contract[];
    }
    const ids = data.contracts.map((c) => c.studentId);
    if (has("leads") && !opts.leadsLite) data.students = await db.select(studentCols).from(s.students).where(inArray(s.students.branchId, scope));
    else if (!opts.noContractStudents) data.students = ids.length ? await db.select(studentCols).from(s.students).where(inArray(s.students.id, ids)) : [];
  }

  if (has("leads") && opts.leadsLite) {
    const rows = await db.select({ id: s.leads.id, branchId: s.leads.branchId, sourceId: s.leads.sourceId, status: s.leads.status }).from(s.leads).where(inArray(s.leads.branchId, scope));
    data.leads = rows as DB["leads"];
  } else if (has("leads")) {
    const [leads, past] = await Promise.all([
      db.select().from(s.leads).where(inArray(s.leads.branchId, scope)),
      db.select({ leadId: s.leadEvents.leadId, from: s.leadEvents.fromStatus, to: s.leadEvents.toStatus }).from(s.leadEvents),
    ]);
    // Steps 6 and 7 are ways out, not progress.
    const step = (status: string | null) => (status && "345".includes(status[0]) ? Number(status[0]) : 0);
    const reached = new Map<string, number>();
    for (const e of past) reached.set(e.leadId, Math.max(reached.get(e.leadId) ?? 0, step(e.from), step(e.to)));
    data.leads = leads.map((l) => ({ ...l, status: l.status as LeadStatus, certificate: l.certificate ?? null, reached: Math.max(step(l.status), reached.get(l.id) ?? 0) }));
    if (has("leadComments")) {
      const lead = new Set(leads.map((l) => l.id));
      data.leadComments = (await db.select().from(s.leadComments)).filter((c) => lead.has(c.leadId));
    }
  } else if (has("recentLeads")) {
    const lists = await Promise.all(
      scope.map((b) =>
        db
          .select()
          .from(s.leads)
          .where(and(eq(s.leads.branchId, b), sql`${s.leads.status} not like '5%'`))
          .orderBy(desc(s.leads.createdAt))
          .limit(6),
      ),
    );
    data.leads = lists.flat().map((l) => ({ ...l, status: l.status as LeadStatus, certificate: l.certificate ?? null }));
    const have = new Set(data.students.map((x) => x.id));
    const need = data.leads.map((l) => l.studentId).filter((id) => !have.has(id));
    if (need.length) data.students = [...data.students, ...(await db.select(studentCols).from(s.students).where(inArray(s.students.id, need)))];
  }

  if (has("finance")) {
    // The same rule as calc.financeIndex, run here so the browser gets one row per contract.
    const contractIds = data.contracts.map((c) => c.id);
    const ok = contractIds.length ? inArray(s.charges.contractId, contractIds) : sql`false`;
    const [charges, payments] = await Promise.all([
      db.select(chargeCols).from(s.charges).where(ok),
      db
        .select({ id: s.payments.id, branchId: s.payments.branchId, contractId: s.payments.contractId, year: s.payments.year, month: s.payments.month, amount: s.payments.amount })
        .from(s.payments)
        .where(contractIds.length ? inArray(s.payments.contractId, contractIds) : sql`false`),
    ]);
    data.finance = Object.fromEntries(financeIndex({ charges, payments } as DB, now));
  }

  if (has("monthDebts")) {
    const ids = data.contracts.map((c) => c.id);
    const [charges, paid] = ids.length
      ? await Promise.all([
          db.select({ contractId: s.charges.contractId, year: s.charges.year, month: s.charges.month, basePrice: s.charges.basePrice, discount: s.charges.discount, discountStatus: s.charges.discountStatus }).from(s.charges).where(inArray(s.charges.contractId, ids)),
          db
            .select({ contractId: s.payments.contractId, year: s.payments.year, month: s.payments.month, amount: sql<string>`sum(${s.payments.amount})` })
            .from(s.payments)
            .where(inArray(s.payments.contractId, ids))
            .groupBy(s.payments.contractId, s.payments.year, s.payments.month),
        ])
      : [[], []];
    const got = new Map(paid.map((p) => [`${p.contractId}|${p.year}|${p.month}`, Number(p.amount)]));
    data.monthDebts = charges
      .map((ch) => ({ contractId: ch.contractId, year: ch.year, month: ch.month, final: ch.discountStatus === "Tasdiqlashga" ? ch.basePrice : ch.basePrice - ch.discount, paid: got.get(`${ch.contractId}|${ch.year}|${ch.month}`) ?? 0 }))
      .filter((r) => r.final > r.paid);
  }

  if (has("debtComments")) {
    const ids = data.contracts.map((c) => c.id);
    data.debtComments = ids.length
      ? (await db.select().from(s.debtComments).where(inArray(s.debtComments.contractId, ids)).orderBy(s.debtComments.createdAt))
      : [];
  }

  if (has("charges")) {
    data.charges = await db
      .select(chargeCols)
      .from(s.charges)
      .where(and(inArray(s.charges.branchId, scope), opts.contractId ? eq(s.charges.contractId, opts.contractId) : undefined));
  }

  if (has("payments")) {
    data.payments = await db
      .select(paymentCols)
      .from(s.payments)
      .where(
        and(
          inArray(s.payments.branchId, scope),
          opts.contractId ? eq(s.payments.contractId, opts.contractId) : undefined,
          opts.month ? or(and(eq(s.payments.year, now.year), eq(s.payments.month, opts.month)), opts.paidInMonth ? paidIn(now.year, opts.month) : undefined) : undefined,
        ),
      );
  } else if (has("paymentTotals")) {
    // Just what debts and profit need; the full rows are several times larger.
    const rows = await db
      .select({ id: s.payments.id, branchId: s.payments.branchId, contractId: s.payments.contractId, year: s.payments.year, month: s.payments.month, amount: s.payments.amount })
      .from(s.payments)
      .where(and(inArray(s.payments.branchId, scope), opts.paymentsFromMonth ? and(eq(s.payments.year, now.year), gte(s.payments.month, opts.paymentsFromMonth)) : undefined));
    data.payments = rows as DB["payments"];
  }

  if (has("dailyPayments")) {
    data.dailyPayments = await db
      .select(dailyCols)
      .from(s.dailyPayments)
      .where(and(inArray(s.dailyPayments.branchId, scope), eq(s.dailyPayments.year, now.year), opts.month ? eq(s.dailyPayments.month, opts.month) : undefined))
      .orderBy(desc(s.dailyPayments.date), desc(s.dailyPayments.createdAt));
  }

  if (has("pendingApprovals")) {
    const pay = await db
      .select(paymentCols)
      .from(s.payments)
      .where(and(inArray(s.payments.branchId, scope), or(eq(s.payments.discountStatus, "Tasdiqlashga"), and(eq(s.payments.nonCashStatus, "Tasdiqlashga"), ne(s.payments.cashType, "Cash")))));
    const ch = await db
      .select(chargeCols)
      .from(s.charges)
      .where(and(inArray(s.charges.branchId, scope), eq(s.charges.discountStatus, "Tasdiqlashga"), sql`${s.charges.discount} > 0`));
    const daily = await db
      .select(dailyCols)
      .from(s.dailyPayments)
      .where(and(inArray(s.dailyPayments.branchId, scope), eq(s.dailyPayments.nonCashStatus, "Tasdiqlashga"), ne(s.dailyPayments.cashType, "Cash")));
    data.pendingApprovals = pay.length + ch.length + daily.length;
    if (!has("dailyPayments")) data.dailyPayments = daily;
    if (!has("payments") && !has("paymentTotals")) data.payments = pay;
    if (!has("charges")) data.charges = ch;
  }

  if (has("accountMoves")) {
    // The latest movements of each account the user can see, no more.
    const mine = myAccounts(accounts);
    const take = 60;
    const lists = await Promise.all(
      mine.map(async (id) => ({
        payments: await db.select(paymentCols).from(s.payments).where(eq(s.payments.accountId, id)).orderBy(desc(s.payments.date)).limit(take),
        daily: await db.select(dailyCols).from(s.dailyPayments).where(eq(s.dailyPayments.accountId, id)).orderBy(desc(s.dailyPayments.date)).limit(take),
        expenses: await db.select().from(s.expenses).where(eq(s.expenses.accountId, id)).orderBy(desc(s.expenses.date)).limit(take),
        salaries: await db.select().from(s.salaryPayments).where(eq(s.salaryPayments.accountId, id)).orderBy(desc(s.salaryPayments.date)).limit(take),
        transfers: canSeeInternalFlow(user.role) ? await db.select().from(s.transfers).where(or(eq(s.transfers.fromAccountId, id), eq(s.transfers.toAccountId, id))).orderBy(desc(s.transfers.date)).limit(take) : [],
        flows: canSeeExternalFlow(user.role) ? await db.select().from(s.cashFlows).where(eq(s.cashFlows.accountId, id)).orderBy(desc(s.cashFlows.date)).limit(take) : [],
      })),
    );
    data.payments = lists.flatMap((l) => l.payments);
    data.dailyPayments = lists.flatMap((l) => l.daily);
    data.expenses = lists.flatMap((l) => l.expenses);
    data.salaryPayments = lists.flatMap((l) => l.salaries);
    data.transfers = [...new Map(lists.flatMap((l) => l.transfers).map((t) => [t.id, t])).values()];
    data.cashFlows = lists.flatMap((l) => l.flows);
    if (canSeeExternalFlow(user.role)) data.creditors = await db.select().from(s.creditors);
    const contractIds = [...new Set(data.payments.flatMap((p) => (p.contractId ? [p.contractId] : [])))];
    if (contractIds.length) {
      const cs = (await db.select(contractLite).from(s.contracts).where(inArray(s.contracts.id, contractIds))) as Contract[];
      data.contracts = cs;
      data.students = await db.select(studentCols).from(s.students).where(inArray(s.students.id, cs.map((c) => c.studentId)));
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
    const base = { id: s.attendance.id, groupId: s.attendance.groupId, contractId: s.attendance.contractId, date: s.attendance.date, status: s.attendance.status, comment: s.attendance.comment };
    // One child's page lists who marked each day; the group pages do not need it.
    data.attendance = await db
      .select(opts.contractId ? { ...base, teacherId: s.attendance.teacherId, createdBy: s.attendance.createdBy } : base)
      .from(s.attendance)
      .where(and(groupsCond(s.attendance.groupId), opts.contractId ? eq(s.attendance.contractId, opts.contractId) : undefined, opts.since ? gte(s.attendance.date, opts.since) : undefined));
  } else if (has("absences")) {
    data.attendance = await db
      .select({ id: s.attendance.id, groupId: s.attendance.groupId, contractId: s.attendance.contractId, date: s.attendance.date, status: s.attendance.status, teacherId: s.attendance.teacherId, createdBy: s.attendance.createdBy, comment: s.attendance.comment })
      .from(s.attendance)
      .where(and(groupsCond(s.attendance.groupId), eq(s.attendance.status, "X"), opts.since ? gte(s.attendance.date, opts.since) : undefined));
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
      .where(and(groupsCond(s.grades.groupId as never), opts.contractId ? eq(s.grades.contractId, opts.contractId) : undefined, opts.since ? gte(s.grades.date, opts.since) : undefined));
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
    const [bot] = await db.select().from(s.settings).where(eq(s.settings.key, "telegramBot"));
    const linked = await db.select({ id: s.users.id }).from(s.users).where(sql`${s.users.telegramChatId} is not null`);
    data.telegram = { bot: (bot?.value as { username?: string } | undefined)?.username ?? null, linked: linked.map((x) => x.id) };
  }

  return data;
}
