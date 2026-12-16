"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { addDailyPayment, deleteDailyPayment, updateDailyPayment, useDb } from "@/lib/data/store";
import { canEditPayments, paymentCashTypes } from "@/lib/data/permissions";
import { awaitsNonCash, branchScope, lookups, seesAllBranches, THIS_MONTH, THIS_YEAR, TODAY } from "@/lib/data/calc";
import { CASH_LABEL, type DailyPayment, type DB, type Session } from "@/lib/data/types";
import { MONTHS, date, money, stamp } from "@/lib/format";
import { Badge, Button, Card, Empty, Field, IconButton, Input, Modal, PageHeader, Select, Stat, Table, Td, Textarea, Th } from "@/components/ui";
import { ExcelButton } from "@/components/excel-button";

/**
 * Children who come for a day without a contract. Cash goes to the branch's own daily box, kept apart from the
 * branch box, and reaches the head account through Pul oqimi like any other box.
 */
export function DailyPayments({ month, tabs }: { month: number; tabs: React.ReactNode }) {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const L = lookups(db);
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  const setMonth = (m: number) => startLoading(() => router.replace(`/tolovlar?tur=kunlik&oy=${m}`, { scroll: false }));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DailyPayment | null>(null);
  const [removing, setRemoving] = useState<DailyPayment | null>(null);
  const [viewing, setViewing] = useState<DailyPayment | null>(null);
  const canAdd = addableBranches(db, session).length > 0;
  const canEdit = canEditPayments(session.role);

  const rows = db.dailyPayments.filter((p) => scope.includes(p.branchId) && p.year === THIS_YEAR && p.month === month);
  const sum = (xs: DailyPayment[]) => xs.reduce((s, p) => s + p.amount, 0);
  const card = rows.filter((p) => p.cashType !== "Cash");

  return (
    <>
      <PageHeader
        title="Toʻlovlar"
        subtitle="Kunlik kelgan bolalar uchun toʻlovlar: naqd pul filialning alohida kunlik kassasiga tushadi"
        actions={
          <>
            <ExcelButton name="kunlik" params={{ oy: month }} />
            {canAdd && (
              <Button onClick={() => setAdding(true)}>
                <Plus size={16} aria-hidden="true" /> Kunlik toʻlov qabul qilish
              </Button>
            )}
          </>
        }
      />
      {tabs}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label={`${MONTHS[month - 1]} jami`} value={money(sum(rows))} hint={`${rows.length} ta toʻlov`} />
        <Stat label="Naqd" value={money(sum(rows.filter((p) => p.cashType === "Cash")))} hint="Kunlik kassalarga" />
        <Stat label="Karta" value={money(sum(card))} hint={`${card.filter(awaitsNonCash).length} ta tasdiqlanmagan`} />
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <label htmlFor="dm" className="sr-only">
            Oy
          </label>
          <Select id="dm" value={month} onChange={(e) => setMonth(Number(e.target.value))} className="sm:w-44">
            {MONTHS.slice(0, THIS_MONTH).map((m, i) => (
              <option key={m} value={i + 1}>
                {m} {THIS_YEAR}
              </option>
            ))}
          </Select>
          <p className="ml-auto text-sm text-muted">{loading ? "Yuklanmoqda…" : `${rows.length} ta`}</p>
        </div>
        {rows.length === 0 ? (
          <Empty title="Bu oyda kunlik toʻlov yoʻq" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Sana</Th>
                <Th>Filial</Th>
                <Th right>Summa</Th>
                <Th>Pul shakli</Th>
                <Th>Hisob</Th>
                <Th>Izoh</Th>
                <Th>Qabul qildi</Th>
                {canEdit && <Th />}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-surface-2" onClick={() => setViewing(p)}>
                  <Td className="text-muted">{date(p.date)}</Td>
                  <Td>{L.branch.get(p.branchId)?.name}</Td>
                  <Td right className="font-semibold">
                    {money(p.amount)}
                  </Td>
                  <Td>
                    <span className="inline-flex items-center gap-2">
                      {CASH_LABEL[p.cashType] ?? p.cashType}
                      {awaitsNonCash(p) && <Badge tone="warning">Kutmoqda</Badge>}
                    </span>
                  </Td>
                  <Td>{L.account.get(p.accountId)?.name}</Td>
                  <Td className="max-w-56 truncate text-muted">{p.comment ?? "—"}</Td>
                  <Td className="text-muted">{L.user.get(p.createdBy)?.fullName}</Td>
                  {canEdit && (
                    <Td className="text-right">
                      <IconButton
                        label="Tahrirlash"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing(p);
                        }}
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        label="Oʻchirish"
                        className="hover:text-danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRemoving(p);
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </IconButton>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {adding && <DailyForm onClose={() => setAdding(false)} />}
      {viewing && <DailyDetails payment={viewing} onClose={() => setViewing(null)} />}
      {editing && <DailyForm key={editing.id} payment={editing} onClose={() => setEditing(null)} />}
      {removing && (
        <Modal
          open
          onClose={() => setRemoving(null)}
          title="Kunlik toʻlovni oʻchirish"
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                Bekor qilish
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  deleteDailyPayment(removing.id);
                  setRemoving(null);
                }}
              >
                Oʻchirish
              </Button>
            </>
          }
        >
          <p className="text-sm">
            {L.branch.get(removing.branchId)?.name}, {date(removing.date)}: <b className="num">{money(removing.amount)}</b> soʻmlik kunlik toʻlov oʻchiriladi. Kassa qoldigʻi qayta hisoblanadi.
          </p>
        </Modal>
      )}
    </>
  );
}

