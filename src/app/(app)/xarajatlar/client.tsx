"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { addExpense, deleteExpense, updateExpense, useDb } from "@/lib/data/store";
import { branchScope, lookups, monthLabel, monthParts, NOW_MONTH, RECENT_MONTHS, seesAllBranches, TODAY } from "@/lib/data/calc";
import { CASH_LABEL, type CashType, type Expense } from "@/lib/data/types";
import { cn, date, money } from "@/lib/format";
import { Button, Card, CardHeader, Field, Input, Modal, PageHeader, Progress, Select, Table, Td, Textarea, Th } from "@/components/ui";
import { ExcelButton, ReportButton } from "@/components/excel-button";

export default function ExpensesPage() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const L = lookups(db);
  const [at, setAt] = useState(NOW_MONTH);
  const { year, month } = monthParts(at);
  const [categoryId, setCategoryId] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const canEdit = (e: Expense) => seesAllBranches(session) || e.createdBy === session.userId;

  const inMonth = db.expenses
    .filter((e) => (e.branchId === null || scope.includes(e.branchId)) && e.year === year && e.month === month)
    .sort((a, b) => b.date.localeCompare(a.date));
  const rows = inMonth.filter((e) => !categoryId || e.categoryId === categoryId);
  const total = inMonth.reduce((s, e) => s + e.quantity * e.unitPrice, 0);
  const shown = rows.reduce((s, e) => s + e.quantity * e.unitPrice, 0);
  const byCat = db.expenseCategories
    .map((c) => ({ c, sum: inMonth.filter((e) => e.categoryId === c.id).reduce((s, e) => s + e.quantity * e.unitPrice, 0) }))
    .filter((x) => x.sum > 0)
    .sort((a, b) => b.sum - a.sum);

  return (
    <>
      <PageHeader
        title="Xarajatlar"
        subtitle="Naqd xarajatlar Bosh hisobdan, karta xarajatlari karta hisobidan yechiladi"
        actions={
          <>
            <ReportButton name="xarajatlar" year={year} month={month} />
            <ExcelButton name="xarajatlar" />
            <Button onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden="true" /> Xarajat qoʻshish
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
            <label htmlFor="em" className="sr-only">
              Oy
            </label>
            <Select id="em" value={at} onChange={(e) => setAt(Number(e.target.value))} className="sm:w-44">
              {RECENT_MONTHS.map((t) => (
                <option key={t} value={t}>
                  {monthLabel(t)}
                </option>
              ))}
            </Select>
            <Select aria-label="Kategoriya" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="sm:w-52">
              <option value="">Barcha kategoriyalar</option>
              {db.expenseCategories
                .filter((c) => c.id === categoryId || byCat.some((x) => x.c.id === c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
            <p className="ml-auto text-sm">
              {categoryId ? `${rows.length} ta · ` : "Jami: "}
              <b className="num">{money(shown)}</b> soʻm
            </p>
          </div>
          <Table>
            <thead>
              <tr>
                <Th>Sana</Th>
                <Th>Nomi</Th>
                <Th>Kategoriya</Th>
                <Th right>Soni</Th>
                <Th right>Narxi</Th>
                <Th right>Jami</Th>
                <Th>Toʻlov</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="hover:bg-surface-2">
                  <Td className="text-muted">{date(e.date)}</Td>
                  <Td className="font-semibold">{e.name}</Td>
                  <Td>{L.category.get(e.categoryId)?.name}</Td>
                  <Td right>{e.quantity}</Td>
                  <Td right>{money(e.unitPrice)}</Td>
                  <Td right className="font-semibold">
                    {money(e.quantity * e.unitPrice)}
                  </Td>
                  <Td className="text-muted">{L.account.get(e.accountId)?.name}</Td>
                  <Td className="text-right">
                    {canEdit(e) && (
                      <button
                        type="button"
                        onClick={() => setEditing(e)}
                        aria-label={`${e.name} — tahrirlash`}
                        title="Tahrirlash"
                        className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary"
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card className="self-start">
          <CardHeader title="Kategoriyalar" subtitle={monthLabel(at)} />
          <ul className="flex flex-col gap-4 p-5">
            {byCat.map(({ c, sum }) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-pressed={categoryId === c.id}
                  onClick={() => setCategoryId(categoryId === c.id ? "" : c.id)}
                  className={cn("-m-2 block w-[calc(100%+1rem)] rounded-lg p-2 text-left hover:bg-surface-2", categoryId === c.id && "bg-primary-soft")}
                >
                  <span className="mb-1.5 flex justify-between gap-3 text-sm">
                    <span className="font-semibold">{c.name}</span>
                    <span className="num text-muted">{money(sum)}</span>
                  </span>
                  <Progress value={total ? sum / total : 0} />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {adding && <ExpenseForm onClose={() => setAdding(false)} />}
      {editing && <ExpenseForm key={editing.id} expense={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const daysAgo = (n: number) => new Date(Date.parse(TODAY) - n * 86_400_000).toISOString().slice(0, 10);

/** Adds an expense, or edits and deletes one when `expense` is given. */
function ExpenseForm({ expense, onClose }: { expense?: Expense; onClose: () => void }) {
  const { db, session } = useDb();
  // Categories list which roles may use them; Admin may use all.
  const categories = db.expenseCategories.filter((c) => session.role === "Admin" || c.allowedRoles.includes(session.role) || c.id === expense?.categoryId);
  const [f, setF] = useState({
    categoryId: expense?.categoryId ?? categories[0]?.id ?? "",
    name: expense?.name ?? "",
    quantity: String(expense?.quantity ?? 1),
    unitPrice: expense ? String(expense.unitPrice) : "",
    cashType: (expense?.cashType === "Card" ? "Card" : "Cash") as CashType,
    comment: expense?.comment ?? "",
    date: expense?.date ?? TODAY,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  // Cash always leaves the head office account, never a branch cash desk.
  const account = f.cashType === "Cash" ? db.accounts.find((a) => a.name === "Bosh hisob") : db.accounts.find((a) => a.cashType === "Card");
  const total = Number(f.quantity) * Number(f.unitPrice);
  const oldest = daysAgo(seesAllBranches(session) ? 366 : 31);
  const dateOk = Boolean(f.date) && f.date <= TODAY && f.date >= oldest;
  const payload = () => ({ categoryId: f.categoryId, name: f.name, quantity: Number(f.quantity), unitPrice: Number(f.unitPrice), cashType: f.cashType as "Cash", comment: f.comment || null, date: f.date });
  return (
    <Modal
      open
      onClose={onClose}
      title={expense ? "Xarajatni tahrirlash" : "Xarajat qoʻshish"}
      footer={
        <>
          {expense &&
            (confirmDelete ? (
              <Button
                variant="danger"
                className="mr-auto"
                onClick={() => {
                  deleteExpense(expense.id);
                  onClose();
                }}
              >
                Ha, oʻchirilsin
              </Button>
            ) : (
              <Button variant="secondary" className="mr-auto text-danger" onClick={() => setConfirmDelete(true)}>
                Oʻchirish
              </Button>
            ))}
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!f.name.trim() || !total || !account || !dateOk}
            onClick={() => {
              if (expense) updateExpense(expense.id, payload());
              else addExpense(payload());
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Kategoriya">
          {(id) => (
            <Select id={id} value={f.categoryId} onChange={set("categoryId")}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Sana" hint={dateOk ? undefined : seesAllBranches(session) ? "Bugundan bir yil ichida" : "Oxirgi 31 kun ichida"}>
          {(id) => <Input id={id} type="date" min={oldest} max={TODAY} value={f.date} onChange={set("date")} />}
        </Field>
        <Field label="Nomi" className="sm:col-span-2">
          {(id) => <Input id={id} value={f.name} onChange={set("name")} placeholder="Masalan, Sabzavotlar" />}
        </Field>
        <Field label="Soni">{(id) => <Input id={id} inputMode="numeric" value={f.quantity} onChange={set("quantity")} />}</Field>
        <Field label="Narxi (soʻm)">{(id) => <Input id={id} inputMode="numeric" value={f.unitPrice} onChange={set("unitPrice")} />}</Field>
        <Field label="Toʻlov shakli" hint={`Yechiladi: ${account?.name ?? "—"}`}>
          {(id) => (
            <Select id={id} value={f.cashType} onChange={set("cashType")}>
              {(["Cash", "Card"] as CashType[]).map((t) => (
                <option key={t} value={t}>
                  {CASH_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex flex-col justify-end rounded-lg bg-surface-2 px-3 py-2">
          <span className="text-xs text-muted">Jami summa</span>
          <span className="num text-lg font-extrabold">{money(total || 0)}</span>
        </div>
        <Field label="Izoh" className="sm:col-span-2">
          {(id) => <Textarea id={id} value={f.comment} onChange={set("comment")} />}
        </Field>
      </div>
    </Modal>
  );
}
