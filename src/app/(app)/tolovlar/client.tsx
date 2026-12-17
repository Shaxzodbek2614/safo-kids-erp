"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { addPayment, contractCharges, deletePayment, updatePayment, useDb } from "@/lib/data/store";
import { canEditPayments, paymentCashTypes } from "@/lib/data/permissions";
import { awaitsNonCash, branchScope, contractStatus, dailyAccountIds, financeIndex, lookups, seesAllBranches, studentName, THIS_MONTH, THIS_YEAR, TODAY } from "@/lib/data/calc";
import { CASH_LABEL, type CashType, type Payment } from "@/lib/data/types";
import { MONTHS, cn, date, money, stamp, weekdayLong } from "@/lib/format";
import { Badge, Button, Card, Field, IconButton, Input, Modal, PageHeader, SearchInput, Select, Stat, Table, Tabs, Td, Textarea, Th } from "@/components/ui";
import { DailyPayments } from "./daily";
import { ExcelButton } from "@/components/excel-button";

export default function Payments({ month }: { month: number }) {
  const daily = useSearchParams().get("tur") === "kunlik";
  const router = useRouter();
  const tabs = (
    <Tabs
      className="mb-6"
      value={daily ? "daily" : "contract"}
      onChange={(v) => router.replace(`/tolovlar?oy=${month}${v === "daily" ? "&tur=kunlik" : ""}`, { scroll: false })}
      items={[
        { value: "contract", label: "Oylik toʻlovlar" },
        { value: "daily", label: "Kunlik toʻlovlar" },
      ]}
    />
  );
  return daily ? <DailyPayments month={month} tabs={tabs} /> : <PaymentsPage month={month} tabs={tabs} />;
}

