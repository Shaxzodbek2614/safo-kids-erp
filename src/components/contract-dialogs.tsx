"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgePercent, ExternalLink, Pencil, Phone, Plus, Printer, UserPen } from "lucide-react";
import { contractCharges, saveCharge, updateContract, useDb } from "@/lib/data/store";
import { canSetContractTerms, paymentCashTypes } from "@/lib/data/permissions";
import { contractStatus, financeIndex, groupLabel, lookups, seesAllBranches, studentName, TODAY } from "@/lib/data/calc";
import { STOP_REASONS, type Contract, type ContractStatus } from "@/lib/data/types";
import { MONTHS, cn, date, money, phone } from "@/lib/format";
import { Badge, Button, Field, Input, LinkButton, Modal, Select, Table, Td, Textarea, Th, type Tone } from "@/components/ui";
import { PersonForm } from "@/components/person-form";

const TONE: Record<ContractStatus, Tone> = { Faol: "success", Rejada: "info", Nofaol: "neutral" };

/** Group, dates and Faol/Nofaol of a contract. Closing sets the end date to today unless another is picked. */
export function EditContract({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const { db, session } = useDb();
  const me = db.users.find((u) => u.id === session.userId);
  const [branchId, setBranchId] = useState(contract.branchId);
  const branches = db.branches.filter((b) => b.id === contract.branchId || seesAllBranches(session) || me?.branchIds.includes(b.id));
  const closed = Boolean(contract.endDate && contract.endDate <= TODAY);
  const [active, setActive] = useState(!closed);
  const [groupId, setGroupId] = useState(contract.groupId ?? "");
  const [startDate, setStartDate] = useState(contract.startDate);
  const [endDate, setEndDate] = useState(contract.endDate ?? "");
  const [stopReason, setStopReason] = useState(contract.stopReason ?? "");
  const [comment, setComment] = useState(contract.comment ?? "");
  const [type, setType] = useState(contract.type);
  const [fixed, setFixed] = useState(contract.fixedDiscount ? String(contract.fixedDiscount) : "");
  const [fixedReason, setFixedReason] = useState(contract.fixedDiscountReason ?? "");
  const groups = db.groups.filter((g) => g.branchId === branchId && (g.status !== "Nofaol" || g.id === contract.groupId));
  const end = active ? (endDate > TODAY ? endDate : "") : endDate || TODAY;
  const fixedNum = Number(fixed.replace(/\D/g, "")) || 0;
  const valid = Boolean(startDate) && (!end || (end >= startDate && stopReason)) && (fixedNum === 0 || fixedReason.trim().length > 0);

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
              updateContract(contract.id, { branchId, groupId: groupId || null, startDate, endDate: end || null, stopReason: end ? stopReason : null, comment: comment.trim() || null, type, ...(canSetContractTerms(session.role) ? { fixedDiscount: fixedNum, fixedDiscountReason: fixedNum > 0 ? fixedReason.trim() : null } : {}) });
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {canSetContractTerms(session.role) && (
          <Field label="Turi" className="sm:col-span-2" hint={type === "Grant" ? "Grant: har oy boshida avtomatik hisoblanma yaratilmaydi, oylik toʻlov yoʻq" : "Toʻlovli: har oy boshida filial narxi boʻyicha hisoblanma yaratiladi"}>
            {(id) => (
              <Select id={id} value={type} onChange={(e) => setType(e.target.value)}>
                <option value="Pullik">Toʻlovli (Pullik)</option>
                <option value="Grant">Grant — doimiy bepul</option>
              </Select>
            )}
          </Field>
        )}
        {canSetContractTerms(session.role) && type !== "Grant" && (
          <>
            <Field label="Doimiy chegirma (oyiga, soʻm)" hint="Narxdan AYRILADIGAN summa (toʻlanadigan narx emas): toʻlov = narx − chegirma. Shu oydan boshlab qoʻllanadi, oldingi oylarga tegmaydi; har oy boshida avtomatik. Boʻsh = chegirma yoʻq">
              {(id) => <Input id={id} inputMode="numeric" value={fixed} onChange={(e) => setFixed(e.target.value.replace(/\D/g, ""))} placeholder="Masalan, 100000" />}
            </Field>
            <Field label="Chegirma sababi">{(id) => <Input id={id} value={fixedReason} onChange={(e) => setFixedReason(e.target.value)} disabled={fixedNum === 0} className={cn(fixedNum > 0 && !fixedReason.trim() && "border-warning")} />}</Field>
          </>
        )}
        <Field label="Holati" className="sm:col-span-2">
          {(id) => (
            <Select id={id} value={active ? "Faol" : "Nofaol"} onChange={(e) => setActive(e.target.value === "Faol")}>
              <option value="Faol">Faol — bola bogʻchaga qatnaydi</option>
              <option value="Nofaol">Nofaol — shartnoma yopilgan</option>
            </Select>
          )}
        </Field>
        <Field
          label="Filial"
          className="sm:col-span-2"
          hint={branchId !== contract.branchId ? "Shartnoma, uning oylik summalari va toʻlovlari shu filialga oʻtadi. Bola boshqa filialga koʻchsa, eskisini yopib yangi shartnoma tuzing." : undefined}
        >
          {(id) => (
            <Select
              id={id}
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value);
                setGroupId(e.target.value === contract.branchId ? (contract.groupId ?? "") : "");
              }}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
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
        <Field label="Izoh" className="sm:col-span-2">
          {(id) => <Textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Masalan, nima sababdan toʻxtatildi, kim bilan gaplashildi" />}
        </Field>
      </div>
    </Modal>
  );
}

