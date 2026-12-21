// Who may do what. Client's change list of 2026-11-06, see docs/TZ.md section 13.
import type { CashType, Role } from "./types";

const ADMINS: Role[] = ["Admin", "Administrator"];

/** Only the general manager edits or deletes payments; others just enter them. */
export const canEditPayments = (r: Role) => r === "Bosh menejer";

const CASH_DESK: Role[] = ["Admin", "Bosh menejer", "Filial menejeri", "Administrator+Hisobchi", "Administrator", "Hisobchi"];

/**
 * As in AppSheet: a payment goes into an account, and only that account's
 * responsible people take it. So branch managers take cash into their branch
 * account, and whoever answers for the card account takes card payments.
 */
export function paymentCashTypes(r: Role, userId: string, accounts: { cashType: string; responsibles: string[] }[]): CashType[] {
  if (!CASH_DESK.includes(r)) return [];
  return (["Cash", "Card", "Bank"] as CashType[]).filter((t) => accounts.some((a) => a.cashType === t && a.responsibles.includes(userId)));
}

export const canSeeInternalFlow = (r: Role) => !ADMINS.includes(r);
export const canSeeExternalFlow = (r: Role) => r === "Bosh menejer";

/** The head treasury is the general manager's own: its balance and movements stay hidden from everyone else (the box still shows as a transfer target). */
export const HEAD_ACCOUNTS = ["Bosh hisob", "Kunlik bosh hisob"];
export const canSeeHeadTreasury = (r: Role) => r === "Bosh menejer";
export const canMarkStaff = (r: Role) => r === "Administrator+Hisobchi" || r === "Bosh menejer";
export const canSetSalaryRates = (r: Role) => r === "Bosh menejer";

/** Marking a contract Grant and giving it a standing discount. */
export const canSetContractTerms = (r: Role) => r === "Admin" || r === "Bosh menejer" || r === "Administrator+Hisobchi";
