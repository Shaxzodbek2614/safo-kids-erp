"use client";

import { useState } from "react";
import { ArrowRight, Pencil, Plus } from "lucide-react";
import { addCashFlow, addTransfer, confirmTransfer, deleteCashFlow, updateCashFlow, useDb } from "@/lib/data/store";
import { canSeeExternalFlow, canSeeInternalFlow } from "@/lib/data/permissions";
import { creditorBalance, headAccount, lookups, seesAllBranches, TODAY } from "@/lib/data/calc";
import type { CashFlow } from "@/lib/data/types";
import { cn, date, money } from "@/lib/format";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from "@/components/ui";

export default function CashFlowPage() {
  const { db, session } = useDb();
  const L = lookups(db);
  const top = seesAllBranches(session);
  const [tab, setTab] = useState<"internal" | "external">("internal");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CashFlow | null>(null);
  const [payBy, setPayBy] = useState<"all" | "Cash" | "Card">("all");
  const flowType = (f: CashFlow) => (L.account.get(f.accountId ?? "")?.cashType === "Card" ? "Card" : "Cash");
  const flows = db.cashFlows.filter((f) => payBy === "all" || flowType(f) === payBy).sort((a, b) => b.date.localeCompare(a.date));

  const mine = (id: string) => top || (L.account.get(id)?.responsibles.includes(session.userId) ?? false);
  const transfers = db.transfers.filter((t) => mine(t.fromAccountId) || mine(t.toAccountId)).sort((a, b) => b.date.localeCompare(a.date));
  const showExternal = canSeeExternalFlow(session.role);
  if (!canSeeInternalFlow(session.role)) return <Empty title="Bu boʻlim sizga koʻrinmaydi" />;

  return (
    <>
      <PageHeader
        title="Pul oqimi"
        subtitle="Kassalar orasidagi oʻtkazmalar va tashqi qarzlar"
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden="true" /> {tab === "internal" || !showExternal ? "Oʻtkazma" : "Yozuv qoʻshish"}
          </Button>
        }
      />
      {showExternal && (
        <Tabs
          className="mb-4"
          value={tab}
          onChange={setTab}
          items={[
            { value: "internal", label: "Ichki pul oqimi", count: transfers.length },
            { value: "external", label: "Tashqi pul oqimi", count: db.cashFlows.length },
          ]}
        />
      )}

      {tab === "internal" || !showExternal ? (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Sana</Th>
                <Th>Yoʻnalish</Th>
                <Th right>Summa</Th>
                <Th>Status</Th>
                <Th>Yubordi</Th>
                <Th>Izoh</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {transfers.map((t) => (
                <tr key={t.id} className="hover:bg-surface-2">
                  <Td className="text-muted">{date(t.date)}</Td>
                  <Td>
                    <span className="inline-flex items-center gap-2 font-semibold">
                      {L.account.get(t.fromAccountId)?.name}
                      <ArrowRight size={14} className="text-subtle" aria-hidden="true" />
                      {L.account.get(t.toAccountId)?.name}
                    </span>
                  </Td>
                  <Td right className="font-semibold">
                    {money(t.amount)}
                  </Td>
                  <Td>
                    <Badge tone={t.status === "Tasdiqlandi" ? "success" : "warning"}>{t.status}</Badge>
                  </Td>
                  <Td className="text-muted">{L.user.get(t.createdBy)?.fullName}</Td>
                  <Td className="text-muted">{t.comment ?? "—"}</Td>
                  <Td className="text-right">
                    {t.status === "Tasdiqlashga" && (session.role === "Bosh menejer" || L.account.get(t.toAccountId)?.responsibles.includes(session.userId)) && (
                      <Button size="sm" variant="success" onClick={() => confirmTransfer(t.id)}>
                        Tasdiqlash
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[17rem_minmax(0,1fr)]">
          <Card className="self-start">
            <CardHeader title="Qarz beruvchilar" subtitle="Manfiy — bizning qarzimiz" />
            <ul className="divide-y divide-border">
              {db.creditors.map((c) => {
                const b = creditorBalance(db, c.id);
                return (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-4">
                    <span className="font-semibold">{c.name}</span>
                    <span className={cn("num font-bold", b < 0 ? "text-danger" : "text-success")}>{money(b)}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <h2 className="text-base font-bold">Qarz olish va qaytarish</h2>
              <Tabs
                value={payBy}
                onChange={setPayBy}
                items={[
                  { value: "all", label: "Hammasi", count: db.cashFlows.length },
                  { value: "Cash", label: "Naqd", count: db.cashFlows.filter((f) => flowType(f) === "Cash").length },
                  { value: "Card", label: "Karta", count: db.cashFlows.filter((f) => flowType(f) === "Card").length },
                ]}
              />
            </div>
            <Table>
              <thead>
                <tr>
                  <Th>Sana</Th>
                  <Th>Qarz beruvchi</Th>
                  <Th>Amal</Th>
                  <Th right>Summa</Th>
                  <Th>Toʻlov</Th>
                  <Th>Izoh</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {flows.length === 0 && (
                  <tr>
                    <Td className="text-muted">Yozuv yoʻq</Td>
                  </tr>
                )}
                {flows.map((f) => (
                  <tr key={f.id} className="cursor-pointer hover:bg-surface-2" onClick={() => setEditing(f)}>
                    <Td className="text-muted">{date(f.date)}</Td>
                    <Td className="font-semibold">{L.creditor.get(f.creditorId)?.name}</Td>
                    <Td>
                      <Badge tone={f.amount < 0 ? "info" : "primary"}>{f.amount < 0 ? "Qarz olindi" : "Qaytarildi"}</Badge>
                    </Td>
                    <Td right className="font-semibold">
                      {money(Math.abs(f.amount))}
                    </Td>
                    <Td>
                      <Badge tone={flowType(f) === "Card" ? "info" : "neutral"}>{flowType(f) === "Card" ? "Karta" : "Naqd"}</Badge>
                    </Td>
                    <Td className="max-w-64 text-muted">
                      <span className="line-clamp-2">{f.comment ?? "—"}</span>
                    </Td>
                    <Td className="text-right">
                      <button
                        type="button"
                        onClick={() => setEditing(f)}
                        aria-label="Tahrirlash"
                        title="Tahrirlash"
                        className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary"
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      )}

      {tab === "internal" || !showExternal ? <NewTransfer open={adding} onClose={() => setAdding(false)} /> : adding && <CashFlowForm onClose={() => setAdding(false)} />}
      {editing && <CashFlowForm key={editing.id} flow={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function NewTransfer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, session } = useDb();
  const top = seesAllBranches(session);
  const from = db.accounts.filter((a) => a.cashType === "Cash" && (top || a.responsibles.includes(session.userId)));
  const [fromId, setFromId] = useState(from[0]?.id ?? "");
  // Daily boxes send only to daily boxes (Kunlik bosh hisob), the main ones only to main ones.
  const kind = db.accounts.find((a) => a.id === fromId)?.kind ?? "main";
  const to = db.accounts.filter((a) => a.id !== fromId && a.kind === kind);
  const [toPick, setToId] = useState("");
  const toId = to.some((a) => a.id === toPick) ? toPick : (headAccount(db, kind)?.id ?? to[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [comment, setComment] = useState("");
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kassadan kassaga oʻtkazma"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!Number(amount) || !fromId || fromId === toId}
            onClick={() => {
              addTransfer({ fromAccountId: fromId, toAccountId: toId, amount: Number(amount), comment: comment || null });
              setAmount("");
              setComment("");
              onClose();
            }}
          >
            Yuborish
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Yuboruvchi hisob">
          {(id) => (
            <Select id={id} value={fromId} onChange={(e) => setFromId(e.target.value)}>
              {from.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Qabul qiluvchi hisob">
          {(id) => (
            <Select id={id} value={toId} onChange={(e) => setToId(e.target.value)}>
              {to.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Summa (soʻm)" className="sm:col-span-2">
          {(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}
        </Field>
        <Field label="Izoh" className="sm:col-span-2">
          {(id) => <Textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
      </div>
      <p className="mt-4 rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info">Pul qabul qiluvchi hisob masʼuli tasdiqlagandan keyin qoldiqqa tushadi.</p>
    </Modal>
  );
}

const yearAgo = () => new Date(Date.parse(TODAY) - 366 * 86_400_000).toISOString().slice(0, 10);

/** Adds a borrowing or repayment, or edits and deletes one when `flow` is given. */
function CashFlowForm({ flow, onClose }: { flow?: CashFlow; onClose: () => void }) {
  const { db } = useDb();
  const L = lookups(db);
  const [creditorId, setCreditorId] = useState(flow?.creditorId ?? db.creditors[0]?.id ?? "");
  const [kind, setKind] = useState<"in" | "out">(flow && flow.amount > 0 ? "out" : "in");
  const [cashType, setCashType] = useState<"Cash" | "Card">(flow && L.account.get(flow.accountId ?? "")?.cashType === "Card" ? "Card" : "Cash");
  const [amount, setAmount] = useState(flow ? String(Math.abs(flow.amount)) : "");
  const [day, setDay] = useState(flow?.date ?? TODAY);
  const [comment, setComment] = useState(flow?.comment ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const account = cashType === "Card" ? db.accounts.find((a) => a.cashType === "Card") : db.accounts.find((a) => a.name === "Bosh hisob");
  const dateOk = Boolean(day) && day <= TODAY && day >= yearAgo();
  return (
    <Modal
      open
      onClose={onClose}
      title={flow ? "Yozuvni tahrirlash" : "Tashqi pul oqimi"}
      footer={
        <>
          {flow &&
            (confirmDelete ? (
              <Button
                variant="danger"
                className="mr-auto"
                onClick={() => {
                  deleteCashFlow(flow.id);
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
            disabled={!Number(amount) || !creditorId || !account || !dateOk}
            onClick={() => {
              const c = { creditorId, kind, cashType, amount: Number(amount), comment: comment.trim() || null, date: day };
              if (flow) updateCashFlow(flow.id, c);
              else addCashFlow(c);
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Qarz beruvchi">
          {(id) => (
            <Select id={id} value={creditorId} onChange={(e) => setCreditorId(e.target.value)}>
              {db.creditors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Amal">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as "in")}>
              <option value="in">Qarz olindi (kassaga kiradi)</option>
              <option value="out">Qarz qaytarildi (kassadan chiqadi)</option>
            </Select>
          )}
        </Field>
        <Field label="Toʻlov shakli" hint={`Hisob: ${account?.name ?? "—"}`}>
          {(id) => (
            <Select id={id} value={cashType} onChange={(e) => setCashType(e.target.value as "Cash")}>
              <option value="Cash">Naqd</option>
              <option value="Card">Karta</option>
            </Select>
          )}
        </Field>
        <Field label="Sana" hint={dateOk ? undefined : "Bugundan bir yil ichida"}>
          {(id) => <Input id={id} type="date" min={yearAgo()} max={TODAY} value={day} onChange={(e) => setDay(e.target.value)} />}
        </Field>
        <Field label="Summa (soʻm)" className="sm:col-span-2">
          {(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}
        </Field>
        <Field label="Izoh" className="sm:col-span-2">
          {(id) => <Textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  );
}
