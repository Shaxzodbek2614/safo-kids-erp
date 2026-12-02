"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { addSalaryPayment, deleteSalaryPayment, deleteSalaryRate, setSalaryBonus, setSalaryRate, updateSalaryPayment, updateSalaryRate, useDb } from "@/lib/data/store";
import { canSetSalaryRates } from "@/lib/data/permissions";
import { branchScope, lookups, rateFor, salaryRows, seesAllBranches, THIS_MONTH, THIS_YEAR } from "@/lib/data/calc";
import { CASH_LABEL, type CashType, type Role, type SalaryAssignment, type SalaryPayment, type SalaryRate, type User } from "@/lib/data/types";
import { MONTHS, cn, date, money } from "@/lib/format";
import { Avatar, Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, Stat, Table, Tabs, Td, Textarea, Th } from "@/components/ui";

type Row = ReturnType<typeof salaryRows>[number];

const PAYROLL_ROLES: Role[] = ["Ustoz", "Yordamchi", "Ustoz+Yordamchi", "Bosh menejer", "Administrator+Hisobchi", "Administrator", "Metodist", "Ingliz tili", "Mental", "Taʼminotchi", "SMM menejer", "Mobilograf", "Boshqa"];

export default function SalaryPage() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const [tab, setTab] = useState<"list" | "history" | "rates">("list");
  const [month, setMonth] = useState(THIS_MONTH);
  const [paying, setPaying] = useState<Row | null>(null);
  const rows = salaryRows(db, THIS_YEAR, month, scope).sort((a, b) => b.balance - a.balance);
  const sum = (k: "total" | "given" | "balance") => rows.reduce((s, r) => s + r[k], 0);
  const showRates = canSetSalaryRates(session.role);

  return (
    <>
      <PageHeader title="Oyliklar" subtitle="Hisoblangan va berilgan oyliklar, xodimlar balansi" />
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
              <Select id="sm" value={month} onChange={(e) => setMonth(Number(e.target.value))} className="w-44">
                {MONTHS.slice(0, THIS_MONTH).map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m} {THIS_YEAR}
                  </option>
                ))}
              </Select>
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

const per = (r: SalaryRate) => (r.kind === "KPI" ? "/ kun" : "/ oy");