/** Branches in view where the user may take day-visitor money: cash into its daily box, or by card. */
function addableBranches(db: DB, session: Session) {
  const scope = branchScope(db, session);
  const types = paymentCashTypes(session.role, session.userId, db.accounts);
  return db.branches.filter((b) => scope.includes(b.id) && b.status !== "Nofaol" && (types.includes("Card") || cashBox(db, b.id, session.userId)));
}

/** The branch's daily cash box, if the user runs it. */
function cashBox(db: DB, branchId: string, userId: string) {
  const id = db.branches.find((b) => b.id === branchId)?.dailyAccountId;
  return db.accounts.find((a) => a.id === id && a.responsibles.includes(userId));
}

function DailyForm({ payment, onClose }: { payment?: DailyPayment; onClose: () => void }) {
  const { db, session } = useDb();
  const branches = payment ? db.branches.filter((b) => b.id === payment.branchId) : addableBranches(db, session);
  const [branchId, setBranchId] = useState(payment?.branchId ?? branches[0]?.id ?? "");
  const [amount, setAmount] = useState(payment ? String(payment.amount) : "");
  const [day, setDay] = useState(payment?.date ?? TODAY);
  const [cashType, setCashType] = useState(payment?.cashType ?? "Cash");
  const [comment, setComment] = useState(payment?.comment ?? "");
  const box = cashBox(db, branchId, session.userId);
  const types = (["Cash", "Card"] as const).filter((t) => (t === "Cash" ? Boolean(box) || payment?.cashType === "Cash" : paymentCashTypes(session.role, session.userId, db.accounts).includes("Card") || payment?.cashType === "Card"));
  const into = cashType === "Cash" ? db.accounts.find((a) => a.id === db.branches.find((b) => b.id === branchId)?.dailyAccountId) : db.accounts.find((a) => a.cashType === "Card" && a.responsibles.includes(session.userId));
  // Admin and Bosh menejer may record older payments; the rest up to a month back.
  const oldest = new Date(Date.parse(TODAY) - (seesAllBranches(session) ? 366 : 31) * 86_400_000).toISOString().slice(0, 10);
  const ok = Number(amount) > 0 && Boolean(branchId) && types.includes(cashType as never) && (payment ? day <= TODAY : day >= oldest && day <= TODAY);

  return (
    <Modal
      open
      onClose={onClose}
      title={payment ? "Kunlik toʻlovni tahrirlash" : "Kunlik toʻlov qabul qilish"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!ok}
            onClick={() => {
              if (payment) updateDailyPayment(payment.id, { date: day, amount: Number(amount), cashType, comment: comment || null });
              else addDailyPayment({ branchId, date: day, amount: Number(amount), cashType, comment: comment || null });
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {branches.length > 1 && (
          <Field label="Filial" className="sm:col-span-2">
            {(id) => (
              <Select id={id} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="Summa (soʻm)">{(id) => <Input id={id} inputMode="numeric" autoFocus value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Sana">{(id) => <Input id={id} type="date" min={payment ? undefined : oldest} max={TODAY} value={day} onChange={(e) => setDay(e.target.value)} />}</Field>
        <Field label="Pul shakli" className="sm:col-span-2" hint={into ? `Tushadi: ${into.name}` : cashType === "Cash" ? "Bu filialning kunlik kassasi belgilanmagan" : undefined}>
          {(id) => (
            <Select id={id} value={cashType} onChange={(e) => setCashType(e.target.value)}>
              {types.map((t) => (
                <option key={t} value={t}>
                  {CASH_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Izoh (ixtiyoriy)" className="sm:col-span-2">
          {(id) => <Textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  );
}

/** Everything about one day-visitor payment. */
function DailyDetails({ payment: p, onClose }: { payment: DailyPayment; onClose: () => void }) {
  const { db } = useDb();
  const L = lookups(db);
  const user = (id: string | null) => (id ? (L.user.get(id)?.fullName ?? "—") : "—");
  const rows: [string, React.ReactNode][] = [
    ["Filial", L.branch.get(p.branchId)?.name ?? "—"],
    ["Sana", date(p.date)],
    ["Toʻlov miqdori", <span key="a" className="num">{money(p.amount)}</span>],
    ["Pul shakli", CASH_LABEL[p.cashType] ?? "—"],
    ...(p.cashType !== "Cash" ? ([["Naqdsiz tasdiq statusi", p.nonCashStatus ?? "—"], ["Tasdiqladi", p.nonCashConfirmedBy ?? "—"]] as [string, React.ReactNode][]) : []),
    ["Qoʻshimcha izoh", p.comment || "—"],
    ["Hisob", L.account.get(p.accountId)?.name ?? "—"],
    ["Yil", p.year],
    ["Oy", MONTHS[p.month - 1]],
    ["Qoʻshilgan vaqt", stamp(p.createdAt)],
    ["Qoʻshdi", user(p.createdBy)],
    ["Oxirgi oʻzgarish", stamp(p.updatedAt)],
    ["Oxirgi oʻzgartirdi", user(p.updatedBy)],
  ];
  return (
    <Modal
      open
      onClose={onClose}
      title="Kunlik toʻlov tafsilotlari"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Yopish
        </Button>
      }
    >
      <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-3 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
