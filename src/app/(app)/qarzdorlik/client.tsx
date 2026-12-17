"use client";

import { useState } from "react";
import { BadgePercent, MessageSquare, Phone } from "lucide-react";
import { addDebtComment, useDb } from "@/lib/data/store";
import { paymentCashTypes } from "@/lib/data/permissions";
import { branchScope, contractStatus, financeIndex, groupLabel, lookups, studentName, THIS_MONTH, THIS_YEAR } from "@/lib/data/calc";
import { MONTHS, cn, date, money, phone } from "@/lib/format";
import { Badge, Button, Card, Empty, LinkButton, Modal, PageHeader, SearchInput, Table, Tabs, Td, Textarea, Th } from "@/components/ui";
import type { Contract } from "@/lib/data/types";
import { ExcelButton } from "@/components/excel-button";
import { MonthlyCharges, ContractCard } from "@/components/contract-dialogs";

export default function DebtsPage() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const L = lookups(db);
  const fin = financeIndex(db);
  const [tab, setTab] = useState<"month" | "total" | "months" | "plus">("month");
  const [ym, setYm] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [discountId, setDiscountId] = useState<string | null>(null);
  const [notesId, setNotesId] = useState<string | null>(null);
  const notes = (id: string) => (db.debtComments ?? []).filter((n) => n.contractId === id);
  const [q, setQ] = useState("");

  // Debts per month (AppSheet's "Qarzdorlik (umumiy)" by month), only for the branches in view.
  const inScope = new Set(db.contracts.filter((c) => scope.includes(c.branchId)).map((c) => c.id));
  const owed = (db.monthDebts ?? []).filter((d) => inScope.has(d.contractId));
  const byMonth = [...owed.reduce((m, d) => {
    const k = `${d.year}-${d.month}`;
    const cur = m.get(k) ?? { year: d.year, month: d.month, sum: 0, n: 0 };
    cur.sum += d.final - d.paid;
    cur.n += 1;
    return m.set(k, cur);
  }, new Map<string, { year: number; month: number; sum: number; n: number }>()).values()].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month));
  const nowYm = THIS_YEAR * 12 + THIS_MONTH;
  const latestDue = byMonth.find((m) => m.year * 12 + m.month <= nowYm);
  const pickedYm = ym ?? (latestDue ? `${latestDue.year}-${latestDue.month}` : null);
  const monthDebt = new Map(owed.filter((d) => `${d.year}-${d.month}` === pickedYm).map((d) => [d.contractId, d.final - d.paid]));

  const value = (id: string) => (tab === "month" ? fin.get(id)?.monthDebt ?? 0 : tab === "months" ? monthDebt.get(id) ?? 0 : fin.get(id)?.debt ?? 0);
  // "+" tab: children still studying (closed contracts left out) who paid more than charged so far, shown as positive amounts.
  const plus = tab === "plus";
  const shown = (id: string) => (plus ? -value(id) : value(id));
  const debtors = db.contracts
    .filter((c) => scope.includes(c.branchId) && value(c.id) !== 0 && (!plus || contractStatus(c) !== "Nofaol"));
  const rows = debtors
    .filter((c) => shown(c.id) > 0)
    .filter((c) => !q || `${studentName(L, c.studentId)} ${c.fatherName}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => shown(b.id) - shown(a.id));

  return (
    <>
      <PageHeader title="Qarzdorlik" subtitle="Toʻlov qilinmagan shartnomalar, filial boʻyicha" actions={<ExcelButton name="qarzdorlik" />} />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {db.branches
          .filter((b) => scope.includes(b.id))
          .map((b) => {
            // Net of overpayments, the same total AppSheet shows.
            const list = debtors.filter((c) => c.branchId === b.id);
            const over = list.filter((c) => value(c.id) < 0);
            return (
              <Card key={b.id} className="p-5">
                <p className="text-[13px] font-semibold text-muted">{b.name}</p>
                {plus ? (
                  <>
                    <p className="num mt-2 text-xl font-extrabold text-success sm:text-2xl">+{money(over.reduce((s, c) => s - value(c.id), 0))}</p>
                    <p className="mt-1 text-[13px] text-muted">{over.length} ta bola oldindan toʻlagan</p>
                  </>
                ) : (
                  <>
                    <p className="num mt-2 text-xl font-extrabold text-danger sm:text-2xl">{money(list.reduce((s, c) => s + value(c.id), 0))}</p>
                    <p className="mt-1 text-[13px] text-muted">{list.filter((c) => value(c.id) > 0).length} ta qarzdor</p>
                  </>
                )}
              </Card>
            );
          })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: "month", label: `Shu oy (${MONTHS[THIS_MONTH - 1]})` },
              { value: "total", label: "Umumiy qarz" },
              { value: "months", label: "Oylar boʻyicha" },
              { value: "plus", label: "Ortiqcha toʻlov (+)" },
            ]}
          />
          <SearchInput value={q} onChange={setQ} placeholder="Bola yoki ota-ona ismi" />
        </div>
        {tab === "months" && (
          <div className="flex flex-wrap gap-2 border-b border-border p-4">
            {byMonth.length === 0 && <p className="text-sm text-muted">Hech bir oyda qarz yoʻq</p>}
            {byMonth.map((m) => {
              const k = `${m.year}-${m.month}`;
              const future = m.year * 12 + m.month > nowYm;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={pickedYm === k}
                  onClick={() => setYm(k)}
                  className={`rounded-xl border px-3 py-2 text-left text-sm ${pickedYm === k ? "border-primary bg-primary-soft text-primary-ink" : "border-border-strong hover:bg-surface-2"}`}
                >
                  <span className="block font-semibold">
                    {MONTHS[m.month - 1]} {m.year}
                    {future && <span className="font-normal text-muted"> · oldindan</span>}
                  </span>
                  <span className="num block font-extrabold text-danger">{money(m.sum)}</span>
                  <span className="block text-xs text-muted">{m.n} ta bola</span>
                </button>
              );
            })}
          </div>
        )}
        {rows.length === 0 ? (
          <Empty title={plus ? "Ortiqcha toʻlagan bola yoʻq" : "Qarzdor yoʻq"} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Tarbiyalanuvchi</Th>
                <Th>Guruh</Th>
                <Th right>Oylik narx</Th>
                <Th right>{tab === "month" ? "Shu oy qarzi" : tab === "months" ? "Shu oy uchun qarz" : plus ? "Ortiqcha toʻlov" : "Jami qarz"}</Th>
                <Th>Ota-ona</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 300).map((c) => (
                <tr key={c.id} className="hover:bg-surface-2">
                  <Td>
                    <button type="button" onClick={() => setOpenId(c.id)} className="text-left font-semibold hover:text-primary">
                      {studentName(L, c.studentId)}
                    </button>
                    <p className="text-xs text-muted">
                      № {c.number} · {L.branch.get(c.branchId)?.name}
                      {contractStatus(c) === "Nofaol" && " · shartnoma yopilgan"}
                    </p>
                    {(() => {
                      const last = notes(c.id).at(-1);
                      return last ? (
                        <button type="button" onClick={() => setNotesId(c.id)} className="mt-1 flex max-w-56 items-start gap-1 text-left text-xs text-text hover:text-primary">
                          <MessageSquare size={13} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                          <span className="line-clamp-2">
                            {last.text} <span className="text-muted">· {date(last.createdAt)}</span>
                          </span>
                        </button>
                      ) : null;
                    })()}
                  </Td>
                  <Td className="max-w-44 truncate">{groupLabel(L, c.groupId)}</Td>
                  <Td right>{money(fin.get(c.id)?.monthlyPrice ?? 0)}</Td>
                  <Td right className={cn("font-bold", plus ? "text-success" : "text-danger")}>
                    {plus ? `+${money(shown(c.id))}` : money(value(c.id))}
                    {tab === "total" && (fin.get(c.id)?.debt ?? 0) > (fin.get(c.id)?.monthlyPrice ?? 0) && (
                      <Badge tone="danger" className="ml-2">
                        1 oydan koʻp
                      </Badge>
                    )}
                  </Td>
                  <Td className="max-w-48">
                    <p className="truncate">{c.fatherName}</p>
                    <p className="text-xs text-muted">{phone(c.fatherPhone)}</p>
                  </Td>
                  <Td>
                    <div className="flex justify-end gap-2">
                      <a href={`tel:+998${c.fatherPhone}`} aria-label={`${c.fatherName}ga qoʻngʻiroq`} className="inline-flex size-9 items-center justify-center rounded-lg border border-border text-primary hover:bg-primary-soft">
                        <Phone size={16} aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setNotesId(c.id)}
                        aria-label={`Izohlar${notes(c.id).length ? `, ${notes(c.id).length} ta` : ""}`}
                        title="Izoh"
                        className="relative inline-flex size-9 items-center justify-center rounded-lg border border-border text-primary hover:bg-primary-soft"
                      >
                        <MessageSquare size={16} aria-hidden="true" />
                        {notes(c.id).length > 0 && (
                          <span className="num absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-bold text-white">{notes(c.id).length}</span>
                        )}
                      </button>
                      <Button size="sm" variant="secondary" onClick={() => setDiscountId(c.id)}>
                        <BadgePercent size={15} aria-hidden="true" /> Oylik summa
                      </Button>
                      {(contractStatus(c) !== "Nofaol" || (fin.get(c.id)?.debt ?? 0) > 0) && paymentCashTypes(session.role, session.userId, db.accounts).length > 0 && (
                        <LinkButton href={`/tolovlar?yangi=1&shartnoma=${c.id}`} size="sm" variant="secondary">
                          Toʻlov
                        </LinkButton>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {(() => {
        const c = db.contracts.find((x) => x.id === openId);
        return c ? <ContractCard key={c.id} contract={c} onClose={() => setOpenId(null)} /> : null;
      })()}
      {(() => {
        const c = db.contracts.find((x) => x.id === discountId);
        return c ? <MonthlyCharges key={c.id} contract={c} onClose={() => setDiscountId(null)} /> : null;
      })()}
      {(() => {
        const c = db.contracts.find((x) => x.id === notesId);
        return c ? <DebtNotes key={c.id} contract={c} onClose={() => setNotesId(null)} /> : null;
      })()}
    </>
  );
}

/** Notes on a debtor: call results, promised payment dates. */
function DebtNotes({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const { db } = useDb();
  const L = lookups(db);
  const [text, setText] = useState("");
  const list = (db.debtComments ?? []).filter((n) => n.contractId === contract.id);

  return (
    <Modal open onClose={onClose} title={`Izohlar — ${studentName(L, contract.studentId)}`}>
      <ul className="flex flex-col gap-3">
        {list.length === 0 && <li className="text-sm text-muted">Hali izoh yoʻq</li>}
        {list.map((n) => (
          <li key={n.id} className="rounded-xl bg-surface-2 p-3 text-sm">
            <p className="whitespace-pre-wrap">{n.text}</p>
            <p className="mt-1 text-xs text-muted">
              {L.user.get(n.createdBy ?? "")?.fullName ?? "—"} · {date(n.createdAt)}
            </p>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          addDebtComment(contract.id, text.trim());
          setText("");
        }}
      >
        <label htmlFor="debt-note" className="sr-only">
          Yangi izoh
        </label>
        <Textarea id="debt-note" value={text} onChange={(e) => setText(e.target.value)} placeholder="Masalan: 20-noyabrda toʻlashini aytdi" />
        <Button type="submit" variant="secondary" className="self-end" disabled={!text.trim()}>
          Izoh qoʻshish
        </Button>
      </form>
    </Modal>
  );
}
