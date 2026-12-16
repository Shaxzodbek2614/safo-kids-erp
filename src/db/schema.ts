// Database schema, docs/TZ.md section 4 and 13. Row shapes match src/lib/data/types.ts.
import { sql } from "drizzle-orm";
import { bigint, boolean, date, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { FileRef } from "@/lib/data/types";

const id = () => text("id").primaryKey();
const money = (name: string) => bigint(name, { mode: "number" }).notNull().default(0);
const at = (name: string) => timestamp(name, { mode: "string", withTimezone: false });
const audit = {
  createdAt: at("created_at").notNull().defaultNow(),
  createdBy: text("created_by"),
  updatedAt: at("updated_at"),
  updatedBy: text("updated_by"),
};

// ── Reference data ───────────────────────────────────────────────────────
export const branches = pgTable("branches", {
  id: id(),
  name: text("name").notNull().unique(),
  accountId: text("account_id"),
  /** Separate cash box for children who come and pay by the day; their money never goes into the branch box. */
  dailyAccountId: text("daily_account_id"),
  status: text("status").notNull().default("Faol"),
});

export const users = pgTable("users", {
  id: id(),
  fullName: text("full_name").notNull(),
  role: text("role").notNull(),
  branchIds: text("branch_ids").array().notNull().default(sql`'{}'`),
  phone: text("phone").notNull().default(""),
  email: text("email").unique(),
  kpi: doublePrecision("kpi").notNull().default(0),
  passwordHash: text("password_hash"),
  telegramChatId: text("telegram_chat_id"),
  active: boolean("active").notNull().default(true),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
});

export const loginAttempts = pgTable("login_attempts", {
  login: text("login").primaryKey(),
  failures: integer("failures").notNull().default(0),
  lockedUntil: at("locked_until"),
});

export const rooms = pgTable("rooms", {
  id: id(),
  branchId: text("branch_id")
    .notNull()
    .references(() => branches.id),
  name: text("name").notNull(),
  capacity: integer("capacity").notNull().default(0),
  status: text("status").notNull().default("Faol"),
});

export const groups = pgTable("groups", {
  id: id(),
  branchId: text("branch_id")
    .notNull()
    .references(() => branches.id),
  name: text("name").notNull(),
  number: integer("number").notNull().default(0),
  teacherId: text("teacher_id").references(() => users.id),
  supporterId: text("supporter_id").references(() => users.id),
  roomId: text("room_id").references(() => rooms.id),
  status: text("status").notNull().default("Faol"),
  comment: text("comment"),
  ...audit,
});

export const leadSources = pgTable("lead_sources", { id: id(), name: text("name").notNull() });

export const discountTypes = pgTable("discount_types", {
  id: id(),
  name: text("name").notNull().unique(),
  maxAmount: money("max_amount"),
});

export const expenseCategories = pgTable("expense_categories", {
  id: id(),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("Xarajat"),
  allowedRoles: text("allowed_roles").array().notNull().default(sql`'{}'`),
});

export const coursePrices = pgTable(
  "course_prices",
  {
    id: id(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    price: money("price"),
  },
  (t) => [uniqueIndex("course_prices_uq").on(t.branchId, t.year, t.month)],
);

export const lessonDays = pgTable(
  "lesson_days",
  {
    id: id(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    days: integer("days").notNull().default(0),
  },
  (t) => [uniqueIndex("lesson_days_uq").on(t.branchId, t.year, t.month)],
);

export const settings = pgTable("settings", { key: text("key").primaryKey(), value: jsonb("value").notNull() });

// ── CRM ──────────────────────────────────────────────────────────────────
export const students = pgTable(
  "students",
  {
    id: id(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull().default(""),
    parentName: text("parent_name").notNull().default(""),
    gender: text("gender"),
    birthDate: date("birth_date", { mode: "string" }),
    phone1: text("phone1").notNull().default(""),
    phone2: text("phone2").notNull().default(""),
    ...audit,
  },
  (t) => [index("students_branch").on(t.branchId)],
);

export const leads = pgTable(
  "leads",
  {
    id: id(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.id),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    sourceId: text("source_id"),
    status: text("status").notNull(),
    groupId: text("group_id").references(() => groups.id),
    address: text("address").notNull().default(""),
    ageGroup: integer("age_group").notNull().default(0),
    fatherName: text("father_name").notNull().default(""),
    motherName: text("mother_name").notNull().default(""),
    fatherPhone: text("father_phone").notNull().default(""),
    motherPhone: text("mother_phone").notNull().default(""),
    demoDate: date("demo_date", { mode: "string" }),
    certificate: jsonb("certificate").$type<FileRef | null>(),
    ...audit,
  },
  (t) => [index("leads_branch").on(t.branchId), index("leads_student").on(t.studentId)],
);

export const leadComments = pgTable(
  "lead_comments",
  {
    id: id(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (t) => [index("lead_comments_lead").on(t.leadId)],
);

export const contracts = pgTable(
  "contracts",
  {
    id: id(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    studentId: text("student_id")
      .notNull()
      .references(() => students.id),
    groupId: text("group_id").references(() => groups.id),
    type: text("type").notNull().default("Pullik"),
    number: integer("number").notNull().default(0),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }),
    stopReason: text("stop_reason"),
    fatherName: text("father_name").notNull().default(""),
    motherName: text("mother_name").notNull().default(""),
    fatherPhone: text("father_phone").notNull().default(""),
    motherPhone: text("mother_phone").notNull().default(""),
    address: text("address").notNull().default(""),
    hasCertificate: boolean("has_certificate").notNull().default(false),
    certificate: jsonb("certificate").$type<FileRef | null>(),
    comment: text("comment"),
    /** Standing monthly discount: every new month starts with it, already approved. */
    fixedDiscount: money("fixed_discount"),
    fixedDiscountReason: text("fixed_discount_reason"),
    ...audit,
  },
  (t) => [index("contracts_branch").on(t.branchId), index("contracts_group").on(t.groupId), index("contracts_student").on(t.studentId)],
);

// ── Money ────────────────────────────────────────────────────────────────
/** Notes on a debtor (call results, promised dates), newest last. */
export const debtComments = pgTable(
  "debt_comments",
  {
    id: id(),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (t) => [index("debt_comments_contract").on(t.contractId)],
);

export const accounts = pgTable("accounts", {
  id: id(),
  cashType: text("cash_type").notNull(),
  name: text("name").notNull(),
  responsibles: text("responsibles").array().notNull().default(sql`'{}'`),
  initialBalance: money("initial_balance"),
  /** "main" or "daily": day-visitor money lives in its own boxes and never moves to or from the main ones. */
  kind: text("kind").notNull().default("main"),
});

export const charges = pgTable(
  "charges",
  {
    id: id(),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    basePrice: money("base_price"),
    discount: money("discount"),
    discountReason: text("discount_reason"),
    discountStatus: text("discount_status"),
    ...audit,
  },
  (t) => [index("charges_contract").on(t.contractId), index("charges_period").on(t.year, t.month)],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    /** Null only for imported payments whose contract was deleted in AppSheet. */
    contractId: text("contract_id").references(() => contracts.id),
    date: date("date", { mode: "string" }).notNull(),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    amount: money("amount"),
    cashType: text("cash_type"),
    accountId: text("account_id").references(() => accounts.id),
    accountantId: text("accountant_id"),
    teacherId: text("teacher_id"),
    groupId: text("group_id"),
    discountTypeId: text("discount_type_id"),
    discount: money("discount"),
    discountStatus: text("discount_status"),
    discountConfirmedBy: text("discount_confirmed_by"),
    nonCashStatus: text("non_cash_status"),
    nonCashConfirmedBy: text("non_cash_confirmed_by"),
    comment: text("comment"),
    ...audit,
  },
  (t) => [index("payments_contract").on(t.contractId), index("payments_period").on(t.year, t.month), index("payments_account").on(t.accountId)],
);

/** Children who come for a day, without a contract, and pay for that day. Not part of debts, charges or KPI. */
export const dailyPayments = pgTable(
  "daily_payments",
  {
    id: id(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    date: date("date", { mode: "string" }).notNull(),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    amount: money("amount"),
    cashType: text("cash_type").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    nonCashStatus: text("non_cash_status"),
    nonCashConfirmedBy: text("non_cash_confirmed_by"),
    comment: text("comment"),
    ...audit,
  },
  (t) => [index("daily_payments_period").on(t.year, t.month), index("daily_payments_account").on(t.accountId)],
);

export const transfers = pgTable(
  "transfers",
  {
    id: id(),
    date: date("date", { mode: "string" }).notNull(),
    cashType: text("cash_type").notNull(),
    fromAccountId: text("from_account_id")
      .notNull()
      .references(() => accounts.id),
    toAccountId: text("to_account_id")
      .notNull()
      .references(() => accounts.id),
    amount: money("amount"),
    status: text("status").notNull().default("Tasdiqlashga"),
    confirmedBy: text("confirmed_by"),
    comment: text("comment"),
    ...audit,
  },
  (t) => [index("transfers_date").on(t.date)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    /** Set on imported history only; new expenses are company-wide. */
    branchId: text("branch_id").references(() => branches.id),
    date: date("date", { mode: "string" }).notNull(),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    categoryId: text("category_id"),
    name: text("name").notNull(),
    quantity: doublePrecision("quantity").notNull().default(1),
    unitPrice: money("unit_price"),
    cashType: text("cash_type").notNull(),
    accountId: text("account_id").references(() => accounts.id),
    comment: text("comment"),
    ...audit,
  },
  (t) => [index("expenses_period").on(t.year, t.month)],
);

export const creditors = pgTable("creditors", {
  id: id(),
  name: text("name").notNull().unique(),
  initialBalance: money("initial_balance"),
});

export const creditorComments = pgTable("creditor_comments", {
  id: id(),
  creditorId: text("creditor_id")
    .notNull()
    .references(() => creditors.id),
  text: text("text").notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
  createdBy: text("created_by"),
});

export const cashFlows = pgTable("cash_flows", {
  id: id(),
  date: date("date", { mode: "string" }).notNull(),
  creditorId: text("creditor_id")
    .notNull()
    .references(() => creditors.id),
  /** positive = repaid (money leaves), negative = borrowed (money comes in) */
  amount: money("amount"),
  accountId: text("account_id").references(() => accounts.id),
  comment: text("comment"),
  ...audit,
});

// ── Salaries ─────────────────────────────────────────────────────────────
export const salaryRates = pgTable("salary_rates", {
  id: id(),
  /** the person's role when the rate was set, for the record */
  role: text("role").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  kind: text("kind").notNull(),
  amount: money("amount"),
  fromYear: integer("from_year").notNull(),
  fromMonth: integer("from_month").notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
  createdBy: text("created_by"),
});

/** Monthly extras. `fixed`/`teacherKpi` hold amounts imported from AppSheet;
 *  months without them are calculated from salary_rates and staff attendance. */
export const salaryAssignments = pgTable(
  "salary_assignments",
  {
    id: id(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    fixed: bigint("fixed", { mode: "number" }),
    teacherKpi: money("teacher_kpi"),
    bonus: money("bonus"),
    fine: money("fine"),
    revenueKpi: money("revenue_kpi"),
    comment: text("comment"),
    ...audit,
  },
  (t) => [index("salary_assign_period").on(t.year, t.month)],
);

export const salaryPayments = pgTable(
  "salary_payments",
  {
    id: id(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    amount: money("amount"),
    cashType: text("cash_type"),
    accountId: text("account_id").references(() => accounts.id),
    comment: text("comment"),
    ...audit,
  },
  (t) => [index("salary_pay_period").on(t.year, t.month)],
);

// ── Attendance and grades ────────────────────────────────────────────────
export const attendance = pgTable(
  "attendance",
  {
    id: id(),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id),
    date: date("date", { mode: "string" }).notNull(),
    status: text("status").notNull(),
    teacherId: text("teacher_id"),
    /** Izoh, e.g. why the child was absent (AppSheet's Attendance.Comment). */
    comment: text("comment"),
    createdBy: text("created_by"),
  },
  (t) => [uniqueIndex("attendance_uq").on(t.groupId, t.contractId, t.date), index("attendance_date").on(t.date), index("attendance_contract").on(t.contractId)],
);

export const staffAttendance = pgTable(
  "staff_attendance",
  {
    id: id(),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    date: date("date", { mode: "string" }).notNull(),
    status: text("status").notNull(),
    createdBy: text("created_by"),
  },
  (t) => [uniqueIndex("staff_attendance_uq").on(t.userId, t.date)],
);

export const grades = pgTable(
  "grades",
  {
    id: id(),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id),
    date: date("date", { mode: "string" }).notNull(),
    poem: text("poem"),
    habit: text("habit"),
    createdBy: text("created_by"),
  },
  (t) => [uniqueIndex("grades_uq").on(t.groupId, t.contractId, t.date), index("grades_date").on(t.date)],
);

// ── Change history for money records (TZ section 8) ──────────────────────
/** Lead news for the managers' Telegram: written with the change, sent and stamped by the worker. */
export const leadEvents = pgTable("lead_events", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  leadId: text("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  /** new | status | contract */
  kind: text("kind").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  contractId: text("contract_id"),
  createdBy: text("created_by"),
  createdAt: at("created_at").notNull().defaultNow(),
  sentAt: at("sent_at"),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    tableName: text("table_name").notNull(),
    rowId: text("row_id").notNull(),
    action: text("action").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    userId: text("user_id"),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("audit_row").on(t.tableName, t.rowId)],
);
