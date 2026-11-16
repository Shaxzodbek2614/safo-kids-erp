"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgePercent, ExternalLink, Pencil, Phone, Plus, Printer, UserPen } from "lucide-react";
import { contractCharges, setChargeDiscount, updateContract, useDb } from "@/lib/data/store";
import { paymentCashTypes } from "@/lib/data/permissions";
import { contractStatus, financeIndex, groupLabel, lookups, seesAllBranches, studentName, TODAY } from "@/lib/data/calc";
import { STOP_REASONS, type Contract, type ContractStatus } from "@/lib/data/types";
import { MONTHS, cn, date, money, phone } from "@/lib/format";
import { Badge, Button, Field, Input, LinkButton, Modal, Select, Table, Td, Th, type Tone } from "@/components/ui";
import { PersonForm } from "@/components/person-form";

const TONE: Record<ContractStatus, Tone> = { Faol: "success", Rejada: "info", Nofaol: "neutral" };

/** Group, dates and Faol/Nofaol of a contract. Closing sets the end date to today unless another is picked. */
export function EditContract({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const { db } = useDb();
  const closed = Boolean(contract.endDate && contract.endDate <= TODAY);
  const [active, setActive] = useState(!closed);
  const [groupId, setGroupId] = useState(contract.groupId ?? "");
  const [startDate, setStartDate] = useState(contract.startDate);
  const [endDate, setEndDate] = useState(contract.endDate ?? "");
  const [stopReason, setStopReason] = useState(contract.stopReason ?? "");
  const groups = db.groups.filter((g) => g.branchId === contract.branchId && (g.status !== "Nofaol" || g.id === contract.groupId));
  const end = active ? (endDate > TODAY ? endDate : "") : endDate || TODAY;
  const valid = Boolean(startDate) && (!end || (end >= startDate && stopReason));

  return (
    <Modal
      open
      onClose={onClose}
      title="Shartnomani tahrirlash"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              updateContract(contract.id, { groupId: groupId || null, startDate, endDate: end || null, stopReason: end ? stopReason : null });
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Holati" className="sm:col-span-2">
          {(id) => (
            <Select id={id} value={active ? "Faol" : "Nofaol"} onChange={(e) => setActive(e.target.value === "Faol")}>
              <option value="Faol">Faol — bola bogʻchaga qatnaydi</option>
              <option value="Nofaol">Nofaol — shartnoma yopilgan</option>
            </Select>
          )}
        </Field>
        <Field label="Guruh" className="sm:col-span-2">
          {(id) => (
            <Select id={id} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              <option value="">—</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {groupLabel(lookups(db), g.id)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Boshlanish sanasi">{(id) => <Input id={id} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}</Field>
        <Field label={active ? "Rejadagi tugash sanasi" : "Tugash sanasi"} hint={active ? "Ixtiyoriy, kelajakdagi sana" : "Boʻsh qolsa, bugungi sana"}>
          {(id) => <Input id={id} type="date" min={active ? TODAY : startDate} max={active ? undefined : TODAY} value={active ? (endDate > TODAY ? endDate : "") : endDate} onChange={(e) => setEndDate(e.target.value)} />}
        </Field>
        {end && (
          <Field label="Toʻxtatish sababi" className="sm:col-span-2">
            {(id) => (
              <Select id={id} value={stopReason} onChange={(e) => setStopReason(e.target.value)} className={cn(!stopReason && "border-warning")}>
                <option value="">Tanlang…</option>
                {[...new Set([...STOP_REASONS, ...(contract.stopReason ? [contract.stopReason] : [])])].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>
    </Modal>
  );
}

type ChargeLine = Awaited<ReturnType<typeof contractCharges>>[number];

/** Discounts on a contract's monthly charges. */
export function ChargeDiscounts({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const { db, session } = useDb();
  const L = lookups(db);
  const [lines, setLines] = useState<ChargeLine[] | null>(null);
  const [editing, setEditing] = useState<ChargeLine | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [version, setVersion] = useState(0);
  const top = seesAllBranches(session);

  useEffect(() => {
    let live = true;
    contractCharges(contract.id).then((x) => live && setLines(x));
    return () => {
      live = false;
    };
  }, [contract.id, version]);

  const open = (l: ChargeLine) => {
    setEditing(l);
    setAmount(l.discount ? String(l.discount) : "");
    setReason(l.discountReason ?? "");
  };
  const n = Number(amount) || 0;
  const valid = editing && n >= 0 && n <= editing.basePrice && (n === 0 || reason.trim());

  return (
    <Modal open onClose={onClose} wide title={`Chegirma: ${studentName(L, contract.studentId)} № ${contract.number}`}>
      {editing ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm">
            <b>
              {MONTHS[editing.month - 1]} {editing.year}
            </b>{" "}
            · oylik narx {money(editing.basePrice)} · toʻlangan {money(editing.paid)}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Chegirma (soʻm)" hint={`0 dan ${money(editing.basePrice)} gacha. 0 — chegirmani olib tashlash`}>
              {(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />}
            </Field>
            <Field label="Sababi">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Masalan, aka-uka chegirmasi" />}</Field>
          </div>
          <p className="text-[13px] text-muted">
            Yakuniy summa: <b className="text-text">{money(editing.basePrice - Math.min(n, editing.basePrice))}</b>.{" "}
            {top ? "Chegirma darhol kuchga kiradi." : "Chegirma Bosh menejer yoki Admin tasdiqlagach qarzdan ayiriladi."}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Orqaga
            </Button>
            <Button
              disabled={!valid}
              onClick={async () => {
                await setChargeDiscount(editing.id, n, reason.trim() || null);
                setEditing(null);
                setVersion((v) => v + 1);
              }}
            >
              Saqlash
            </Button>
          </div>
        </div>
      ) : lines === null ? (
        <p className="text-sm text-muted">Yuklanmoqda…</p>
      ) : lines.length === 0 ? (
        <p className="text-sm text-muted">Bu shartnomada oylik hisoblanma yoʻq.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Oy</Th>
              <Th right>Narx</Th>
              <Th right>Chegirma</Th>
              <Th right>Yakuniy</Th>
              <Th right>Toʻlangan</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {[...lines].reverse().map((l) => (
              <tr key={l.id}>
                <Td className="font-semibold">
                  {MONTHS[l.month - 1]} {l.year}
                </Td>
                <Td right>{money(l.basePrice)}</Td>
                <Td right>
                  {l.discount ? (
                    <span className="inline-flex items-center gap-2">
                      {money(l.discount)}
                      {l.discountStatus === "Tasdiqlashga" && <Badge tone="warning">Kutmoqda</Badge>}
                    </span>
                  ) : (
                    "—"
                  )}
                </Td>
                <Td right>{money(l.discountStatus === "Tasdiqlashga" ? l.basePrice : l.basePrice - l.discount)}</Td>
                <Td right>{money(l.paid)}</Td>
                <Td className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => open(l)}>
                    <Pencil size={14} aria-hidden="true" /> {l.discount ? "Oʻzgartirish" : "Chegirma"}
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Modal>
  );
}

/** Opened from the contracts list: the main facts and every action in one place, like the lead card. */
export function ContractCard({ contract: c, onClose }: { contract: Contract; onClose: () => void }) {
  const { db, session } = useDb();
  const L = lookups(db);
  const [view, setView] = useState<"card" | "edit" | "person" | "discount">("card");
  const f = financeIndex(db).get(c.id);
  const st = contractStatus(c);
  const s = L.student.get(c.studentId);
  const canPay = paymentCashTypes(session.role, session.userId, db.accounts).length > 0;

  if (view === "edit") return <EditContract contract={c} onClose={onClose} />;
  if (view === "person" && s) return <PersonForm student={s} contact={c} onClose={onClose} />;
  if (view === "discount") return <ChargeDiscounts contract={c} onClose={onClose} />;

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={studentName(L, c.studentId)}
      footer={
        <>
          <LinkButton href={`/shartnomalar/korish?id=${c.id}`} variant="secondary">
            <ExternalLink size={16} aria-hidden="true" /> Toʻliq koʻrish
          </LinkButton>
          {canPay && (
            <LinkButton href={`/tolovlar?yangi=1&shartnoma=${c.id}`}>
              <Plus size={16} aria-hidden="true" /> Toʻlov qabul qilish
            </LinkButton>
          )}
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TONE[st]}>{st}</Badge>
            {c.type === "Grant" && <Badge tone="accent">Grant</Badge>}
            <span className="text-sm text-muted">Shartnoma № {c.number}</span>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-surface-2 p-4 text-sm">
            <dt className="text-muted">Filial</dt>
            <dd className="font-semibold">{L.branch.get(c.branchId)?.name}</dd>
            <dt className="text-muted">Guruh</dt>
            <dd className="font-semibold">{groupLabel(L, c.groupId)}</dd>
            <dt className="text-muted">Boshlangan</dt>
            <dd className="font-semibold">{date(c.startDate)}</dd>
            <dt className="text-muted">Tugagan</dt>
            <dd className="font-semibold">{c.endDate ? `${date(c.endDate)}${c.stopReason ? ` · ${c.stopReason}` : ""}` : "—"}</dd>
            <dt className="text-muted">Manzil</dt>
            <dd className="font-semibold">{c.address || "—"}</dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setView("edit")}>
              <Pencil size={15} aria-hidden="true" /> Holat, guruh, sana
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setView("person")} disabled={!s}>
              <UserPen size={15} aria-hidden="true" /> Bola va ota-ona
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setView("discount")}>
              <BadgePercent size={15} aria-hidden="true" /> Chegirma
            </Button>
            <LinkButton size="sm" variant="secondary" href={`/chop/shartnoma?id=${c.id}`}>
              <Printer size={15} aria-hidden="true" /> Chop etish
            </LinkButton>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              ["Oylik narx", money(f?.monthlyPrice ?? 0), ""],
              ["Toʻlangan", money(f?.paid ?? 0), ""],
              ["Shu oy qarzi", money(f?.monthDebt ?? 0), (f?.monthDebt ?? 0) > 0 ? "text-danger" : ""],
              ["Umumiy qarz", money(f?.debt ?? 0), (f?.debt ?? 0) > 0 ? "text-danger" : "text-success"],
            ].map(([k, v, tone]) => (
              <div key={k} className="rounded-xl border border-border p-3">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className={cn("num mt-1 text-lg font-extrabold", tone)}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              [c.fatherName, "ota", c.fatherPhone],
              [c.motherName, "ona", c.motherPhone],
            ]
              .filter(([, , p]) => p)
              .map(([n, who, p]) => (
                <a key={who} href={`tel:+998${p}`} className="flex items-center gap-3 rounded-xl border border-border p-3 hover:bg-surface-2">
                  <Phone size={18} className="text-primary" aria-hidden="true" />
                  <span className="text-sm">
                    <span className="block font-semibold">
                      {n || (who === "ota" ? "Otasi" : "Onasi")} ({who})
                    </span>
                    <span className="num text-muted">{phone(p)}</span>
                  </span>
                </a>
              ))}
          </div>
          <Link href={`/shartnomalar/korish?id=${c.id}`} className="text-sm font-semibold text-primary hover:underline">
            Davomat, toʻlovlar va oylik hisoblanmalar →
          </Link>
        </div>
      </div>
    </Modal>
  );
}