type ChargeLine = Awaited<ReturnType<typeof contractCharges>>[number];

const monthOptions = () => {
  const y = Number(TODAY.slice(0, 4));
  const out: { year: number; month: number }[] = [];
  for (const year of [y - 1, y, y + 1]) for (let month = 1; month <= 12; month++) out.push({ year, month });
  return out;
};

/** The monthly charges of a contract: add a month, change its price or discount (AppSheet's "Oylik summa biriktirish"). */
export function MonthlyCharges({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const { db, session } = useDb();
  const L = lookups(db);
  const [lines, setLines] = useState<ChargeLine[] | null>(null);
  const [form, setForm] = useState<{ id: string | null; ym: string; price: string; discount: string; reason: string } | null>(null);
  const [version, setVersion] = useState(0);
  const top = seesAllBranches(session);

  useEffect(() => {
    let live = true;
    contractCharges(contract.id).then((x) => live && setLines(x));
    return () => {
      live = false;
    };
  }, [contract.id, version]);

  const thisYm = `${TODAY.slice(0, 4)}-${Number(TODAY.slice(5, 7))}`;
  const taken = new Set((lines ?? []).map((l) => `${l.year}-${l.month}`));
  const coursePrice = (y: number, m: number) => db.coursePrices.find((p) => p.branchId === contract.branchId && p.year === y && p.month === m)?.price;
  const lastPrice = lines?.at(-1)?.basePrice ?? 0;

  const openNew = () => {
    // The first month from now on that has no charge yet (compared as numbers, not text).
    const now = Number(TODAY.slice(0, 4)) * 12 + Number(TODAY.slice(5, 7));
    const free = monthOptions().find((o) => o.year * 12 + o.month >= now && !taken.has(`${o.year}-${o.month}`));
    const ym = free ? `${free.year}-${free.month}` : thisYm;
    const [y, m] = ym.split("-").map(Number);
    setForm({ id: null, ym, price: String(coursePrice(y, m) ?? lastPrice ?? ""), discount: "", reason: "" });
  };
  const openEdit = (l: ChargeLine) => setForm({ id: l.id, ym: `${l.year}-${l.month}`, price: String(l.basePrice), discount: l.discount ? String(l.discount) : "", reason: l.discountReason ?? "" });

  const price = Number(form?.price) || 0;
  const disc = Number(form?.discount) || 0;
  const clash = form && !form.id && taken.has(form.ym);
  const valid = form && form.price !== "" && disc >= 0 && disc <= price && (disc === 0 || form.reason.trim()) && !clash;

  return (
    <Modal open onClose={onClose} wide title={`Oylik summalar: ${studentName(L, contract.studentId)} № ${contract.number}`}>
      {form ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Oy">
              {(id) => (
                <Select
                  id={id}
                  value={form.ym}
                  disabled={Boolean(form.id)}
                  onChange={(e) => {
                    const [y, m] = e.target.value.split("-").map(Number);
                    setForm({ ...form, ym: e.target.value, price: form.price || String(coursePrice(y, m) ?? lastPrice) });
                  }}
                  className={cn(clash && "border-danger")}
                >
                  {monthOptions().map((o) => (
                    <option key={`${o.year}-${o.month}`} value={`${o.year}-${o.month}`}>
                      {MONTHS[o.month - 1]} {o.year}
                      {!form.id && taken.has(`${o.year}-${o.month}`) ? " — bor" : ""}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Asl narx (soʻm)">{(id) => <Input id={id} inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/\D/g, "") })} />}</Field>
            <Field label="Chegirma (soʻm)" hint="0 — chegirmasiz">
              {(id) => <Input id={id} inputMode="numeric" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value.replace(/\D/g, "") })} className={cn(disc > price && "border-danger")} />}
            </Field>
            <Field label="Chegirma sababi">{(id) => <Input id={id} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Masalan, aka-uka chegirmasi" />}</Field>
          </div>
          {clash && <p className="text-[13px] text-danger">Bu oy uchun hisoblanma allaqachon bor — roʻyxatdan oʻsha oyni tahrirlang.</p>}
          <p className="text-[13px] text-muted">
            Yakuniy summa: <b className="text-text">{money(Math.max(price - disc, 0))}</b>.{" "}
            {disc > 0 && (top ? "Chegirma darhol kuchga kiradi." : "Chegirma Bosh menejer yoki Admin tasdiqlagach qarzdan ayiriladi.")}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setForm(null)}>
              Orqaga
            </Button>
            <Button
              disabled={!valid}
              onClick={async () => {
                const [year, month] = form.ym.split("-").map(Number);
                await saveCharge({ id: form.id, contractId: contract.id, year, month, basePrice: price, discount: disc, reason: form.reason.trim() || null });
                setForm(null);
                setVersion((v) => v + 1);
              }}
            >
              Saqlash
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted">Har oy uchun narx, chegirma va toʻlangan summa</p>
            <Button size="sm" onClick={openNew} disabled={lines === null}>
              <Plus size={15} aria-hidden="true" /> Oy qoʻshish
            </Button>
          </div>
          {lines === null ? (
            <p className="text-sm text-muted">Yuklanmoqda…</p>
          ) : lines.length === 0 ? (
            <p className="text-sm text-muted">Bu shartnomada oylik hisoblanma yoʻq. “Oy qoʻshish” bilan yarating.</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Oy</Th>
                  <Th right>Narx</Th>
                  <Th right>Chegirma</Th>
                  <Th right>Yakuniy</Th>
                  <Th right>Toʻlangan</Th>
                  <Th right>Qarz</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {[...lines].reverse().map((l) => {
                  const final = l.discountStatus === "Tasdiqlashga" ? l.basePrice : l.basePrice - l.discount;
                  return (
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
                      <Td right>{money(final)}</Td>
                      <Td right>{money(l.paid)}</Td>
                      <Td right className={final - l.paid > 0 ? "font-bold text-danger" : "text-muted"}>
                        {money(Math.max(final - l.paid, 0))}
                      </Td>
                      <Td className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(l)}>
                          <Pencil size={14} aria-hidden="true" /> Tahrirlash
                        </Button>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>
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
  const canPay = (st !== "Nofaol" || (f?.debt ?? 0) > 0) && paymentCashTypes(session.role, session.userId, db.accounts).length > 0;

  if (view === "edit") return <EditContract contract={c} onClose={onClose} />;
  if (view === "person" && s) return <PersonForm student={s} contact={c} onClose={onClose} />;
  if (view === "discount") return <MonthlyCharges contract={c} onClose={onClose} />;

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
            {c.comment && (
              <>
                <dt className="text-muted">Izoh</dt>
                <dd>{c.comment}</dd>
              </>
            )}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setView("edit")}>
              <Pencil size={15} aria-hidden="true" /> Holat, guruh, sana
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setView("person")} disabled={!s}>
              <UserPen size={15} aria-hidden="true" /> Bola va ota-ona
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setView("discount")}>
              <BadgePercent size={15} aria-hidden="true" /> Oylik summa, chegirma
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
