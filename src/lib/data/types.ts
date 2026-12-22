import type { ContractFinance } from "./calc";
// Mirrors the AppSheet schema described in docs/TZ.md (section 4).

export type ID = string;

export type Role =
  | "Admin"
  | "Bosh menejer"
  | "Filial menejeri"
  | "Administrator+Hisobchi"
  | "Hisobchi"
  | "Administrator"
  | "Aloqa operatori"
  | "Ustoz"
  | "Yordamchi"
  | "Ustoz+Yordamchi"
  | "Metodist"
  | "Ingliz tili"
  | "Mental"
  | "Taʼminotchi"
  | "SMM menejer"
  | "Mobilograf"
  | "Boshqa";

/**
 * Roles that can be given (client's list of 2026-11-23). "Filial menejeri", "Hisobchi" and
 * "Aloqa operatori" stay in the type only for old records; nobody holds them.
 */
export const ROLES: Role[] = ["Admin", "Bosh menejer", "Administrator+Hisobchi", "Administrator", "Metodist", "Ustoz", "Yordamchi", "Ustoz+Yordamchi", "Ingliz tili", "Mental", "Taʼminotchi", "SMM menejer", "Mobilograf", "Boshqa"];

/** Office roles see money, leads and parents' contacts; everyone else only groups, attendance and grades. */
export const OFFICE_ROLES: Role[] = ["Admin", "Bosh menejer", "Filial menejeri", "Administrator+Hisobchi", "Administrator", "Hisobchi", "Aloqa operatori"];
export const STATUSES = ["Faol", "Nofaol"] as const;

export interface Branch {
  id: ID;
  name: string;
  accountId: ID | null;
  /** The branch's separate cash box for day visitors. */
  dailyAccountId: ID | null;
  status: string;
}

export interface User {
  id: ID;
  fullName: string;
  role: Role;
  branchIds: ID[];
  phone: string;
  email: string | null;
  kpi: number; // 0..1
  /** false: removed in Sozlamalar; kept only so old records still show the name */
  active: boolean;
}

export interface Room {
  id: ID;
  branchId: ID;
  name: string;
  capacity: number;
  status: string;
}

export interface Group {
  id: ID;
  branchId: ID;
  name: string;
  number: number;
  teacherId: ID | null;
  supporterId: ID | null;
  roomId: ID | null;
  status: string;
}

export interface Student {
  id: ID;
  branchId: ID;
  firstName: string;
  lastName: string;
  parentName: string;
  gender: string | null;
  birthDate: string | null;
}