/** Each person's pay, set one by one. */
function Rates() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [setting, setSetting] = useState<User | null>(null);
  const [editing, setEditing] = useState<SalaryRate | null>(null);
  const staff = db.users
    .filter((u) => u.active && PAYROLL_ROLES.includes(u.role) && (!u.branchIds.length || u.branchIds.some((b) => scope.includes(b))))
    .sort((a, b) => PAYROLL_ROLES.indexOf(a.role) - PAYROLL_ROLES.indexOf(b.role) || a.fullName.localeCompare(b.fullName));
  const roles = PAYROLL_ROLES.filter((r) => staff.some((u) => u.role === r));
  const shown = staff.filter((u) => (!role || u.role === role) && (!q || u.fullName.toLowerCase().includes(q.trim().toLowerCase())));
  const without = staff.filter((u) => !rateFor(db, u, THIS_YEAR, THIS_MONTH)).length;

  return (
    <div className="flex flex-col gap-6">
      <Card className="min-w-0">
        <CardHeader title="Xodimlar oyligi" subtitle={`${without ? `${without} ta xodimga narx belgilanmagan — ular oyliklar roʻyxatida chiqmaydi.` : "Hamma xodimga narx belgilangan."}`} />
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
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
                const rate = rateFor(db, u, THIS_YEAR, THIS_MONTH);
                return (
                  <tr key={u.id}>
                    <Td>
                      <span className="font-semibold">{u.fullName}</span>
                      <span className="block text-xs text-muted">{u.role}</span>
                    </Td>
                    <Td>{rate ? <Badge tone={rate.kind === "KPI" ? "primary" : "neutral"}>{rate.kind}</Badge> : "—"}</Td>
                    <Td right className="font-semibold">
                      {rate ? money(rate.amount) : <span className="font-normal text-danger">belgilanmagan</span>}
                      {rate && <span className="ml-1 text-xs font-normal text-muted">{per(rate)}</span>}
                    </Td>
                    <Td className="text-muted">{rate ? `${MONTHS[rate.fromMonth - 1]} ${rate.fromYear} dan` : "—"}</Td>
                    <Td right>
                      <Button variant="secondary" onClick={() => (rate ? setEditing(rate) : setSetting(u))}>
                        <Pencil size={15} aria-hidden="true" />
                        {rate ? "Tahrirlash" : "Belgilash"}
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
      {setting && <SetPersonRate key={setting.id} user={setting} onClose={() => setSetting(null)} />}
      {editing && <EditRate key={editing.id} rate={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** A first rate of a person's own, from this month on. */
function SetPersonRate({ user, onClose }: { user: User; onClose: () => void }) {
  const [kind, setKind] = useState<SalaryRate["kind"]>("Belgilangan");
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(NOW);
  const save = () => {
    if (!Number(amount)) return;
    setSalaryRate({ userId: user.id, kind, amount: Number(amount), ...monthOf(from) });
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Oylik belgilash — ${user.fullName}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={!Number(amount)} onClick={save}>
            Saqlash
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">{user.role}</p>
      <form
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Turi" hint={kind === "KPI" ? "Kelgan har bir kun uchun" : "Har oy toʻliq"}>
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="Belgilangan">Belgilangan (oyiga)</option>
              <option value="KPI">KPI (kuniga)</option>
            </Select>
          )}
        </Field>
        <Field label="Narx (soʻm)">{(id) => <Input id={id} inputMode="numeric" autoFocus value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}</Field>
        <FromMonth userId={user.id} value={from} onChange={setFrom} />
      </form>
    </Modal>
  );
}

/** Months a rate can start from: this one and the eleven before it. Counted as year * 12 + month - 1. */
const NOW = THIS_YEAR * 12 + THIS_MONTH - 1;
const RATE_MONTHS = Array.from({ length: 12 }, (_, i) => NOW - i);
const monthLabel = (t: number) => `${MONTHS[t % 12]} ${Math.floor(t / 12)}`;
const monthOf = (t: number) => ({ fromYear: Math.floor(t / 12), fromMonth: (t % 12) + 1 });

/** The month a rate starts from, with what choosing it changes for this person. */
function FromMonth({ userId, value, onChange, self }: { userId: string; value: number; onChange: (t: number) => void; self?: string }) {
  const { db } = useDb();
  const at = (y: number, m: number) => y * 12 + m - 1;
  // Months brought over from AppSheet keep their own amounts.
  const imported = [...new Set(db.salaryAssignments.filter((a) => a.userId === userId && a.fixed !== null && at(a.year, a.month) >= value).map((a) => at(a.year, a.month)))].sort((a, b) => a - b);
  const replaced = db.salaryRates.filter((r) => r.id !== self && r.userId === userId && at(r.fromYear, r.fromMonth) >= value);
  return (
    <Field label="Qaysi oydan" className="sm:col-span-2" hint={`${monthLabel(value)} va undan keyingi oyliklar shu narxda hisoblanadi, oldingi oylar oʻzgarmaydi`}>
      {(id) => (
        <>
          <Select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>
            {RATE_MONTHS.map((t) => (
              <option key={t} value={t}>
                {monthLabel(t)}
              </option>
            ))}
          </Select>
          {(imported.length > 0 || replaced.length > 0) && (
            <ul className="mt-2 flex list-disc flex-col gap-1 rounded-lg bg-warning-soft px-3 py-2 pl-7 text-xs text-warning">
              {replaced.length > 0 && <li>Shu oydan keyin kiritilgan narx{replaced.length > 1 ? "lar" : ""} ({replaced.map((r) => `${money(r.amount)} ${per(r)}, ${MONTHS[r.fromMonth - 1]} dan`).join("; ")}) oʻrniga shu narx yoziladi.</li>}
              {imported.length > 0 && <li>{imported.map(monthLabel).join(", ")} oyligi AppSheetʼdan koʻchirilgan, u oylarga narx taʼsir qilmaydi.</li>}
            </ul>
          )}
        </>
      )}
    </Field>
  );
}

/** Changes or removes a person's rate, from a month the manager picks. */
function EditRate({ rate, onClose }: { rate: SalaryRate; onClose: () => void }) {
  const { db } = useDb();
  const start = rate.fromYear * 12 + rate.fromMonth - 1;
  const label = monthLabel;
  const [kind, setKind] = useState(rate.kind);
  const [amount, setAmount] = useState(String(rate.amount));
  const [from, setFrom] = useState(Math.min(start, NOW));
  const same = kind === rate.kind && Number(amount) === rate.amount && from === start;
  const person = db.users.find((u) => u.id === rate.userId);
  // What applies again if this rate is deleted: the person's rate for the month before.
  const before = start % 12 ? rateFor(db, { id: rate.userId }, Math.floor(start / 12), start % 12) : rateFor(db, { id: rate.userId }, Math.floor(start / 12) - 1, 12);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Narxni tahrirlash — ${person?.fullName ?? rate.role}`}
      footer={
        <>
          <DeleteButton
            onDelete={() => {
              deleteSalaryRate(rate.id);
              onClose();
            }}
          />
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!Number(amount) || same}
            onClick={() => {
              updateSalaryRate(rate.id, { kind, amount: Number(amount), ...monthOf(from) });
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <p className="mb-4 rounded-lg bg-surface-2 px-3 py-2 text-sm">
        Hozirgi: <b className="num">{money(rate.amount)}</b> {rate.kind === "KPI" ? "/ kun" : "/ oy"}, {label(start)} dan
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Turi">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="KPI">KPI (kuniga)</option>
              <option value="Belgilangan">Belgilangan (oyiga)</option>
            </Select>
          )}
        </Field>
        <Field label="Narx (soʻm)">{(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}</Field>
        <FromMonth userId={rate.userId} self={rate.id} value={from} onChange={setFrom} />
      </div>
      <p className="mt-4 text-xs text-muted">
        Oʻchirilsa, {label(start)} dan boshlab {before ? `oldingi narx amal qiladi: ${money(before.amount)} ${per(before)}` : "bu xodimga narx belgilanmagan boʻladi va u oyliklar roʻyxatida chiqmaydi"}.
      </p>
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
  const [month, setMonth] = useState(THIS_MONTH);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<HistoryLine | null>(null);
  const name = (id: string) => L.user.get(id)?.fullName ?? "—";
  const match = (userId: string) => !q || name(userId).toLowerCase().includes(q.toLowerCase());
  const lines: HistoryLine[] = [
    ...db.salaryPayments.filter((p) => scope.includes(p.branchId) && p.year === THIS_YEAR && p.month === month && match(p.userId)).map((p) => ({ kind: "pay" as const, p })),
    // Bonuses given here (imported AppSheet months keep theirs as they were).
    ...db.salaryAssignments.filter((a) => a.bonus > 0 && a.createdBy && scope.includes(a.branchId) && a.year === THIS_YEAR && a.month === month && match(a.userId)).map((a) => ({ kind: "bonus" as const, a })),
  ].sort((x, y) => (y.kind === "pay" ? y.p.date : "9999").localeCompare(x.kind === "pay" ? x.p.date : "9999"));
  const canFix = (l: HistoryLine) => (l.kind === "bonus" ? top : top || l.p.createdBy === session.userId);
  const total = lines.reduce((s, l) => s + (l.kind === "pay" ? l.p.amount : 0), 0);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <label htmlFor="hm" className="sr-only">
          Qaysi oy uchun
        </label>
        <Select id="hm" value={month} onChange={(e) => setMonth(Number(e.target.value))} className="w-44">
          {MONTHS.slice(0, THIS_MONTH).map((m, i) => (
            <option key={m} value={i + 1}>
              {m} {THIS_YEAR}
            </option>
          ))}
        </Select>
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
