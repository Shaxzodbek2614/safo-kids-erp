"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { addSalaryPayment, deleteSalaryPayment, deleteSalaryRate, setSalaryBonus, setSalaryRate, updateSalaryPayment, useDb } from "@/lib/data/store";
import { canSetSalaryRates } from "@/lib/data/permissions";
import { branchScope, lookups, monthLabel, monthParts, NOW_MONTH, rateFor, RECENT_MONTHS, salaryRows, seesAllBranches } from "@/lib/data/calc";
import { CASH_LABEL, type CashType, type DB, type Role, type SalaryAssignment, type SalaryPayment, type SalaryRate, type User } from "@/lib/data/types";
import { MONTHS, cn, date, money } from "@/lib/format";
import { Avatar, Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, Stat, Table, Tabs, Td, Textarea, Th } from "@/components/ui";
import { ReportButton } from "@/components/excel-button";

type Row = ReturnType<typeof salaryRows>[number];

const PAYROLL_ROLES: Role[] = ["Ustoz", "Yordamchi", "Ustoz+Yordamchi", "Bosh menejer", "Administrator+Hisobchi", "Administrator", "Metodist", "Ingliz tili", "Mental", "Taʼminotchi", "SMM menejer", "Mobilograf", "Boshqa"];

export default function SalaryPage() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const [tab, setTab] = useState<"list" | "history" | "rates">("list");
  const [at, setAt] = useState(NOW_MONTH);
  const { year, month } = monthParts(at);
  const [paying, setPaying] = useState<Row | null>(null);
  const rows = salaryRows(db, year, month, scope).sort((a, b) => b.balance - a.balance);
  const sum = (k: "total" | "given" | "balance") => rows.reduce((s, r) => s + r[k], 0);
  const showRates = canSetSalaryRates(session.role);

  return (
    <>
      <PageHeader title="Oyliklar" subtitle="Hisoblangan va berilgan oyliklar, xodimlar balansi" actions={tab === "list" && <ReportButton name="oyliklar" year={year} month={month} />} />
      <Tabs
        className="mb-4 w-fit max-w-full"
        value={tab}
        onChange={setTab}
        items={[
          { value: "list", label: "Oyliklar" },
          { value: "history", label: "Oylik tarixi" },
          ...(showRates ? [{ value: "rates" as const, label: "KPI va oylik belgilash" }] : []),
        ]}
      />

      {tab === "rates" && showRates ? (
        <Rates />
      ) : tab === "history" ? (
        <History />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Stat label="Hisoblangan" value={money(sum("total"))} hint={`${rows.length} ta xodim`} />
            <Stat label="Berildi" value={money(sum("given"))} />
            <Stat label="Berilishi kerak" value={<span className={sum("balance") > 0 ? "text-danger" : ""}>{money(sum("balance"))}</span>} />
          </div>
          <Card>
            <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
              <label htmlFor="sm" className="sr-only">
                Oy
              </label>
              <MonthSelect id="sm" value={at} onChange={setAt} />
              <p className="text-[13px] text-muted">KPI: davomatda “Keldi” belgilangan kunlar × kunlik summa</p>
            </div>
            <Table>
              <thead>
                <tr>
                  <Th>Xodim</Th>
                  <Th right>Belgilangan</Th>
                  <Th right>KPI</Th>
                  <Th right>Bonus</Th>
                  <Th right>Jarima</Th>
                  <Th right>Jami</Th>
                  <Th right>Avvalgi oydan</Th>
                  <Th right>Berildi</Th>
                  <Th right>Balans</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2">
                    <Td>
                      <div className="flex items-center gap-3">
                        <Avatar name={r.user.fullName} className="size-8 text-xs" />
                        <div>
                          <p className="font-semibold">{r.user.fullName}</p>
                          <p className="text-xs text-muted">{r.user.role}</p>
                        </div>
                      </div>
                    </Td>
                    <Td right>{r.fixed ? money(r.fixed) : "—"}</Td>
                    <Td right>
                      {r.rate?.kind === "KPI" ? (
                        <>
                          {money(r.kpi)}
                          <span className="block text-xs text-muted">{r.present} kun</span>
                        </>
                      ) : r.revenueKpi ? (
                        money(r.revenueKpi)
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td right>{r.bonus ? money(r.bonus) : "—"}</Td>
                    <Td right className={r.fine ? "text-danger" : ""}>
                      {r.fine ? `−${money(r.fine)}` : "—"}
                    </Td>
                    <Td right className="font-semibold">
                      {money(r.total)}
                    </Td>
                    <Td right className="text-muted">
                      {money(r.prev)}
                    </Td>
                    <Td right>{money(r.given)}</Td>
                    <Td right className={cn("font-bold", r.balance > 0 ? "text-danger" : "text-success")}>
                      {money(r.balance)}
                    </Td>
                    <Td className="text-right">
                      <Button size="sm" variant="secondary" onClick={() => setPaying(r)}>
                        Berish
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}
      {paying && <PaySalary key={paying.id} row={paying} onClose={() => setPaying(null)} />}
    </>
  );
}

function MonthSelect({ id, value, onChange }: { id: string; value: number; onChange: (t: number) => void }) {
  return (
    <Select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-44">
      {RECENT_MONTHS.map((t) => (
        <option key={t} value={t}>
          {monthLabel(t)}
        </option>
      ))}
    </Select>
  );
}

const per = (r: Pick<SalaryRate, "kind">) => (r.kind === "KPI" ? "/ kun" : "/ oy");
const startOf = (r: SalaryRate) => r.fromYear * 12 + r.fromMonth - 1;

/** What a person is paid by in a month: the amount brought from AppSheet if there is one, else their rate. */
function payIn(db: DB, userId: string, t: number) {
  const { year, month } = monthParts(t);
  const imported = db.salaryAssignments.filter((a) => a.userId === userId && a.year === year && a.month === month && a.fixed !== null);
  const rate = rateFor(db, { id: userId }, year, month);
  if (imported.length) return { kind: "Belgilangan" as const, amount: imported.reduce((s, a) => s + a.fixed!, 0), rate: null };
  return rate && { kind: rate.kind, amount: rate.amount, rate };
}

/** Each person's pay in the chosen month, set one by one. */
function Rates() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const [at, setAt] = useState(NOW_MONTH);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [setting, setSetting] = useState<User | null>(null);
  const staff = db.users
    .filter((u) => u.active && PAYROLL_ROLES.includes(u.role) && (!u.branchIds.length || u.branchIds.some((b) => scope.includes(b))))
    .sort((a, b) => PAYROLL_ROLES.indexOf(a.role) - PAYROLL_ROLES.indexOf(b.role) || a.fullName.localeCompare(b.fullName));
  const roles = PAYROLL_ROLES.filter((r) => staff.some((u) => u.role === r));
  const shown = staff.filter((u) => (!role || u.role === role) && (!q || u.fullName.toLowerCase().includes(q.trim().toLowerCase())));
  const without = staff.filter((u) => !payIn(db, u.id, at)).length;

  return (
    <div className="flex flex-col gap-6">
      <Card className="min-w-0">
        <CardHeader title={`Xodimlar oyligi — ${monthLabel(at)}`} subtitle={without ? `${without} ta xodimga bu oy uchun narx belgilanmagan — ular oyliklar roʻyxatida chiqmaydi.` : "Hamma xodimga narx belgilangan."} />
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <label htmlFor="rm" className="sr-only">
            Qaysi oy
          </label>
          <MonthSelect id="rm" value={at} onChange={setAt} />
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <SearchInput value={q} onChange={setQ} placeholder="Xodim ismi" />
          </div>
          <Select aria-label="Lavozim" value={role} onChange={(e) => setRole(e.target.value)} className="sm:w-56">
            <option value="">Barcha lavozimlar</option>
            {roles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </div>
        {shown.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Xodim</Th>
                <Th>Turi</Th>
                <Th right>Narx</Th>
                <Th>Amal qiladi</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {shown.map((u) => {
                const pay = payIn(db, u.id, at);
                return (
                  <tr key={u.id}>
                    <Td>
                      <span className="font-semibold">{u.fullName}</span>
                      <span className="block text-xs text-muted">{u.role}</span>
                    </Td>
                    <Td>{pay ? <Badge tone={pay.kind === "KPI" ? "primary" : "neutral"}>{pay.kind}</Badge> : "—"}</Td>
                    <Td right className="font-semibold">
                      {pay ? money(pay.amount) : <span className="font-normal text-danger">belgilanmagan</span>}
                      {pay && <span className="ml-1 text-xs font-normal text-muted">{per(pay)}</span>}
                    </Td>
                    <Td className="text-muted">{!pay ? "—" : pay.rate ? `${monthLabel(startOf(pay.rate))} dan` : "Shu oy (AppSheetʼdan)"}</Td>
                    <Td right>
                      <Button variant="secondary" onClick={() => setSetting(u)}>
                        <Pencil size={15} aria-hidden="true" />
                        {pay ? "Tahrirlash" : "Belgilash"}
                      </Button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <Empty title="Xodim topilmadi" />
        )}
      </Card>
      {setting && <RateForm key={`${setting.id}-${at}`} user={setting} at={at} onClose={() => setSetting(null)} />}
    </div>
  );
}

/** Sets a person's pay for a period: from a month up to another, or with no end. `at` is the month it was opened from. */
function RateForm({ user, at, onClose }: { user: User; at: number; onClose: () => void }) {
  const { db } = useDb();
  const now = payIn(db, user.id, at);
  const rate = now?.rate ?? null;
  const [kind, setKind] = useState<SalaryRate["kind"]>(now?.kind ?? "Belgilangan");
  const [amount, setAmount] = useState(now ? String(now.amount) : "");
  // Opened from a past month, only that month changes unless the manager widens it.
  const [from, setFrom] = useState(at === NOW_MONTH && rate ? Math.max(startOf(rate), RECENT_MONTHS[0]) : at);
  const [to, setTo] = useState<number | null>(at === NOW_MONTH ? null : at);
  const end = to ?? NOW_MONTH;
  const span = RECENT_MONTHS.filter((t) => t >= from && t <= end);
  // Months of the period that are paid differently now.
  const replaced = span
    .map((t) => ({ t, pay: payIn(db, user.id, t) }))
    .filter((x) => x.pay && (x.pay.kind !== kind || x.pay.amount !== Number(amount)));
  const firstDay = db.staffAttendance.reduce((m, a) => (a.date < m ? a.date : m), "9999-12");
  const noDays = kind === "KPI" ? span.filter((t) => `${monthParts(t).year}-${String(monthParts(t).month).padStart(2, "0")}` < firstDay.slice(0, 7)) : [];
  const same = now !== null && replaced.length === 0 && span.every((t) => payIn(db, user.id, t)) && (to !== null || (rate !== null && !db.salaryRates.some((r) => r.userId === user.id && startOf(r) > NOW_MONTH)));
  const ok = Number(amount) > 0 && !same;
  const save = () => {
    if (!ok) return;
    const a = monthParts(from);
    const b = to === null ? null : monthParts(to);
    setSalaryRate({ userId: user.id, kind, amount: Number(amount), fromYear: a.year, fromMonth: a.month, toYear: b?.year ?? null, toMonth: b?.month ?? null });
    onClose();
  };
  const start = rate && startOf(rate);
  const before = start !== null && start > 0 ? rateFor(db, user, monthParts(start - 1).year, monthParts(start - 1).month) : null;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Oylik belgilash — ${user.fullName}`}
      footer={
        <>
          {rate && (
            <DeleteButton
              onDelete={() => {
                deleteSalaryRate(rate.id);
                onClose();
              }}
            />
          )}
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={!ok} onClick={save}>
            Saqlash
          </Button>
        </>
      }
    >
      <p className="mb-4 rounded-lg bg-surface-2 px-3 py-2 text-sm">
        {user.role} · {monthLabel(at)}: {now ? <><b className="num">{money(now.amount)}</b> {per(now)}{start !== null && `, ${monthLabel(start)} dan`}</> : "belgilanmagan"}
      </p>
      <form
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Turi" hint={kind === "KPI" ? "Kelgan har bir kun uchun" : "Har oy toʻliq"}>
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as SalaryRate["kind"])}>
              <option value="Belgilangan">Belgilangan (oyiga)</option>
              <option value="KPI">KPI (kuniga)</option>
            </Select>
          )}
        </Field>
        <Field label="Narx (soʻm)">{(id) => <Input id={id} inputMode="numeric" autoFocus value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Qaysi oydan">
          {(id) => (
            <Select
              id={id}
              value={from}
              onChange={(e) => {
                const t = Number(e.target.value);
                setFrom(t);
                if (to !== null && to < t) setTo(t);
              }}
            >
              {RECENT_MONTHS.map((t) => (
                <option key={t} value={t}>
                  {monthLabel(t)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Qaysi oygacha">
          {(id) => (
            <Select id={id} value={to ?? ""} onChange={(e) => setTo(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Muddatsiz (keyingi oylarga ham)</option>
              {RECENT_MONTHS.filter((t) => t >= from).map((t) => (
                <option key={t} value={t}>
                  {monthLabel(t)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <p className="text-xs text-muted sm:col-span-2">
          {to === null ? `${monthLabel(from)} va undan keyingi oyliklar shu narxda hisoblanadi, oldingi oylar oʻzgarmaydi.` : `Faqat ${from === to ? monthLabel(from) : `${monthLabel(from)} — ${monthLabel(to)}`} shu narxda hisoblanadi, boshqa oylar oʻzgarmaydi.`}
        </p>
        {Number(amount) > 0 && (replaced.length > 0 || noDays.length > 0) && (
          <ul className="flex list-disc flex-col gap-1 rounded-lg bg-warning-soft px-3 py-2 pl-7 text-xs text-warning sm:col-span-2">
            {replaced.length > 0 && <li>Hozirgi oylik oʻrniga yoziladi: {replaced.map((x) => `${monthLabel(x.t)} — ${money(x.pay!.amount)} ${per(x.pay!)}`).join("; ")}. Xodimning balansi ham oʻzgaradi.</li>}
            {noDays.length > 0 && <li>{noDays.map(monthLabel).join(", ")} uchun xodimlar davomati yoʻq, KPI 0 chiqadi. Bu oylarga “Belgilangan” tanlang.</li>}
          </ul>
        )}
      </form>
      {rate && start !== null && (
        <p className="mt-4 text-xs text-muted">
          Oʻchirilsa, {monthLabel(start)} dan boshlab {before ? `oldingi narx amal qiladi: ${money(before.amount)} ${per(before)}` : "bu narx bekor boʻladi va xodim oyliklar roʻyxatida chiqmaydi"}.
        </p>
      )}
    </Modal>
  );
}

type HistoryLine = { kind: "pay"; p: SalaryPayment } | { kind: "bonus"; a: SalaryAssignment };

/** Every salary payment and bonus, newest first, to fix one entered by mistake. */
function History() {
  const { db, session } = useDb();
  const L = lookups(db);
  const scope = branchScope(db, session);
  const top = seesAllBranches(session);
  const [at, setAt] = useState(NOW_MONTH);
  const { year, month } = monthParts(at);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<HistoryLine | null>(null);
  const name = (id: string) => L.user.get(id)?.fullName ?? "—";
  const match = (userId: string) => !q || name(userId).toLowerCase().includes(q.toLowerCase());
  const lines: HistoryLine[] = [
    ...db.salaryPayments.filter((p) => scope.includes(p.branchId) && p.year === year && p.month === month && match(p.userId)).map((p) => ({ kind: "pay" as const, p })),
    // Bonuses given here (imported AppSheet months keep theirs as they were).
    ...db.salaryAssignments.filter((a) => a.bonus > 0 && a.createdBy && scope.includes(a.branchId) && a.year === year && a.month === month && match(a.userId)).map((a) => ({ kind: "bonus" as const, a })),
  ].sort((x, y) => (y.kind === "pay" ? y.p.date : "9999").localeCompare(x.kind === "pay" ? x.p.date : "9999"));
  const canFix = (l: HistoryLine) => (l.kind === "bonus" ? top : top || l.p.createdBy === session.userId);
  const total = lines.reduce((s, l) => s + (l.kind === "pay" ? l.p.amount : 0), 0);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <label htmlFor="hm" className="sr-only">
          Qaysi oy uchun
        </label>
        <MonthSelect id="hm" value={at} onChange={setAt} />
        <SearchInput value={q} onChange={setQ} placeholder="Xodim ismi" />
        <p className="ml-auto text-sm">
          Berilgan: <b className="num">{money(total)}</b> soʻm
        </p>
      </div>
      {lines.length === 0 ? (
        <Empty title="Bu oy uchun oylik berilmagan" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Sana</Th>
              <Th>Xodim</Th>
              <Th>Turi</Th>
              <Th right>Summa</Th>
              <Th>Hisob</Th>
              <Th>Izoh</Th>
              <Th>Kiritdi</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const userId = l.kind === "pay" ? l.p.userId : l.a.userId;
              return (
                <tr key={l.kind === "pay" ? l.p.id : l.a.id} className="hover:bg-surface-2">
                  <Td className="text-muted">{l.kind === "pay" ? date(l.p.date) : "—"}</Td>
                  <Td>
                    <p className="font-semibold">{name(userId)}</p>
                    <p className="text-xs text-muted">{L.user.get(userId)?.role}</p>
                  </Td>
                  <Td>{l.kind === "pay" ? <Badge tone="neutral">Oylik</Badge> : <Badge tone="success">Bonus</Badge>}</Td>
                  <Td right className="font-semibold">
                    {money(l.kind === "pay" ? l.p.amount : l.a.bonus)}
                  </Td>
                  <Td className="text-muted">{l.kind === "pay" ? L.account.get(l.p.accountId ?? "")?.name ?? "—" : "Oylikka qoʻshilgan"}</Td>
                  <Td className="max-w-56 text-muted">
                    <span className="line-clamp-2">{(l.kind === "pay" ? l.p.comment : l.a.comment) || "—"}</span>
                  </Td>
                  <Td className="text-muted">{name((l.kind === "pay" ? l.p.createdBy : l.a.createdBy) ?? "")}</Td>
                  <Td className="text-right">
                    {canFix(l) && (
                      <button
                        type="button"
                        onClick={() => setOpen(l)}
                        aria-label={`${name(userId)} — tahrirlash`}
                        title="Tahrirlash"
                        className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary"
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      {open?.kind === "pay" && <EditSalaryPayment key={open.p.id} p={open.p} onClose={() => setOpen(null)} />}
      {open?.kind === "bonus" && <EditBonus key={open.a.id} a={open.a} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function DeleteButton({ onDelete }: { onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <Button variant="danger" className="mr-auto" onClick={onDelete}>
      Ha, oʻchirilsin
    </Button>
  ) : (
    <Button variant="secondary" className="mr-auto text-danger" onClick={() => setSure(true)}>
      Oʻchirish
    </Button>
  );
}

function EditSalaryPayment({ p, onClose }: { p: SalaryPayment; onClose: () => void }) {
  const { db } = useDb();
  const L = lookups(db);
  const [amount, setAmount] = useState(String(p.amount));
  const [accountId, setAccountId] = useState(p.accountId ?? db.accounts[0]?.id ?? "");
  const [month, setMonth] = useState(p.month);
  const [comment, setComment] = useState(p.comment ?? "");
  return (
    <Modal
      open
      onClose={onClose}
      title={`Oylikni tahrirlash — ${L.user.get(p.userId)?.fullName ?? ""}`}
      footer={
        <>
          <DeleteButton
            onDelete={() => {
              deleteSalaryPayment(p.id);
              onClose();
            }}
          />
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!Number(amount) || !accountId}
            onClick={() => {
              updateSalaryPayment(p.id, { amount: Number(amount), accountId, year: p.year, month, comment: comment.trim() || null });
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <p className="mb-4 rounded-lg bg-surface-2 px-3 py-2 text-sm">Berilgan sana: {date(p.date)}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Summa (soʻm)">{(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Qaysi oy uchun">
          {(id) => (
            <Select id={id} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m} {p.year}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Hisob" className="sm:col-span-2">
          {(id) => (
            <Select id={id} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {db.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({CASH_LABEL[a.cashType as CashType] ?? a.cashType})
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Izoh" className="sm:col-span-2">
          {(id) => <Textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  );
}

function EditBonus({ a, onClose }: { a: SalaryAssignment; onClose: () => void }) {
  const { db } = useDb();
  const L = lookups(db);
  const [bonus, setBonus] = useState(String(a.bonus));
  const [comment, setComment] = useState(a.comment ?? "");
  return (
    <Modal
      open
      onClose={onClose}
      title={`Bonusni tahrirlash — ${L.user.get(a.userId)?.fullName ?? ""}`}
      footer={
        <>
          <DeleteButton
            onDelete={() => {
              setSalaryBonus(a.id, 0, comment.trim() || null);
              onClose();
            }}
          />
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!Number(bonus)}
            onClick={() => {
              setSalaryBonus(a.id, Number(bonus), comment.trim() || null);
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <p className="mb-4 rounded-lg bg-surface-2 px-3 py-2 text-sm">
        {MONTHS[a.month - 1]} {a.year} oyligiga qoʻshilgan bonus. Oʻzgartirilsa, xodimning oylik balansi ham oʻzgaradi.
      </p>
      <div className="grid grid-cols-1 gap-4">
        <Field label="Bonus (soʻm)">{(id) => <Input id={id} inputMode="numeric" value={bonus} onChange={(e) => setBonus(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Izoh">{(id) => <Textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>
      </div>
    </Modal>
  );
}

function PaySalary({ row, onClose }: { row: Row; onClose: () => void }) {
  const { db, session } = useDb();
  // Bonus: extra pay outside KPI, given by Admin or Bosh menejer only.
  const canBonus = seesAllBranches(session);
  const [bonus, setBonus] = useState("");
  const [bonusReason, setBonusReason] = useState("");
  // For now the cashier types the exact sum handed over; the KPI balance is only shown as a guide.
  const [amount, setAmount] = useState("");
  const [cashType, setCashType] = useState<CashType>("Cash");
  const [accountId, setAccountId] = useState("");
  const [comment, setComment] = useState("");
  const accounts = db.accounts.filter((a) => a.cashType === cashType);
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const extra = Number(bonus) || 0;
  const pay = amount;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Oylik berish — ${row.user.fullName}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={(!Number(pay) && !extra) || !account}
            onClick={() => {
              addSalaryPayment({
                branchId: row.branchId,
                userId: row.userId,
                year: row.year,
                month: row.month,
                amount: Number(pay) || 0,
                accountId: account.id,
                comment: comment || null,
                bonus: extra || undefined,
                bonusReason: bonusReason.trim() || null,
              });
              onClose();
            }}
          >
            {Number(pay) ? `${money(Number(pay))} soʻm berildi` : "Bonusni yozish"}
          </Button>
        </>
      }
    >
      <p className="mb-4 rounded-lg bg-surface-2 px-3 py-2 text-sm">
        {MONTHS[row.month - 1]} {row.year}: jami <b className="num">{money(row.total)}</b>, berilgan <b className="num">{money(row.given)}</b>, qoldiq{" "}
        <b className="num text-danger">{money(row.balance)}</b>
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {canBonus && (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-border p-4 sm:col-span-2 sm:grid-cols-2">
            <Field label="Bonus (soʻm)" hint="KPI dan tashqari qoʻshimcha toʻlov, shu oy oyligiga qoʻshiladi">
              {(id) => <Input id={id} inputMode="numeric" value={bonus} onChange={(e) => setBonus(e.target.value.replace(/\D/g, ""))} placeholder="0" />}
            </Field>
            <Field label="Bonus sababi">{(id) => <Input id={id} value={bonusReason} onChange={(e) => setBonusReason(e.target.value)} placeholder="Masalan, bayram tadbiri uchun" />}</Field>
            {extra > 0 && (
              <p className="text-sm sm:col-span-2">
                Qoldiq <b className="num">{money(row.balance)}</b> + bonus <b className="num">{money(extra)}</b> = <b className="num">{money(row.balance + extra)}</b>
              </p>
            )}
          </div>
        )}
        <Field label="Beriladigan summa (soʻm)" className="sm:col-span-2" hint={canBonus ? "Qoʻlga berilgan aniq summani yozing. Bonusni hozir bermasangiz, boʻsh qoldiring — u oylik balansiga yoziladi" : "Qoʻlga berilgan aniq summani yozing"}>
          {(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} placeholder="Masalan, 2 500 000" autoFocus />}
        </Field>
        <Field label="Pul shakli">
          {(id) => (
            <Select id={id} value={cashType} onChange={(e) => setCashType(e.target.value as CashType)}>
              {(["Cash", "Card"] as CashType[]).map((t) => (
                <option key={t} value={t}>
                  {CASH_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Hisob">
          {(id) => (
            <Select id={id} value={account?.id ?? ""} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Izoh" className="sm:col-span-2">
          {(id) => <Textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  );
}