function PaymentsPage({ month, tabs }: { month: number; tabs: React.ReactNode }) {
  const sp = Object.fromEntries(useSearchParams());
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const L = lookups(db);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [dayPick, setDay] = useState("");
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  const setMonth = (m: number) => startLoading(() => router.replace(`/tolovlar?oy=${m}`, { scroll: false }));
  const [adding, setAdding] = useState(sp.yangi === "1");
  const [editing, setEditing] = useState<Payment | null>(null);
  const [removing, setRemoving] = useState<Payment | null>(null);
  const [viewing, setViewing] = useState<Payment | null>(null);
  const canAdd = paymentCashTypes(session.role, session.userId, db.accounts).length > 0;
  const canEdit = canEditPayments(session.role);

  // The month means the month paid for; a chosen day means the money taken
  // that day, so the page also loads what was paid in the month for other months.
  const ym = `${THIS_YEAR}-${String(month).padStart(2, "0")}`;
  const mine = db.payments.filter((p) => scope.includes(p.branchId));
  const inMonth = mine.filter((p) => p.year === THIS_YEAR && p.month === month);
  const days = [...new Set(mine.map((p) => p.date.slice(0, 10)).filter((d) => d.startsWith(ym)))].sort().reverse();
  const day = days.includes(dayPick) ? dayPick : "";
  const onDay = day ? mine.filter((p) => p.date.startsWith(day)) : inMonth;
  const kinds = Object.keys(CASH_LABEL).filter((k) => onDay.some((p) => p.cashType === k));
  const rows = onDay
    .filter((p) => !kind || p.cashType === kind)
    .filter((p) => !q || studentName(L, L.contract.get(p.contractId)?.studentId ?? "").toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const sum = (xs: typeof rows) => xs.reduce((s, p) => s + p.amount, 0);

  return (
    <>
      <PageHeader
        title="Toʻlovlar"
        subtitle="Ota-onalardan qabul qilingan toʻlovlar"
        actions={
          <>
            <ExcelButton name="tolovlar" params={{ oy: month }} />
            {canAdd && (
              <Button onClick={() => setAdding(true)}>
                <Plus size={16} aria-hidden="true" /> Toʻlov qabul qilish
              </Button>
            )}
          </>
        }
      />
      {tabs}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label={`${MONTHS[month - 1]} jami`} value={money(sum(inMonth))} hint={`${inMonth.length} ta toʻlov`} />
        <Stat label="Naqd" value={money(sum(inMonth.filter((p) => p.cashType === "Cash")))} />
        <Stat label="Karta va bank" value={money(sum(inMonth.filter((p) => p.cashType !== "Cash")))} hint={`${inMonth.filter(awaitsNonCash).length} ta tasdiqlanmagan`} />
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Bola ismi boʻyicha" />
          <label htmlFor="pm" className="sr-only">
            Oy
          </label>
          <Select id="pm" value={month} onChange={(e) => setMonth(Number(e.target.value))} className="sm:w-44">
            {MONTHS.slice(0, THIS_MONTH).map((m, i) => (
              <option key={m} value={i + 1}>
                {m} {THIS_YEAR}
              </option>
            ))}
          </Select>
          <Select aria-label="Sana" value={day} onChange={(e) => setDay(e.target.value)} className="sm:w-56">
            <option value="">Barcha kunlar</option>
            {days.map((d) => (
              <option key={d} value={d}>
                {weekdayLong(d)}
              </option>
            ))}
          </Select>
          <Select aria-label="Pul shakli" value={kind} onChange={(e) => setKind(e.target.value)} className="sm:w-44">
            <option value="">Barcha pul shakllari</option>
            {[...new Set([...kinds, ...(kind ? [kind] : [])])].map((k) => (
              <option key={k} value={k}>
                {CASH_LABEL[k]}
              </option>
            ))}
          </Select>
          <p className="ml-auto text-sm text-muted">
            {loading ? "Yuklanmoqda…" : day || kind || q ? <>{rows.length} ta · <b className="num text-text">{money(sum(rows))}</b> soʻm</> : `${rows.length} ta`}
          </p>
        </div>
        {day && !kind && kinds.length > 1 && (
          <p className="border-b border-border px-4 py-2 text-sm text-muted">
            {weekdayLong(day)}:{" "}
            {kinds.map((k, i) => (
              <span key={k}>
                {i > 0 && " · "}
                {CASH_LABEL[k]} <b className="num text-text">{money(sum(rows.filter((p) => p.cashType === k)))}</b>
              </span>
            ))}
          </p>
        )}
        <Table>
          <thead>
            <tr>
              <Th>Sana</Th>
              <Th>Shartnoma</Th>
              <Th>Filial</Th>
              <Th right>Summa</Th>
              <Th>Pul shakli</Th>
              <Th>Hisob</Th>
              <Th>Chegirma</Th>
              <Th>Qabul qildi</Th>
              {canEdit && <Th />}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 300).map((p) => {
              const c = L.contract.get(p.contractId);
              return (
                <tr key={p.id} className="cursor-pointer hover:bg-surface-2" onClick={() => setViewing(p)}>
                  <Td className="text-muted">
                    {date(p.date)}
                    {(p.year !== Number(p.date.slice(0, 4)) || p.month !== Number(p.date.slice(5, 7))) && <span className="block text-xs text-primary">{MONTHS[p.month - 1]} uchun</span>}
                  </Td>
                  <Td>
                    {c ? (
                      <Link href={`/shartnomalar/korish?id=${c.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:text-primary">
                        {studentName(L, c.studentId)} <span className="font-normal text-muted">№ {c.number}</span>
                      </Link>
                    ) : (
                      "—"
                    )}
                  </Td>
                  <Td>{L.branch.get(p.branchId)?.name}</Td>
                  <Td right className="font-semibold">
                    {money(p.amount)}
                  </Td>
                  <Td>
                    <span className="inline-flex items-center gap-2">
                      {CASH_LABEL[p.cashType ?? ""] ?? "—"}
                      {awaitsNonCash(p) && <Badge tone="warning">Kutmoqda</Badge>}
                    </span>
                  </Td>
                  <Td>{L.account.get(p.accountId)?.name}</Td>
                  <Td>
                    {p.discount ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="num">{money(p.discount)}</span>
                        <Badge tone={p.discountStatus === "Tasdiqlandi" ? "success" : "warning"}>{p.discountStatus === "Tasdiqlandi" ? "Tasdiqlangan" : "Kutmoqda"}</Badge>
                      </span>
                    ) : (
                      "—"
                    )}
                  </Td>
                  <Td className="text-muted">{L.user.get(p.accountantId)?.fullName}</Td>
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
              );
            })}
          </tbody>
        </Table>
      </Card>

      <NewPayment open={adding && canAdd} onClose={() => setAdding(false)} initialContract={typeof sp.shartnoma === "string" ? sp.shartnoma : undefined} />
      {viewing && <PaymentDetails payment={viewing} onClose={() => setViewing(null)} />}
      {editing && <EditPayment key={editing.id} payment={editing} onClose={() => setEditing(null)} />}
      {removing && (
        <Modal
          open
          onClose={() => setRemoving(null)}
          title="Toʻlovni oʻchirish"
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                Bekor qilish
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  deletePayment(removing.id);
                  setRemoving(null);
                }}
              >
                Oʻchirish
              </Button>
            </>
          }
        >
          <p className="text-sm">
            {studentName(L, L.contract.get(removing.contractId)?.studentId ?? "")}ning {date(removing.date)} sanasidagi <b className="num">{money(removing.amount)}</b> soʻmlik toʻlovi oʻchiriladi.
            Shartnoma qarzi va hisob qoldigʻi qayta hisoblanadi.
          </p>
        </Modal>
      )}
    </>
  );
}

/** Everything about one payment, as AppSheet's "Toʻlov tafsilotlari". */
function PaymentDetails({ payment: p, onClose }: { payment: Payment; onClose: () => void }) {
  const { db } = useDb();
  const L = lookups(db);
  const c = L.contract.get(p.contractId);
  const g = c?.groupId ? L.group.get(c.groupId) : undefined;
  const account = L.account.get(p.accountId);
  const discountType = db.discountTypes.find((d) => d.id === p.discountTypeId);
  const user = (id: string | null) => (id ? (L.user.get(id)?.fullName ?? "—") : "—");
  const rows: [string, React.ReactNode][] = [
    ["Filial", L.branch.get(p.branchId)?.name ?? "—"],
    [
      "Shartnoma",
      c ? (
        <Link href={`/shartnomalar/korish?id=${c.id}`} className="font-semibold text-primary hover:underline">
          {studentName(L, c.studentId)} № {c.number}
        </Link>
      ) : (
        "—"
      ),
    ],
    ["Guruh", g ? g.name : "—"],
    ["Sana", date(p.date)],
    ["Toʻlov miqdori", <span key="a" className="num">{money(p.amount)}</span>],
    ["Pul shakli", CASH_LABEL[p.cashType ?? ""] ?? "—"],
    ...(p.discount ? ([["Chegirma", <span key="d" className="num">{money(p.discount)}{discountType ? ` · ${discountType.name}` : ""} · {p.discountStatus === "Tasdiqlandi" ? "Tasdiqlangan" : "Tasdiqlashga"}</span>]] as [string, React.ReactNode][]) : []),
    ...(p.cashType !== "Cash" ? ([["Naqdsiz tasdiq statusi", p.nonCashStatus ?? "—"]] as [string, React.ReactNode][]) : []),
    ["Ustoz", g ? (L.user.get(g.teacherId ?? "")?.fullName ?? "—") : "—"],
    ["Qoʻshimcha izoh", p.comment || "—"],
    ["Hisob", account?.name ?? "—"],
    ["Hisobchi", user(p.accountantId)],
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
      title="Toʻlov tafsilotlari"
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

function EditPayment({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const { db } = useDb();
  const [amount, setAmount] = useState(String(payment.amount));
  const [day, setDay] = useState(payment.date);
  const [cashType, setCashType] = useState(payment.cashType ?? "Cash");
  const [accountId, setAccountId] = useState(payment.accountId);
  const [comment, setComment] = useState(payment.comment ?? "");
  const [forYm, setForYm] = useState(`${payment.year}-${payment.month}`);
  const daily = dailyAccountIds(db);
  const accounts = db.accounts.filter((a) => a.cashType === cashType && !daily.has(a.id));
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  return (
    <Modal
      open
      onClose={onClose}
      title="Toʻlovni tahrirlash"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!Number(amount) || !account}
            onClick={() => {
              const [year, month] = forYm.split("-").map(Number);
              if (account) updatePayment(payment.id, { amount: Number(amount), date: day, cashType, accountId: account.id, comment: comment || null, year, month });
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Summa (soʻm)">{(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Sana">{(id) => <Input id={id} type="date" max={TODAY} value={day} onChange={(e) => setDay(e.target.value)} />}</Field>
        <Field label="Qaysi oy uchun" className="sm:col-span-2">
          {(id) => (
            <Select id={id} value={forYm} onChange={(e) => setForYm(e.target.value)}>
              {[THIS_YEAR - 1, THIS_YEAR, THIS_YEAR + 1].flatMap((y) =>
                MONTHS.map((m, i) => (
                  <option key={`${y}-${i + 1}`} value={`${y}-${i + 1}`}>
                    {m} {y}
                  </option>
                )),
              )}
            </Select>
          )}
        </Field>
        <Field label="Pul shakli">
          {(id) => (
            <Select id={id} value={cashType} onChange={(e) => setCashType(e.target.value)}>
              {(["Cash", "Card"] as CashType[]).map((t) => (
                <option key={t} value={t}>
                  {CASH_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Hisob (gʻazna)">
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

function NewPayment({ open, onClose, initialContract }: { open: boolean; onClose: () => void; initialContract?: string }) {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const L = lookups(db);
  const fin = financeIndex(db);
  const debtOf = (id: string) => fin.get(id)?.debt ?? 0;
  // A closed contract stays payable only while it still owes, and only up to that sum.
  const contracts = db.contracts.filter((c) => scope.includes(c.branchId) && (contractStatus(c) === "Faol" || (contractStatus(c) === "Nofaol" && debtOf(c.id) > 0)));
  const [contractId, setContractId] = useState(initialContract ?? "");
  const [search, setSearch] = useState("");
  const [amount, setAmount] = useState("");
  const allowed = paymentCashTypes(session.role, session.userId, db.accounts);
  const [cashChoice, setCashChoice] = useState<CashType | null>(null);
  const cashType = cashChoice && allowed.includes(cashChoice) ? cashChoice : (allowed[0] ?? "Cash");
  const [discountType, setDiscountType] = useState("");
  const [discount, setDiscount] = useState("");
  const [comment, setComment] = useState("");
  const [payDay, setPayDay] = useState(TODAY);
  // Admin and Bosh menejer may record older payments; the rest up to a month back.
  const oldest = new Date(Date.parse(TODAY) - (seesAllBranches(session) ? 366 : 31) * 86_400_000).toISOString().slice(0, 10);
  const dayOk = payDay >= oldest && payDay <= TODAY;

  const picked = L.contract.get(contractId);
  const inactive = picked && contractStatus(picked) === "Nofaol" ? picked : undefined;
  const closed = inactive && debtOf(inactive.id) <= 0 ? inactive : undefined;
  const c = closed ? undefined : picked;
  const limit = inactive && !closed ? debtOf(inactive.id) : null;
  // Which month the money is for: old debts can be paid off, as in AppSheet.
  // Kept with the contract they belong to, so switching contracts needs no reset.
  const [loaded, setLoaded] = useState<{ id: string; lines: Awaited<ReturnType<typeof contractCharges>> } | null>(null);
  const [pick, setPick] = useState<{ id: string; ym: string } | null>(null);
  const lines = loaded?.id === contractId ? loaded.lines : null;
  const forYm = pick?.id === contractId ? pick.ym : null;
  const monthly = fin.get(contractId)?.monthlyPrice ?? 0;
  useEffect(() => {
    let live = true;
    if (contractId)
      contractCharges(contractId).then((x) => {
        if (!live) return;
        setLoaded({ id: contractId, lines: x });
        // Suggest the oldest unpaid month's remainder, else one month's price.
        const now = THIS_YEAR * 12 + THIS_MONTH;
        const first = x
          .map((l) => ({ ym: l.year * 12 + l.month, left: (l.discountStatus === "Tasdiqlashga" ? l.basePrice : l.basePrice - l.discount) - l.paid }))
          .filter((l) => l.left > 0 && l.ym <= now)
          .sort((p, q) => p.ym - q.ym)[0];
        const suggested = first?.left ?? monthly;
        setAmount((cur) => cur || String((limit === null ? suggested : Math.min(suggested || limit, limit)) || ""));
      });
    return () => {
      live = false;
    };
  }, [contractId, monthly, limit]);
  const nowYm = THIS_YEAR * 12 + THIS_MONTH;
  const owed = (lines ?? [])
    .map((l) => ({ ...l, ym: l.year * 12 + l.month, left: (l.discountStatus === "Tasdiqlashga" ? l.basePrice : l.basePrice - l.discount) - l.paid }))
    .sort((a, b) => a.ym - b.ym);
  const months = [...owed.filter((l) => limit === null || (l.left > 0 && l.ym <= nowYm)).map((l) => ({ year: l.year, month: l.month, left: l.left })), ...(limit !== null || owed.some((l) => l.ym === nowYm) ? [] : [{ year: THIS_YEAR, month: THIS_MONTH, left: null as number | null }])].sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
  const firstDebt = owed.find((l) => l.left > 0 && l.ym <= nowYm);
  const chosen = forYm ?? (firstDebt ? `${firstDebt.year}-${firstDebt.month}` : `${THIS_YEAR}-${THIS_MONTH}`);
  const [forYear, forMonth] = chosen.split("-").map(Number);
  const debtMonths = owed.filter((l) => l.left > 0 && l.ym <= nowYm);
  const daily = dailyAccountIds(db);
  const myAccounts = db.accounts.filter((a) => a.cashType === cashType && a.responsibles.includes(session.userId) && !daily.has(a.id));
  const [accountId, setAccountId] = useState("");
  const account = myAccounts.find((a) => a.id === accountId) ?? myAccounts[0];
  const maxDiscount = db.discountTypes.find((d) => d.id === discountType)?.maxAmount ?? 0;
  const discountOk = !discountType || Number(discount) <= maxDiscount;
  const overLimit = limit !== null && Number(amount) > limit;
  const valid = c && Number(amount) > 0 && !overLimit && account && discountOk && dayOk;
  const matches = search
    ? contracts.filter((x) => `${studentName(L, x.studentId)} ${x.number}`.toLowerCase().includes(search.toLowerCase())).slice(0, 6)
    : [];

  const reset = () => {
    setContractId("");
    setSearch("");
    setAmount("");
    setDiscount("");
    setDiscountType("");
    setComment("");
    setPayDay(TODAY);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Toʻlov qabul qilish"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              if (!c || !account) return;
              addPayment({ contractId: c.id, amount: Number(amount), cashType, accountId: account.id, discountTypeId: discountType || null, discount: Number(discount) || 0, comment: comment || null, date: payDay, year: forYear, month: forMonth });
              reset();
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {closed && (
          <p role="alert" className="rounded-xl border border-danger/30 bg-surface-2 p-3 text-sm text-danger">
            {studentName(L, closed.studentId)} · № {closed.number}: shartnoma nofaol, toʻlov kiritib boʻlmaydi.
          </p>
        )}
        {c ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft p-3">
            <div className="text-sm">
              <p className="font-bold">
                {studentName(L, c.studentId)} · № {c.number}
              </p>
              <p className="text-primary-ink">
                Oylik: {money(fin.get(c.id)?.monthlyPrice ?? 0)} · Qarz: <b>{money(fin.get(c.id)?.debt ?? 0)}</b>
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setContractId("")}>
              Oʻzgartirish
            </Button>
          </div>
        ) : (
          <Field label="Shartnoma">
            {(id) => (
              <div className="relative">
                <Input id={id} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Bola ismi yoki shartnoma raqami" autoComplete="off" />
                {matches.length > 0 && (
                  <ul className="absolute inset-x-0 top-11 z-10 overflow-hidden rounded-lg border border-border bg-surface shadow-lg">
                    {matches.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-surface-2"
                          onClick={() => {
                            setContractId(m.id);
                            setAmount("");
                          }}
                        >
                          <span>
                            <span className="font-semibold">{studentName(L, m.studentId)}</span> <span className="text-muted">№ {m.number}</span>
                            {contractStatus(m) === "Nofaol" && <span className="ml-2 text-xs text-danger">nofaol · qarz {money(debtOf(m.id))}</span>}
                          </span>
                          <span className="text-xs text-muted">{L.branch.get(m.branchId)?.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Field>
        )}

        {c && (
          <div className="flex flex-col gap-3">
            {lines === null ? (
              <p className="text-[13px] text-muted">Oylar yuklanmoqda…</p>
            ) : debtMonths.length > 0 ? (
              <div className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-[13px]">
                <p className="font-semibold text-danger">Qarzdor oylar</p>
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {debtMonths.map((l) => (
                    <li key={l.id}>
                      {MONTHS[l.month - 1]} {l.year}: <b className="num">{money(l.left)}</b>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-[13px] text-success">Oʻtgan oylardan qarzi yoʻq</p>
            )}
            <Field label="Qaysi oy uchun" hint="Toʻlov shu oyning qarzidan ayiriladi">
              {(id) => (
                <Select
                  id={id}
                  value={chosen}
                  onChange={(e) => {
                    setPick({ id: contractId, ym: e.target.value });
                    const [y, m] = e.target.value.split("-").map(Number);
                    const left = months.find((x) => x.year === y && x.month === m)?.left;
                    if (left && left > 0) setAmount(String(limit === null ? left : Math.min(left, limit)));
                  }}
                >
                  {months.map((x) => (
                    <option key={`${x.year}-${x.month}`} value={`${x.year}-${x.month}`}>
                      {MONTHS[x.month - 1]} {x.year}
                      {x.left === null ? " — hisoblanma yoʻq" : x.left > 0 ? ` — qarz ${money(x.left)}` : " — toʻlangan"}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Summa (soʻm)" hint={limit === null ? undefined : `Shartnoma nofaol: eng koʻpi ${money(limit)}`}>
            {(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className={cn(overLimit && "border-danger")} />}
          </Field>
          <Field label="Sana" hint={payDay === TODAY ? undefined : "Toʻlov shu sananing oyiga yoziladi"}>
            {(id) => <Input id={id} type="date" min={oldest} max={TODAY} value={payDay} onChange={(e) => setPayDay(e.target.value)} />}
          </Field>
          <Field label="Pul shakli" hint={allowed.length > 1 ? undefined : "Siz masʼul boʻlgan hisoblar boʻyicha"}>
            {(id) =>
              allowed.length > 1 ? (
                <Select
                  id={id}
                  value={cashType}
                  onChange={(e) => {
                    setCashChoice(e.target.value as CashType);
                    setAccountId("");
                  }}
                >
                  {allowed.map((t) => (
                    <option key={t} value={t}>
                      {CASH_LABEL[t]}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input id={id} value={CASH_LABEL[cashType]} disabled />
              )
            }
          </Field>
          <Field label="Hisob (gʻazna)" hint={myAccounts.length ? undefined : "Bu pul shaklida mas'ul hisobingiz yoʻq"}>
            {(id) => (
              <Select id={id} value={account?.id ?? ""} onChange={(e) => setAccountId(e.target.value)}>
                {myAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Chegirma turi">
            {(id) => (
              <Select id={id} value={discountType} onChange={(e) => setDiscountType(e.target.value)}>
                <option value="">Chegirmasiz</option>
                {db.discountTypes.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (≤ {money(d.maxAmount)})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {discountType && (
            <Field label="Chegirma summasi" hint={discountOk ? "Tasdiqlashga yuboriladi" : `Eng koʻpi ${money(maxDiscount)}`}>
              {(id) => <Input id={id} inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/\D/g, ""))} className={discountOk ? "" : "border-danger"} />}
            </Field>
          )}
        </div>
        {cashType !== "Cash" && <p className="rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-warning">Naqdsiz toʻlov Bosh menejer yoki Admin tasdiqlagach hisobga tushadi.</p>}
        <Field label="Izoh" hint={cashType === "Cash" ? undefined : "Tasdiqlovchi shu izohga qarab tekshiradi"}>
          {(id) => <Textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={cashType === "Cash" ? "" : "Kimning kartasidan, qaysi ilova orqali, soat nechada"} />}
        </Field>
      </div>
    </Modal>
  );
}