export const LEAD_STATUSES = [
  "1. Qayta bogʻlanishga",
  "2. Yangi guruhga kutyapti",
  "3. Sinov darsga yozildi",
  "4. Sinov darsga qatnashdi",
  "5. Oʻqishni boshladi",
  "6. Maʼqul kelmadi",
  "7. Yoshi kichik",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const ADDRESSES = [
  "Kombinat",
  "Akva park",
  "Votstroy",
  "Sentr",
  "Toshloq",
  "Mashad",
  "Soy boʻyi",
  "Qumtepa",
  "Oq masjid",
  "Oʻram",
  "Bahrin",
];

export interface FileRef {
  name: string;
  url: string;
  isImage: boolean;
}

export interface LeadSource {
  id: ID;
  name: string;
}

export interface Lead {
  id: ID;
  studentId: ID;
  branchId: ID;
  sourceId: ID | null;
  status: LeadStatus;
  groupId: ID | null;
  address: string;
  ageGroup: number;
  fatherName: string;
  motherName: string;
  fatherPhone: string;
  motherPhone: string;
  demoDate: string | null;
  /** tugʻilganlik guvohnomasi (metrika), required for "Oʻqishni boshladi" */
  certificate: FileRef | null;
  /** The furthest of steps 3–5 the lead has ever been at, 0 if none; kept when it is later turned down. Sent with the full list only. */
  reached?: number;
  createdAt: string;
  createdBy: ID | null;
}

export interface DebtComment {
  id: ID;
  contractId: ID;
  text: string;
  createdAt: string;
  createdBy: ID | null;
}

export interface LeadComment {
  id: ID;
  leadId: ID;
  text: string;
  createdAt: string;
  createdBy: ID | null;
}

export const STOP_REASONS = [
  "Vaqtinchalik taʼtil",
  "Kursni tamomladi",
  "Moliyaviy qiyinchilik",
  "Dars sifatidan qoniqmadi",
  "Markaz sharoiti yoqmadi",
  "Chetlashtirildi — oʻzlashtirish past",
  "Chetlashtirildi — xulqi yomon",
  "Boshqa bogʻchaga oʻtyapti",
];

export interface Contract {
  id: ID;
  branchId: ID;
  studentId: ID;
  groupId: ID | null;
  type: string;
  number: number;
  startDate: string;
  endDate: string | null;
  stopReason: string | null;
  fatherName: string;
  motherName: string;
  fatherPhone: string;
  motherPhone: string;
  address: string;
  hasCertificate: boolean;
  certificate: FileRef | null;
  comment?: string | null;
  fixedDiscount: number;
  fixedDiscountReason: string | null;
  createdAt: string;
}

export type ContractStatus = "Rejada" | "Faol" | "Nofaol";

export type Confirm = "Tasdiqlashga" | "Tasdiqlandi";

/** Shartnoma_summalari: one monthly charge per contract */
export interface Charge {
  id: ID;
  contractId: ID;
  branchId: ID;
  year: number;
  month: number;
  basePrice: number;
  discount: number;
  discountReason: string | null;
  discountStatus: string | null;
}

export type CashType = "Cash" | "Card" | "Bank";
export const CASH_LABEL: Record<string, string> = { Cash: "Naqd", Card: "Karta", Bank: "Bank" };

export interface Account {
  id: ID;
  cashType: string;
  name: string;
  responsibles: ID[];
  initialBalance: number;
  /** "daily": a day-visitor box (a branch's daily box or Kunlik bosh hisob), kept apart from the main boxes. */
  kind: string;
}

export interface Payment {
  id: ID;
  branchId: ID;
  /** null only for imported payments whose contract was deleted in AppSheet */
  contractId: ID | null;
  date: string;
  year: number;
  month: number;
  amount: number;
  cashType: string | null;
  accountId: ID | null;
  accountantId: ID | null;
  discountTypeId: ID | null;
  discount: number;
  discountStatus: string | null;
  nonCashStatus: string | null;
  comment: string | null;
  createdAt: string;
  createdBy: ID | null;
  updatedAt: string | null;
  updatedBy: ID | null;
}

/** A child who came for a day without a contract and paid for that day. */
export interface DailyPayment {
  id: ID;
  branchId: ID;
  date: string;
  year: number;
  month: number;
  amount: number;
  cashType: string;
  accountId: ID;
  nonCashStatus: string | null;
  comment: string | null;
  nonCashConfirmedBy: string | null;
  createdBy: ID | null;
  createdAt: string;
  updatedAt: string | null;
  updatedBy: ID | null;
}

export interface DiscountType {
  id: ID;
  name: string;
  maxAmount: number;
}

export interface Transfer {
  id: ID;
  date: string;
  cashType: string;
  fromAccountId: ID;
  toAccountId: ID;
  amount: number;
  status: string;
  comment: string | null;
  createdBy: ID | null;
}

export interface ExpenseCategory {
  id: ID;
  name: string;
  kind: string;
  allowedRoles: string[];
}

export interface Expense {
  id: ID;
  /** set on imported history only; new expenses are company-wide */
  branchId: ID | null;
  date: string;
  year: number;
  month: number;
  categoryId: ID | null;
  name: string;
  quantity: number;
  unitPrice: number;
  cashType: string;
  accountId: ID | null;
  comment: string | null;
  createdBy?: ID | null;
}

export interface Creditor {
  id: ID;
  name: string;
  initialBalance: number;
}

export interface CashFlow {
  id: ID;
  date: string;
  creditorId: ID;
  /** positive = repaid (money leaves), negative = borrowed (money comes in) */
  amount: number;
  accountId: ID | null;
  comment: string | null;
}

export interface SalaryAssignment {
  id: ID;
  branchId: ID;
  userId: ID;
  year: number;
  month: number;
  /** imported from AppSheet; null = calculate from salary_rates */
  fixed: number | null;
  teacherKpi: number;
  bonus: number;
  fine: number;
  revenueKpi: number;
  comment?: string | null;
  createdBy?: ID | null;
}

/** Set per person by Bosh menejer. KPI = sum per attended day, Belgilangan = sum per month. */
export interface SalaryRate {
  id: ID;
  /** the person's role when it was set */
  role: string;
  userId: ID;
  kind: string;
  amount: number;
  fromYear: number;
  fromMonth: number;
}

export interface StaffAttendance {
  id: ID;
  groupId: ID;
  userId: ID;
  date: string;
  status: string;
}

export interface SalaryPayment {
  id: ID;
  branchId: ID;
  userId: ID;
  year: number;
  month: number;
  date: string;
  amount: number;
  cashType: string | null;
  accountId: ID | null;
  comment: string | null;
  createdAt?: string;
  createdBy?: ID | null;
}

export interface Attendance {
  id: ID;
  groupId: ID;
  contractId: ID;
  date: string;
  status: string;
  /** Only on the contract page: teacher of the day and who marked it. */
  teacherId?: ID | null;
  createdBy?: ID | null;
  comment?: string | null;
}

export type GradeMark = "Topshirdi" | "Topshirolmadi" | "Kelmadi";

export interface Grade {
  id: ID;
  groupId: ID;
  contractId: ID;
  date: string;
  poem: string | null;
  habit: string | null;
}

export interface CoursePrice {
  id: ID;
  branchId: ID;
  year: number;
  month: number;
  price: number;
}

export interface LessonDays {
  id: ID;
  branchId: ID;
  year: number;
  month: number;
  days: number;
}

export interface TelegramReport {
  weekday: number;
  time: string;
  recipients: string[];
}

/** What a page receives from the server, already limited to the user's role and branches. */
export interface DB {
  branches: Branch[];
  users: User[];
  rooms: Room[];
  groups: Group[];
  students: Student[];
  leads: Lead[];
  leadComments: LeadComment[];
  leadSources: LeadSource[];
  contracts: Contract[];
  charges: Charge[];
  payments: Payment[];
  dailyPayments: DailyPayment[];
  accounts: Account[];
  accountBalances: Record<string, number>;
  discountTypes: DiscountType[];
  transfers: Transfer[];
  expenseCategories: ExpenseCategory[];
  expenses: Expense[];
  creditors: Creditor[];
  cashFlows: CashFlow[];
  salaryAssignments: SalaryAssignment[];
  salaryPayments: SalaryPayment[];
  salaryRates: SalaryRate[];
  attendance: Attendance[];
  staffAttendance: StaffAttendance[];
  grades: Grade[];
  coursePrices: CoursePrice[];
  lessonDays: LessonDays[];
  telegramReport: TelegramReport;
  pendingApprovals: number;
  /** Sozlamalar only: the connected bot and who has linked their Telegram. */
  telegram?: { bot: string | null; linked: ID[] };
  /** Qarzdorlik: every month a contract still owes for (final charge above what was paid for it). */
  monthDebts?: { contractId: ID; year: number; month: number; final: number; paid: number }[];
  /** Notes on debtors (Qarzdorlik page). */
  debtComments?: DebtComment[];
  /** Debt and payment totals per contract, worked out on the server (calc.financeIndex). */
  finance?: Record<ID, ContractFinance>;
}

export interface Session {
  role: Role;
  userId: string;
  branchId: string | "all";
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  value?: T;
}
