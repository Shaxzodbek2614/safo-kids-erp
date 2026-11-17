// Loads the AppSheet export into PostgreSQL (docs/TZ.md section 9). It replaces
// everything in the imported tables, so it can run again for the final cut-over.
//   npm run import -- /path/to/Kids.xlsx
import ExcelJS from "exceljs";
import { sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db, schema as s } from "../src/db";
import { LEAD_STATUSES } from "../src/lib/data/types";

const file = process.argv[2];
if (!file) throw new Error("Usage: npm run import -- /path/to/Kids.xlsx");

type Row = Record<string, unknown>;
const report: string[] = [];
const note = (msg: string) => report.push(msg);

function cell(v: unknown): unknown {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.result !== undefined) return cell(o.result);
    if (o.text !== undefined) return cell(o.text);
    return null;
  }
  if (typeof v === "string" && v.trim() === "") return null;
  return v;
}

function read(wb: ExcelJS.Workbook, name: string): Row[] {
  const ws = wb.getWorksheet(name);
  if (!ws) throw new Error(`Missing sheet ${name}`);
  const head: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, n) => (head[n] = String(cell(c.value) ?? "")));
  const out: Row[] = [];
  ws.eachRow({ includeEmpty: false }, (r, n) => {
    if (n === 1) return;
    const o: Row = {};
    let any = false;
    head.forEach((h, i) => {
      if (!h) return;
      const v = cell(r.getCell(i).value);
      o[h] = v;
      if (v !== null) any = true;
    });
    if (any) out.push(o);
  });
  return out;
}

const str = (v: unknown) => (v === null || v === undefined ? null : String(v).trim() || null);
const txt = (v: unknown) => str(v) ?? "";
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const int = (v: unknown) => Math.round(num(v));
const list = (v: unknown) => (str(v) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const phone = (v: unknown) => {
  const d = txt(v).replace(/\.0$/, "").replace(/\D/g, "");
  return d.length >= 9 ? d.slice(-9) : d;
};
const day = (v: unknown) => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(txt(v));
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
};
const time = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 19).replace("T", " ") : null);
const image = (v: unknown) => {
  const p = str(v);
  if (!p || !p.includes("/")) return null;
  return { name: p.split("/").pop()!, url: `/files/${p}`, isImage: true };
};

