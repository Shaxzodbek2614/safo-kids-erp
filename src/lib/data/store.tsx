"use client";

// Pages get their data from the server as a prop. Writes go to the server
// actions in src/app/actions.ts and the page data is then refreshed.
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useReducer, useSyncExternalStore, type ReactNode } from "react";
import * as api from "@/app/actions";
import type { ActionResult, Attendance, DB, FileRef, Grade, Role, Session, StaffAttendance, TelegramReport } from "./types";

export interface SessionUserLite {
  id: string;
  fullName: string;
  role: Role;
  branchIds: string[];
}

// ── Branch filter and error banner: per browser, never page data ─────────
type Ui = { branchId: string; error: string | null };
let ui: Ui = { branchId: "all", error: null };
const listeners = new Set<() => void>();
const SERVER_UI: Ui = { branchId: "all", error: null };
function setUi(patch: Partial<Ui>) {
  ui = { ...ui, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useUi = () => useSyncExternalStore(subscribe, () => ui, () => SERVER_UI);
export const setBranch = (branchId: string) => setUi({ branchId });
export const clearError = () => setUi({ error: null });

// ── Page data ────────────────────────────────────────────────────────────
const Ctx = createContext<{ db: DB; user: SessionUserLite } | null>(null);

/** The mounted page, for optimistic marks; set in an effect, so never on the server. */
let live: { db: DB; rerender: () => void; refresh: () => void } | null = null;

export function DbProvider({ data, user, children }: { data: DB; user: SessionUserLite; children: ReactNode }) {
  const router = useRouter();
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    live = { db: data, rerender, refresh: router.refresh };
    return () => {
      live = null;
    };
  }, [data, router]);
  const value = useMemo(() => ({ db: data, user }), [data, user]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDb(): { db: DB; session: Session } {
  const ctx = useContext(Ctx);
  const { branchId } = useUi();
  if (!ctx) throw new Error("useDb outside DbProvider");
  return { db: ctx.db, session: { role: ctx.user.role, userId: ctx.user.id, branchId } };
}

// A page opened before a deploy may call actions the new build no longer
// has; it can only recover by loading again. Anything else thrown here
// (no network, a server crash) used to vanish and leave optimistic marks
// on screen as if saved.
function failed(err: unknown) {
  if (err && typeof err === "object" && "digest" in err && String(err.digest).startsWith("NEXT_")) throw err;
  if (unstable_isUnrecognizedActionError(err)) {
    setUi({ error: "Tizim yangilandi. Sahifa qayta yuklanmoqda — oxirgi oʻzgarishni yana bir bor kiriting." });
    setTimeout(() => location.reload(), 1500);
  } else setUi({ error: "Saqlanmadi. Internet aloqasini tekshirib, qayta urining." });
}

async function run<T>(call: Promise<ActionResult<T>>): Promise<T | undefined> {
  let res: ActionResult<T>;
  try {
    res = await call;
  } catch (err) {
    failed(err);
    live?.refresh();
    return undefined;
  }
  if (!res.ok) setUi({ error: res.error ?? "Xatolik" });
  live?.refresh();
  return res.value;
}

// ── Writes ───────────────────────────────────────────────────────────────
export const addPayment = (p: Parameters<typeof api.addPayment>[0]) => run(api.addPayment(p));
export const updatePayment = (id: string, p: Parameters<typeof api.updatePayment>[1]) => run(api.updatePayment(id, p));
export const deletePayment = (id: string) => run(api.deletePayment(id));
export const confirmPayment = (id: string, what: "discount" | "noncash") => run(api.confirmPayment(id, what));
export const addDailyPayment = (p: Parameters<typeof api.addDailyPayment>[0]) => run(api.addDailyPayment(p));
export const updateDailyPayment = (id: string, p: Parameters<typeof api.updateDailyPayment>[1]) => run(api.updateDailyPayment(id, p));
export const deleteDailyPayment = (id: string) => run(api.deleteDailyPayment(id));
export const confirmDailyPayment = (id: string) => run(api.confirmDailyPayment(id));
export const confirmChargeDiscount = (id: string) => run(api.confirmChargeDiscount(id));
export const addTransfer = (t: Parameters<typeof api.addTransfer>[0]) => run(api.addTransfer(t));
export const confirmTransfer = (id: string) => run(api.confirmTransfer(id));
export const addExpense = (e: Parameters<typeof api.addExpense>[0]) => run(api.addExpense(e));
export const addCashFlow = (c: Parameters<typeof api.addCashFlow>[0]) => run(api.addCashFlow(c));
export const updateCashFlow = (id: string, c: Parameters<typeof api.updateCashFlow>[1]) => run(api.updateCashFlow(id, c));
export const deleteCashFlow = (id: string) => run(api.deleteCashFlow(id));
export const updateExpense = (id: string, e: Parameters<typeof api.updateExpense>[1]) => run(api.updateExpense(id, e));
export const deleteExpense = (id: string) => run(api.deleteExpense(id));
export const addSalaryPayment = (p: Parameters<typeof api.addSalaryPayment>[0]) => run(api.addSalaryPayment(p));
export const updateSalaryPayment = (id: string, p: Parameters<typeof api.updateSalaryPayment>[1]) => run(api.updateSalaryPayment(id, p));
export const deleteSalaryPayment = (id: string) => run(api.deleteSalaryPayment(id));
export const setSalaryBonus = (id: string, bonus: number, comment: string | null) => run(api.setSalaryBonus(id, bonus, comment));
export const setSalaryRate = (p: Parameters<typeof api.setSalaryRate>[0]) => run(api.setSalaryRate(p));
export const updateSalaryRate = (id: string, p: Parameters<typeof api.updateSalaryRate>[1]) => run(api.updateSalaryRate(id, p));
export const deleteSalaryRate = (id: string) => run(api.deleteSalaryRate(id));
export const addLead = (l: Parameters<typeof api.addLead>[0]) => run(api.addLead(l));
export const setLeadStatus = (id: string, status: string, groupId?: string | null) => run(api.setLeadStatus(id, status, groupId));
export const addDebtComment = (contractId: string, text: string) => run(api.addDebtComment(contractId, text));
export const addLeadComment = (leadId: string, text: string) => run(api.addLeadComment(leadId, text));
export const createContractFromLead = (leadId: string, grant = false) => run(api.createContractFromLead(leadId, grant));
export const saveCharge = (p: Parameters<typeof api.saveCharge>[0]) => run(api.saveCharge(p));
export async function contractCharges(contractId: string) {
  try {
    const res = await api.contractCharges(contractId);
    if (!res.ok) setUi({ error: res.error ?? "Xatolik" });
    return res.value ?? [];
  } catch (err) {
    failed(err);
    return [];
  }
}
export const updateContract = (id: string, p: Parameters<typeof api.updateContract>[1]) => run(api.updateContract(id, p));
export const updatePerson = (p: Parameters<typeof api.updatePerson>[0]) => run(api.updatePerson(p));
export const removeUser = (id: string) => run(api.removeUser(id));
export const saveUser = (p: Parameters<typeof api.saveUser>[0]) => run(api.saveUser(p));
export const setCoursePrice = (branchId: string, year: number, month: number, price: number) => run(api.setCoursePrice(branchId, year, month, price));
export const runMonthlyCharges = () => run(api.runMonthlyCharges());
export const saveBranch = (p: Parameters<typeof api.saveBranch>[0]) => run(api.saveBranch(p));
export const saveRoom = (p: Parameters<typeof api.saveRoom>[0]) => run(api.saveRoom(p));
export const saveGroup = (p: Parameters<typeof api.saveGroup>[0]) => run(api.saveGroup(p));
export const saveLeadSource = (p: Parameters<typeof api.saveLeadSource>[0]) => run(api.saveLeadSource(p));
export const saveDiscountType = (p: Parameters<typeof api.saveDiscountType>[0]) => run(api.saveDiscountType(p));
export const saveExpenseCategory = (p: Parameters<typeof api.saveExpenseCategory>[0]) => run(api.saveExpenseCategory(p));
export const setLessonDays = (branchId: string, year: number, month: number, days: number) => run(api.setLessonDays(branchId, year, month, days));
export const requestTelegramTest = () => run(api.requestTelegramTest());
export const setTelegramReport = (value: TelegramReport) => run(api.setTelegramReport(value));

export async function uploadContractCertificate(contractId: string, file: File): Promise<FileRef | undefined> {
  const form = new FormData();
  form.set("file", file);
  return run(api.uploadContractCertificate(contractId, form));
}

export async function uploadLeadCertificate(leadId: string, file: File): Promise<FileRef | undefined> {
  const form = new FormData();
  form.set("file", file);
  return run(api.uploadLeadCertificate(leadId, form));
}

// Marks show at once; a failed save puts the server state back on refresh.
export function markAttendance(groupId: string, contractId: string, date: string, status: "1" | "X" | null) {
  if (live) {
    const xs = live.db.attendance;
    const i = xs.findIndex((a) => a.groupId === groupId && a.contractId === contractId && a.date === date);
    if (status === null) {
      if (i >= 0) xs.splice(i, 1);
    } else if (i >= 0) xs[i] = { ...xs[i], status };
    else xs.push({ id: `tmp-${contractId}-${date}`, groupId, contractId, date, status } satisfies Attendance);
    live.rerender();
  }
  return run(api.markAttendance(groupId, contractId, date, status));
}

export function setAttendanceComment(groupId: string, contractId: string, date: string, comment: string | null) {
  if (live) {
    const a = live.db.attendance.find((x) => x.groupId === groupId && x.contractId === contractId && x.date === date);
    if (a) a.comment = comment;
    live.rerender();
  }
  return run(api.setAttendanceComment(groupId, contractId, date, comment));
}

export function markStaffAttendance(groupId: string, userId: string, date: string, status: "1" | "X" | null) {
  if (live) {
    const xs = live.db.staffAttendance;
    const i = xs.findIndex((a) => a.userId === userId && a.date === date);
    if (status === null) {
      if (i >= 0) xs.splice(i, 1);
    } else if (i >= 0) xs[i] = { ...xs[i], status };
    else xs.push({ id: `tmp-${userId}-${date}`, groupId, userId, date, status } satisfies StaffAttendance);
    live.rerender();
  }
  return run(api.markStaffAttendance(groupId, userId, date, status));
}

export function markGrade(groupId: string, contractId: string, date: string, field: "poem" | "habit", mark: string) {
  let next: string | null = mark;
  if (live) {
    const xs = live.db.grades;
    let g: Grade | undefined = xs.find((x) => x.groupId === groupId && x.contractId === contractId && x.date === date);
    if (!g) {
      g = { id: `tmp-${contractId}-${date}`, groupId, contractId, date, poem: null, habit: null };
      xs.push(g);
    }
    next = g[field] === mark ? null : mark;
    g[field] = next;
    live.rerender();
  }
  return run(api.markGrade(groupId, contractId, date, field, next));
}