async function insert(table: PgTable, rows: Row[], conflict = false) {
  for (let i = 0; i < rows.length; i += 500) {
    const q = db.insert(table).values(rows.slice(i, i + 500) as never);
    await (conflict ? q.onConflictDoNothing() : q);
  }
}

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const R = (n: string) => read(wb, n);

  await db.execute(sql`truncate branches, users, sessions, login_attempts, rooms, groups, lead_sources, discount_types, expense_categories,
    course_prices, lesson_days, students, leads, lead_comments, contracts, accounts, charges, payments, transfers, expenses,
    creditors, creditor_comments, cash_flows, salary_rates, salary_assignments, salary_payments, attendance, staff_attendance, grades, audit_log cascade`);

  // Users: created_by holds an email in AppSheet, ids are used here.
  const userRows = R("Users");
  const seenEmail = new Set<string>();
  const byEmail = new Map<string, string>();
  const users = userRows.map((u) => {
    let email = str(u.Email)?.toLowerCase() ?? null;
    if (email && seenEmail.has(email)) {
      note(`Takroriy email olib tashlandi: ${u.FullName}`);
      email = null;
    }
    if (email) {
      seenEmail.add(email);
      byEmail.set(email, String(u.UserID));
    }
    return { id: String(u.UserID), fullName: txt(u.FullName), role: txt(u.RoleID) || "Boshqa", branchIds: list(u.BranchID), phone: phone(u.Phone), email, kpi: num(u.KPI) };
  });
  const who = (v: unknown) => {
    const e = str(v)?.toLowerCase();
    return e ? (byEmail.get(e) ?? str(v)) : null;
  };

  await insert(s.branches, R("Branches").map((b) => ({ id: String(b.BranchID), name: txt(b.Name), accountId: str(b.AccountID), status: txt(b.Status) || "Faol" })));
  await insert(s.users, users);
  await insert(s.rooms, R("Rooms").map((r) => ({ id: String(r.RoomID), branchId: String(r.BranchID), name: txt(r.Name), capacity: int(r.RoomCapacity), status: txt(r.Status) || "Faol" })));
  await insert(
    s.groups,
    R("Groups").map((g) => ({
      id: String(g.GroupID),
      branchId: String(g.BranchID),
      name: txt(g.Nomi),
      number: int(g.GroupNumber),
      teacherId: str(g.TeacherID),
      supporterId: str(g.SupporterID),
      roomId: str(g.RoomID),
      status: txt(g.Status).replace("No faol", "Nofaol") || "Faol",
      comment: str(g.Comment),
      createdAt: time(g.CreatedTime) ?? undefined,
      createdBy: who(g.CreatedBy),
    })),
  );
  await insert(s.leadSources, R("LeadSources").map((x) => ({ id: String(x.SourceID), name: txt(x.Name) })));
  await insert(s.discountTypes, R("DiscountTypes").map((x) => ({ id: String(x.TypeID), name: txt(x.Name), maxAmount: int(x.MaxAmount) })));
  await insert(s.expenseCategories, R("Categories").filter((x) => x.CategoryID).map((x) => ({ id: String(x.CategoryID), name: txt(x.Name), kind: txt(x.Status) || "Xarajat", allowedRoles: list(x.RoleID) })));
  await insert(s.coursePrices, R("CourcePrices").map((x) => ({ id: String(x.PriceID), branchId: String(x.BranchID), year: int(x.Year), month: int(x.Month), price: int(x.Price) })), true);
  await insert(s.lessonDays, R("LessonFrequency").map((x) => ({ id: String(x.FrequenceID), branchId: String(x.BranchID), year: int(x.Year), month: int(x.Month), days: int(x.Frequency) })), true);

  // A few students have no branch of their own; their lead or contract knows it.
  const leadBranch = new Map([...R("Leads"), ...R("Contracts")].map((x) => [String(x.StudentID), str(x.BranchID)]));
  const allStudents: Row[] = R("Students").map((x) => ({ ...x, BranchID: str(x.BranchID) ?? leadBranch.get(String(x.StudentID)) ?? null }));
  const studentRows = allStudents.filter((x) => x.BranchID);
  note(`Talabalar: ${allStudents.length - studentRows.length} ta yozuvda filial yoʻq va lid/shartnomasi ham yoʻq, olinmadi`);
  const studentIds = new Set(studentRows.map((x) => String(x.StudentID)));
  await insert(
    s.students,
    studentRows.map((x) => ({
      id: String(x.StudentID),
      branchId: String(x.BranchID),
      firstName: txt(x.FirstName),
      lastName: txt(x.LastName),
      parentName: txt(x.ParentName),
      gender: str(x.Gender),
      birthDate: day(x.BirthDate),
      phone1: phone(x.Phone1),
      phone2: phone(x.Phone2),
      createdAt: time(x.CreatedTime) ?? undefined,
      createdBy: who(x.CreatedBy),
    })),
  );

  const leadRows = R("Leads");
  const keptLeads = leadRows.filter((l) => studentIds.has(String(l.StudentID)));
  note(`Lidlar: ${leadRows.length - keptLeads.length} ta yozuvning talabasi AppSheet'da oʻchirilgan, olinmadi`);
  await insert(
    s.leads,
    keptLeads.map((l) => ({
      id: String(l.LeadID),
      studentId: String(l.StudentID),
      branchId: String(l.BranchID),
      sourceId: str(l.SourceID),
      status: LEAD_STATUSES[Number(txt(l.Status)[0]) - 1] ?? LEAD_STATUSES[0],
      groupId: str(l.GroupID),
      address: txt(l.Noutbook),
      ageGroup: int(l.AgeGroup),
      fatherName: txt(l.Ota_ona),
      motherName: txt(l.Ona),
      fatherPhone: phone(l.Tel_1),
      motherPhone: phone(l.Tel_ona),
      demoDate: day(l.DemoDate),
      certificate: image(l.Guvohnoma),
      createdAt: time(l.CreatedTime) ?? undefined,
      createdBy: who(l.CreatedBy),
    })),
  );
  const leadIds = new Set(keptLeads.map((l) => String(l.LeadID)));
  await insert(
    s.leadComments,
    R("LeadComments")
      .filter((c) => leadIds.has(String(c.LeadID)))
      .map((c) => ({ id: String(c.CommentID), leadId: String(c.LeadID), text: txt(c.Comment), createdAt: time(c.CreatedTime) ?? undefined, createdBy: who(c.CreatedBy) })),
  );

  const contractRows = R("Contracts");
  const contractIds = new Set(contractRows.map((c) => String(c.ContractID)));
  const branchOf = new Map(contractRows.map((c) => [String(c.ContractID), String(c.BranchID)]));
  await insert(
    s.contracts,
    contractRows.map((c) => {
      const cert = image(c.Guvohnoma);
      return {
        id: String(c.ContractID),
        branchId: String(c.BranchID),
        studentId: String(c.StudentID),
        groupId: str(c.GroupID),
        type: txt(c.ContractType) || "Pullik",
        number: int(c.ContractNumber),
        startDate: day(c.StartDate) ?? day(c.CreatedTime) ?? "2026-01-01",
        endDate: day(c.EndDate),
        stopReason: str(c.StopReason),
        fatherName: txt(c.Ota_ona),
        motherName: txt(c.Ona),
        fatherPhone: phone(c.Tel),
        motherPhone: phone(c.Ona_tel),
        address: txt(c.Manzil),
        hasCertificate: cert !== null,
        certificate: cert,
        comment: str(c.Comment),
        createdAt: time(c.CreatedTime) ?? undefined,
        createdBy: who(c.CreatedBy),
      };
    }),
  );

  await insert(
    s.accounts,
    R("Accounts2")
      .filter((a) => a.Account_ID)
      .map((a) => {
        const t = txt(a.Cash_Type);
        return {
          id: String(a.Account_ID),
          cashType: t,
          name: t === "Card" ? `${txt(a.Card_Type)} / ${txt(a.Card_Number)}` : t === "Bank" ? txt(a.Bank_Account_Number) : txt(a.Cash_Name),
          responsibles: list(a.Responsibles),
          initialBalance: int(a.Initial_Balance),
        };
      }),
  );

  const chargeRows = R("Shartnoma_summalari");
  const keptCharges = chargeRows.filter((c) => contractIds.has(String(c.ContractID)));
  note(`Oylik hisoblanmalar: ${chargeRows.length - keptCharges.length} ta yozuvda shartnoma yoʻq, olinmadi`);
  await insert(
    s.charges,
    keptCharges.map((c) => ({
      id: String(c.Summa_ID),
      contractId: String(c.ContractID),
      branchId: str(c.BranchID) ?? branchOf.get(String(c.ContractID))!,
      year: int(c.Yil),
      month: int(c.Oy),
      basePrice: int(c.Sum),
      discount: int(c.Chegirma),
      discountReason: str(c.Chegirma_sababi),
      discountStatus: str(c.Tasdiq),
      createdAt: time(c.Qoshilgan_vaqt) ?? undefined,
      createdBy: who(c.Qoshdi),
    })),
  );

  const paymentRows = R("Payments");
  const orphanPayments = paymentRows.filter((p) => !contractIds.has(String(p.ContractID)));
  note(`Toʻlovlar: ${orphanPayments.length} tasining shartnomasi oʻchirilgan (${orphanPayments.reduce((n, p) => n + int(p.Summa), 0)} soʻm), shartnomasiz saqlandi`);
  await insert(
    s.payments,
    paymentRows.map((p) => ({
      id: String(p.PaymentID),
      branchId: String(p.BranchID),
      contractId: contractIds.has(String(p.ContractID)) ? String(p.ContractID) : null,
      date: day(p.Date)!,
      year: int(p.Year),
      month: int(p.Month),
      amount: int(p.Summa),
      cashType: str(p.Cash_Type),
      accountId: str(p.Cashbox),
      accountantId: str(p.Accountant),
      teacherId: str(p.Teacher_ID),
      groupId: str(p.Group_ID),
      discountTypeId: str(p.DiscountType),
      discount: int(p.Discount),
      discountStatus: str(p.DiscountConfirmation),
      discountConfirmedBy: str(p.DiscountConfirmedBy),
      nonCashStatus: str(p.NonCashConfirmation),
      nonCashConfirmedBy: str(p.NonCashConfirmedBy),
      comment: str(p.Comments),
      createdAt: time(p.CreatedTime) ?? undefined,
      createdBy: who(p.CreatedBy),
    })),
  );

  await insert(
    s.transfers,
    R("Transactions").map((t) => ({
      id: String(t.TransactionID),
      date: day(t.Date)!,
      cashType: txt(t.PaymentType) || "Cash",
      fromAccountId: String(t.SenderCashbox),
      toAccountId: String(t.RecieverCashbox),
      amount: int(t.Sum),
      status: txt(t.ConfirmationStatus) || "Tasdiqlashga",
      confirmedBy: who(t.ConfirmedBy),
      comment: str(t.Comment),
      createdAt: time(t.CreatedTime) ?? undefined,
      createdBy: who(t.CreatedBy),
    })),
  );

  // Every expense sits on the form's default branch in AppSheet, so it carries no information.
  await insert(
    s.expenses,
    R("Expenses").map((e) => ({
      id: String(e.ExpenseID),
      branchId: null,
      date: day(e.Date)!,
      year: int(e.Year),
      month: int(e.Month),
      categoryId: str(e.CategoryID),
      name: txt(e.Name),
      quantity: num(e.Amount) || 1,
      unitPrice: int(e.Price),
      cashType: txt(e.TypeID) || "Cash",
      accountId: str(e.Cashbox),
      comment: str(e.Comment),
      createdAt: time(e.CreatedDate) ?? undefined,
      createdBy: who(e.CreatedBy),
    })),
  );

  await insert(s.creditors, R("Creditors").map((c) => ({ id: String(c.CreditorID), name: txt(c.Name), initialBalance: int(c.InitialBalance) })));
  await insert(s.creditorComments, R("CommentToCreditors").map((c) => ({ id: String(c.CommentID), creditorId: String(c.CreditorID), text: txt(c.Comment), createdAt: time(c.CreatedTime) ?? undefined, createdBy: who(c.CreatedBy) })));
  await insert(
    s.cashFlows,
    R("CashFlow").map((f) => ({ id: String(f.CashID), date: day(f.Date)!, creditorId: String(f.CreditorID), amount: int(f.Summa), accountId: str(f.Cashbox), comment: str(f.Comment), createdAt: time(f.CreatedTime) ?? undefined, createdBy: who(f.CreatedBy) })),
  );

  await insert(
    s.salaryAssignments,
    R("SalaryAppoinment").map((a) => ({
      id: String(a.SalaryID),
      branchId: String(a.BranchID),
      userId: String(a.UserID),
      year: int(a.Year),
      month: int(a.Month),
      fixed: int(a.Fixed),
      teacherKpi: int(a.TeacherKPI) + int(a.SupporterKPI),
      bonus: int(a.Bonus),
      fine: int(a.Fine),
      revenueKpi: int(a.PaymentTeacherKPI),
      comment: str(a.Comment),
      createdAt: time(a.CreatedTime) ?? undefined,
      createdBy: who(a.CreatedBy),
    })),
  );
  await insert(
    s.salaryPayments,
    R("SalaryGiving").map((p) => ({
      id: String(p.SalaryID),
      branchId: String(p.BranchID),
      userId: String(p.UserID),
      year: int(p.Year),
      month: int(p.Month),
      date: day(p.Date)!,
      amount: int(p.Summa),
      cashType: str(p.CashType),
      accountId: str(p.CashBox),
      comment: str(p.Comment),
      createdAt: time(p.CreatedTime) ?? undefined,
      createdBy: who(p.CreatedBy),
    })),
  );

  // Attendance: drop deleted contracts, keep the last mark of a repeated day.
  const attRows = R("Attendance");
  const att = new Map<string, Row>();
  let attOrphans = 0;
  for (const a of attRows) {
    const contractId = String(a.ContractID);
    if (!contractIds.has(contractId)) {
      attOrphans++;
      continue;
    }
    const date = day(a.Date)!;
    att.set(`${a.GroupID}|${contractId}|${date}`, { id: String(a.AttendanceID), groupId: String(a.GroupID), contractId, date, status: txt(a.Status), teacherId: str(a.TeacherID), comment: str(a.Comment), createdBy: who(a.CreatedBy) });
  }
  note(`Davomat: ${attOrphans} ta yozuv oʻchirilgan shartnomalarga tegishli, ${attRows.length - attOrphans - att.size} ta takroriy yozuv birlashtirildi`);
  await insert(s.attendance, [...att.values()]);

  // Grades: AppSheet writes she'r and odat as separate rows of the same day.
  const gradeRows = R("Grade_inline");
  const gr = new Map<string, Row>();
  for (const g of gradeRows) {
    const contractId = String(g.ContractID);
    if (!contractIds.has(contractId)) continue;
    const date = day(g.Date)!;
    const key = `${g.GroupID}|${contractId}|${date}`;
    const cur = gr.get(key) ?? { id: String(g.GInlineID), groupId: String(g.GroupID), contractId, date, poem: null, habit: null, createdBy: who(g.CreatedBy) };
    cur.poem = str(g.Status) ?? cur.poem;
    cur.habit = str(g.Status_2) ?? cur.habit;
    gr.set(key, cur);
  }
  note(`Baholash: ${gradeRows.length} qator ${gr.size} ta yozuvga birlashtirildi (sheʼr va odat bir kunda alohida qator edi)`);
  await insert(s.grades, [...gr.values()]);

  await db.insert(s.settings).values({ key: "telegramReport", value: { weekday: 5, time: "18:00", recipients: ["Metodist", "Bosh menejer", "Guruh ustozi"] } }).onConflictDoNothing();

  const counts = await db.execute(sql`select 'users' t, count(*) n from users union all select 'students', count(*) from students union all select 'leads', count(*) from leads
    union all select 'contracts', count(*) from contracts union all select 'charges', count(*) from charges union all select 'payments', count(*) from payments
    union all select 'attendance', count(*) from attendance union all select 'grades', count(*) from grades union all select 'expenses', count(*) from expenses
    union all select 'transfers', count(*) from transfers union all select 'salary_payments', count(*) from salary_payments`);
  console.table(counts);
  console.log(report.join("\n"));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
