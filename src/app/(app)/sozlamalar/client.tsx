"use client";

import { useState, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { removeUser, runMonthlyCharges, saveBranch, saveDiscountType, saveExpenseCategory, saveGroup, saveLeadSource, saveRoom, requestTelegramTest, saveUser, setCoursePrice, setLessonDays, setTelegramReport, useDb } from "@/lib/data/store";
import { gradePeriods, gradeStats, lookups, THIS_YEAR, TODAY } from "@/lib/data/calc";
import { MONTHS, money, phone, percent } from "@/lib/format";
import { THIS_MONTH } from "@/lib/today";
import { ROLES, STATUSES, type Branch, type DiscountType, type ExpenseCategory, type Group, type LeadSource, type Room, type User } from "@/lib/data/types";
import { Avatar, Badge, Button, Card, Field, Input, Modal, PageHeader, Progress, Select, Table, Tabs, Td, Th } from "@/components/ui";

type Tab = "branches" | "users" | "rooms" | "groups" | "prices" | "days" | "discounts" | "categories" | "sources" | "telegram";

/** What the edit dialog is open for; a null row means a new one. */
type Edit =
  | { kind: "branch"; row: Branch | null }
  | { kind: "room"; row: Room | null }
  | { kind: "group"; row: Group | null }
  | { kind: "source"; row: LeadSource | null }
  | { kind: "discount"; row: DiscountType | null }
  | { kind: "category"; row: ExpenseCategory | null };

const WEEKDAYS = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"];
const RECIPIENTS = ["Metodist", "Bosh menejer", "Guruh ustozi"];

export default function SettingsPage() {
  const { db, session } = useDb();
  const L = lookups(db);
  const [tab, setTab] = useState<Tab>("branches");
  const [removing, setRemoving] = useState<User | null>(null);
  const [branchId, setBranchId] = useState(db.branches[0].id);
  const [editUser, setEditUser] = useState<User | "new" | null>(null);
  const [editPrice, setEditPrice] = useState<{ month: number; price: number } | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [year, setYear] = useState(THIS_YEAR);
  const [chargeResult, setChargeResult] = useState<string | null>(null);

  const head = (title: string, action?: ReactNode) => (
    <div className="flex items-center justify-between gap-3 border-b border-border p-4">
      <h2 className="font-bold">{title}</h2>
      {action}
    </div>
  );

  const addButton = (onClick: () => void) => (
    <Button size="sm" variant="secondary" onClick={onClick}>
      <Plus size={15} aria-hidden="true" /> Qoʻshish
    </Button>
  );
  const editButton = (label: string, onClick: () => void) => (
    <Button size="sm" variant="ghost" aria-label={`${label}ni tahrirlash`} onClick={onClick}>
      <Pencil size={15} aria-hidden="true" />
    </Button>
  );
  const statusBadge = (v: string) => <Badge tone={v === "Faol" ? "success" : "neutral"}>{v}</Badge>;

  const branchFilter = (
    <div className="flex flex-wrap gap-2 border-b border-border p-4">
      {db.branches.map((b) => (
        <button
          key={b.id}
          type="button"
          aria-pressed={branchId === b.id}
          onClick={() => setBranchId(b.id)}
          className={`h-9 rounded-lg border px-3 text-sm font-semibold ${branchId === b.id ? "border-primary bg-primary-soft text-primary-ink" : "border-border-strong text-muted"}`}
        >
          {b.name}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader title="Sozlamalar" subtitle="Maʼlumotnomalar va foydalanuvchilar" />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        items={[
          { value: "branches", label: "Filiallar", count: db.branches.length },
          { value: "users", label: "Foydalanuvchilar", count: db.users.filter((u) => u.active).length },
          { value: "rooms", label: "Xonalar", count: db.rooms.length },
          { value: "groups", label: "Guruhlar", count: db.groups.length },
          { value: "prices", label: "Oylik narx" },
          { value: "days", label: "Dars kunlari" },
          { value: "discounts", label: "Chegirma turlari", count: db.discountTypes.length },
          { value: "categories", label: "Xarajat kategoriyalari", count: db.expenseCategories.length },
          { value: "sources", label: "Lid manbalari", count: db.leadSources.length },
          { value: "telegram", label: "Telegram hisobot" },
        ]}
      />
      <Card>
        {tab === "telegram" && <TelegramReport />}
        {tab === "branches" && (
          <>
            {head("Filiallar", addButton(() => setEdit({ kind: "branch", row: null })))}
            <Table>
              <thead>
                <tr>
                  <Th>Nomi</Th>
                  <Th>Kassasi</Th>
                  <Th right>Guruhlar</Th>
                  <Th right>Xonalar</Th>
                  <Th>Status</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {db.branches.map((b) => (
                  <tr key={b.id}>
                    <Td className="font-semibold">{b.name}</Td>
                    <Td>{L.account.get(b.accountId)?.name}</Td>
                    <Td right>{db.groups.filter((g) => g.branchId === b.id).length}</Td>
                    <Td right>{db.rooms.filter((r) => r.branchId === b.id).length}</Td>
                    <Td>{statusBadge(b.status)}</Td>
                    <Td className="text-right">{editButton(b.name, () => setEdit({ kind: "branch", row: b }))}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
        {tab === "users" && (
          <>
            {head(
              "Foydalanuvchilar",
              <Button size="sm" variant="secondary" onClick={() => setEditUser("new")}>
                <Plus size={15} aria-hidden="true" /> Qoʻshish
              </Button>,
            )}
            <Table>
              <thead>
                <tr>
                  <Th>Ism</Th>
                  <Th />
                  <Th>Lavozim</Th>
                  <Th>Filial</Th>
                  <Th>Telefon</Th>
                  <Th>Email</Th>
                  <Th right>KPI</Th>
                </tr>
              </thead>
              <tbody>
                {db.users
                  .filter((u) => u.active)
                  .map((u) => (
                  <tr key={u.id}>
                    <Td>
                      <button type="button" onClick={() => setEditUser(u)} className="flex items-center gap-3 text-left hover:text-primary">
                        <Avatar name={u.fullName || "?"} className="size-8 text-xs" />
                        <span className="font-semibold">{u.fullName || <span className="text-muted">(ismsiz)</span>}</span>
                      </button>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <Button size="sm" variant="ghost" aria-label={`${u.fullName || "Ismsiz xodim"}ni tahrirlash`} onClick={() => setEditUser(u)}>
                        <Pencil size={15} aria-hidden="true" />
                      </Button>
                      {u.id !== session.userId && (u.role !== "Admin" || session.role === "Admin") && (
                        <Button size="sm" variant="ghost" className="hover:text-danger" aria-label={`${u.fullName || "Ismsiz xodim"}ni oʻchirish`} onClick={() => setRemoving(u)}>
                          <Trash2 size={15} aria-hidden="true" />
                        </Button>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={u.role === "Admin" ? "danger" : u.role === "Bosh menejer" ? "accent" : u.role.startsWith("Admin") ? "info" : "neutral"}>{u.role}</Badge>
                    </Td>
                    <Td>{u.branchIds.length ? u.branchIds.map((b) => L.branch.get(b)?.name).join(", ") : "Barchasi"}</Td>
                    <Td className="num">{phone(u.phone)}</Td>
                    <Td className="text-muted">{u.email ?? "Tizimga kirmaydi"}</Td>
                    <Td right>{u.kpi ? percent(u.kpi) : "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
        {tab === "rooms" && (
          <>
            {head("Xonalar", addButton(() => setEdit({ kind: "room", row: null })))}
            <Table>
              <thead>
                <tr>
                  <Th>Filial</Th>
                  <Th>Xona</Th>
                  <Th right>Sigʻimi</Th>
                  <Th>Biriktirilgan guruh</Th>
                  <Th>Status</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {db.rooms.map((r) => (
                  <tr key={r.id}>
                    <Td>{L.branch.get(r.branchId)?.name}</Td>
                    <Td className="font-semibold">{r.name}</Td>
                    <Td right>{r.capacity}</Td>
                    <Td>{db.groups.find((g) => g.roomId === r.id)?.name ?? <span className="text-muted">Boʻsh</span>}</Td>
                    <Td>{statusBadge(r.status)}</Td>
                    <Td className="text-right">{editButton(r.name, () => setEdit({ kind: "room", row: r }))}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
        {tab === "groups" && (
          <>
            {head("Guruhlar", addButton(() => setEdit({ kind: "group", row: null })))}
            <Table>
              <thead>
                <tr>
                  <Th>Filial</Th>
                  <Th>Guruh</Th>
                  <Th>Ustoz</Th>
                  <Th>Yordamchi</Th>
                  <Th>Xona</Th>
                  <Th>Status</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {[...db.groups]
                  .sort((a, b) => (L.branch.get(a.branchId)?.name ?? "").localeCompare(L.branch.get(b.branchId)?.name ?? "") || a.name.localeCompare(b.name))
                  .map((g) => (
                    <tr key={g.id}>
                      <Td>{L.branch.get(g.branchId)?.name}</Td>
                      <Td className="font-semibold">{g.name}</Td>
                      <Td>{L.user.get(g.teacherId)?.fullName ?? <span className="text-muted">—</span>}</Td>
                      <Td>{L.user.get(g.supporterId)?.fullName ?? <span className="text-muted">—</span>}</Td>
                      <Td>{L.room.get(g.roomId)?.name ?? <span className="text-muted">—</span>}</Td>
                      <Td>{statusBadge(g.status)}</Td>
                      <Td className="text-right">{editButton(g.name, () => setEdit({ kind: "group", row: g }))}</Td>
                    </tr>
                  ))}
              </tbody>
            </Table>
          </>
        )}
        {(tab === "prices" || tab === "days") && (
          <>
            {head(
              tab === "prices" ? `Oylik narx, ${year}` : `Oydagi dars kunlari, ${year}`,
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="year" className="sr-only">
                  Yil
                </label>
                <Select id="year" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-28">
                  {[THIS_YEAR - 1, THIS_YEAR, THIS_YEAR + 1].map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </Select>
                {tab === "prices" && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    const r = await runMonthlyCharges();
                    if (r) setChargeResult(`${MONTHS[THIS_MONTH - 1]}: ${r.created} ta hisoblanma yaratildi${r.branchesWithoutPrice.length ? `, ${r.branchesWithoutPrice.length} ta filialda narx yoʻq` : ""}`);
                  }}
                >
                  Shu oy hisoblanmalarini yaratish
                </Button>
                )}
              </div>,
            )}
            {chargeResult && tab === "prices" && <p className="border-b border-border bg-success-soft px-4 py-2 text-sm text-success">{chargeResult}</p>}
            {branchFilter}
            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
              {MONTHS.map((m, i) => {
                const v =
                  tab === "prices"
                    ? db.coursePrices.find((p) => p.branchId === branchId && p.year === year && p.month === i + 1)?.price
                    : db.lessonDays.find((p) => p.branchId === branchId && p.year === year && p.month === i + 1)?.days;
                return (
                  <button key={m} type="button" onClick={() => setEditPrice({ month: i + 1, price: v ?? 0 })} className="rounded-xl border border-border p-3 text-left hover:border-primary">
                    <span className="block text-xs font-semibold text-muted">{m}</span>
                    <span className="num mt-1 block font-extrabold">{v === undefined ? "—" : tab === "prices" ? money(v) : `${v} kun`}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {tab === "discounts" && (
          <>
            {head("Chegirma turlari", addButton(() => setEdit({ kind: "discount", row: null })))}
            <Table>
              <thead>
                <tr>
                  <Th>Nomi</Th>
                  <Th right>Eng koʻp miqdori</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {db.discountTypes.map((d) => (
                  <tr key={d.id}>
                    <Td className="font-semibold">{d.name}</Td>
                    <Td right>{money(d.maxAmount)}</Td>
                    <Td className="text-right">{editButton(d.name, () => setEdit({ kind: "discount", row: d }))}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
        {tab === "categories" && (
          <>
            {head("Xarajat kategoriyalari", addButton(() => setEdit({ kind: "category", row: null })))}
            <Table>
              <thead>
                <tr>
                  <Th>Nomi</Th>
                  <Th>Kim kirita oladi</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {db.expenseCategories.map((c) => (
                  <tr key={c.id}>
                    <Td className="font-semibold">{c.name}</Td>
                    <Td className="text-muted">{c.allowedRoles.length ? c.allowedRoles.join(", ") : "Hech kim"}</Td>
                    <Td className="text-right">{editButton(c.name, () => setEdit({ kind: "category", row: c }))}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
        {tab === "sources" && (
          <>
            {head("Lid manbalari", addButton(() => setEdit({ kind: "source", row: null })))}
            <Table>
              <thead>
                <tr>
                  <Th>Nomi</Th>
                  <Th right>Lidlar</Th>
                  <Th right>Shartnomaga aylangan</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {db.leadSources.map((s) => {
                  const ls = db.leads.filter((l) => l.sourceId === s.id);
                  const won = ls.filter((l) => l.status.startsWith("5")).length;
                  return (
                    <tr key={s.id}>
                      <Td className="font-semibold">{s.name}</Td>
                      <Td right>{ls.length}</Td>
                      <Td right>
                        {won} ({percent(ls.length ? won / ls.length : 0)})
                      </Td>
                      <Td className="text-right">{editButton(s.name, () => setEdit({ kind: "source", row: s }))}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </>
        )}
      </Card>
      {removing && (
        <Modal
          open
          onClose={() => setRemoving(null)}
          title="Xodimni oʻchirish"
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                Bekor qilish
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  removeUser(removing.id);
                  setRemoving(null);
                }}
              >
                Oʻchirish
              </Button>
            </>
          }
        >
          <p className="text-sm">
            <b>{removing.fullName || "Ismsiz xodim"}</b> ({removing.role}) roʻyxatdan olib tashlanadi va tizimga kira olmaydi.
          </p>
          <p className="mt-2 text-sm text-muted">Uning eski toʻlov, davomat va oylik yozuvlari oʻchmaydi, ularda ismi koʻrinib turadi.</p>
        </Modal>
      )}
      {editUser && <UserForm key={editUser === "new" ? "new" : editUser.id} user={editUser === "new" ? null : editUser} onClose={() => setEditUser(null)} />}
      {editPrice && <NumberForm kind={tab === "days" ? "days" : "price"} branchId={branchId} year={year} month={editPrice.month} value={editPrice.price} onClose={() => setEditPrice(null)} />}
      {edit && <EditForm key={`${edit.kind}:${edit.row?.id ?? "new"}`} edit={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function TelegramReport() {
  const { db, session } = useDb();
  const t = db.telegramReport;
  const g = db.groups[1] ?? db.groups[0];
  const bot = db.telegram?.bot ?? null;
  const linked = new Set(db.telegram?.linked ?? []);
  const [asked, setAsked] = useState(false);
  // Who the report is meant for, and whether each of them has linked Telegram.
  const teacherIds = new Set(db.groups.filter((x) => x.status !== "Nofaol").map((x) => x.teacherId));
  const targets = db.users.filter((u) => u.active).filter((u) => (t.recipients.includes("Metodist") && u.role === "Metodist") || (t.recipients.includes("Bosh menejer") && u.role === "Bosh menejer") || (t.recipients.includes("Guruh ustozi") && teacherIds.has(u.id)));
  if (!g) return <p className="p-5 text-sm text-muted">Guruh yoʻq</p>;
  const p = gradePeriods(TODAY, "week");
  const bars = [
    { label: "Odat, bu hafta", s: gradeStats(db, g.id, "habit", p.cur) },
    { label: "Odat, oʻtgan hafta", s: gradeStats(db, g.id, "habit", p.prev) },
    { label: "Sheʼr, bu hafta", s: gradeStats(db, g.id, "poem", p.cur) },
    { label: "Sheʼr, oʻtgan hafta", s: gradeStats(db, g.id, "poem", p.prev) },
  ];
  return (
    <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="font-bold">Haftalik baholash hisoboti</h2>
          <p className="mt-1 text-sm text-muted">Har bir guruh natijasi diagramma koʻrinishida Telegram bot orqali yuboriladi.</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Hafta kuni">
            {(id) => (
              <Select id={id} value={t.weekday} onChange={(e) => setTelegramReport({ ...t, weekday: Number(e.target.value) })}>
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i + 1}>
                    {d}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Vaqt">{(id) => <Input id={id} type="time" value={t.time} onChange={(e) => setTelegramReport({ ...t, time: e.target.value })} />}</Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold">Kimga yuboriladi</legend>
          <div className="flex flex-wrap gap-2">
            {RECIPIENTS.map((r) => {
              const on = t.recipients.includes(r);
              return (
                <button
                  key={r}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setTelegramReport({ ...t, recipients: on ? t.recipients.filter((x) => x !== r) : [...t.recipients, r] })}
                  className={`h-10 rounded-lg border px-3 text-sm font-semibold ${on ? "border-primary bg-primary-soft text-primary-ink" : "border-border-strong text-muted"}`}
                >
                  {r}
                </button>
              );
            })}
          </div>
        </fieldset>
        {bot ? (
          <div className="flex flex-col gap-3 rounded-xl border border-border p-4 text-sm">
            <p>
              Bot ulangan:{" "}
              <a href={`https://t.me/${bot}`} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
                @{bot}
              </a>
            </p>
            <p className="text-muted">Har bir qabul qiluvchi botga /start yuboradi va “Telefon raqamni yuborish” tugmasini bosadi. Raqam tizimdagi telefon raqami bilan bir xil boʻlishi kerak.</p>
            <ul className="flex flex-col gap-1.5">
              {targets.length === 0 && <li className="text-muted">Qabul qiluvchi tanlanmagan yoki bunday xodim yoʻq</li>}
              {targets.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3">
                  <span>
                    {u.fullName} <span className="text-muted">· {u.role}</span>
                  </span>
                  {linked.has(u.id) ? <Badge tone="success">Ulangan</Badge> : <Badge tone="warning">{u.phone ? "Ulanmagan" : "Telefon yoʻq"}</Badge>}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                variant="secondary"
                disabled={!linked.has(session.userId)}
                onClick={async () => {
                  await requestTelegramTest();
                  setAsked(true);
                }}
              >
                Menga sinov hisobotini yuborish
              </Button>
              <span className="text-[13px] text-muted">{asked ? "Soʻrov yuborildi, bir daqiqa ichida Telegramga keladi" : linked.has(session.userId) ? "" : "Avval oʻzingiz botga ulaning"}</span>
            </div>
          </div>
        ) : (
          <p className="rounded-lg bg-accent-soft px-3 py-2 text-[13px] text-[#8a5a00]">Bot hali ulanmagan: serverda bot tokeni kiritilmagan. Oʻngda xabar namunasi.</p>
        )}
      </div>

      <div className="rounded-2xl bg-[#e7ebf0] p-4">
        <p className="mb-2 text-center text-xs font-semibold text-muted">
          Namuna · {WEEKDAYS[t.weekday - 1]}, {t.time}
        </p>
        <div className="rounded-xl bg-surface p-4 shadow-sm">
          <p className="text-sm font-bold">{g.name} guruhi — haftalik natija</p>
          <ul className="mt-3 flex flex-col gap-3">
            {bars.map((b) => (
              <li key={b.label} className="text-[13px]">
                <div className="mb-1 flex justify-between gap-3">
                  <span>{b.label}</span>
                  <span className="num font-bold">{b.s.rate === null ? "—" : percent(b.s.rate)}</span>
                </div>
                <Progress value={b.s.rate ?? 0} tone={b.label.includes("bu hafta") ? "primary" : "warning"} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function UserForm({ user, onClose }: { user: User | null; onClose: () => void }) {
  const { db } = useDb();
  const [f, setF] = useState({ fullName: user?.fullName ?? "", role: user?.role ?? "Ustoz", phone: user?.phone ?? "", email: user?.email ?? "", password: "" });
  const [branchIds, setBranchIds] = useState(user?.branchIds ?? []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal
      open
      onClose={onClose}
      title={user ? "Xodimni tahrirlash" : "Yangi xodim"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!f.fullName.trim() || (f.password.length > 0 && f.password.length < 8)}
            onClick={() => {
              saveUser({ id: user?.id ?? null, ...f, branchIds });
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Toʻliq ism" className="sm:col-span-2">
          {(id) => <Input id={id} value={f.fullName} onChange={set("fullName")} />}
        </Field>
        <Field label="Lavozim">
          {(id) => (
            <Select id={id} value={f.role} onChange={set("role")}>
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Telefon (login)" hint="9 ta raqam">
          {(id) => <Input id={id} inputMode="numeric" value={f.phone} onChange={set("phone")} />}
        </Field>
        <Field label="Email (login)">{(id) => <Input id={id} type="email" value={f.email} onChange={set("email")} />}</Field>
        <Field label="Yangi parol" hint={user ? "Oʻzgartirmaslik uchun boʻsh qoldiring" : "Kamida 8 belgi"}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={f.password} onChange={set("password")} />}
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-[13px] font-semibold">Filiallar</legend>
          <div className="flex flex-wrap gap-2">
            {db.branches.map((b) => {
              const on = branchIds.includes(b.id);
              return (
                <button key={b.id} type="button" aria-pressed={on} onClick={() => setBranchIds(on ? branchIds.filter((x) => x !== b.id) : [...branchIds, b.id])} className={`h-10 rounded-lg border px-3 text-sm font-semibold ${on ? "border-primary bg-primary-soft text-primary-ink" : "border-border-strong text-muted"}`}>
                  {b.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}

function NumberForm({ kind, branchId, year, month, value: initial, onClose }: { kind: "price" | "days"; branchId: string; year: number; month: number; value: number; onClose: () => void }) {
  const { db } = useDb();
  const [value, setValue] = useState(initial ? String(initial) : "");
  const n = Number(value);
  const ok = kind === "price" ? n > 0 : value !== "" && n >= 0 && n <= 31;
  const branch = db.branches.find((b) => b.id === branchId)?.name;
  return (
    <Modal
      open
      onClose={onClose}
      title={`${kind === "price" ? "Oylik narx" : "Dars kunlari"}: ${MONTHS[month - 1]} ${year}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!ok}
            onClick={() => {
              if (kind === "price") setCoursePrice(branchId, year, month, n);
              else setLessonDays(branchId, year, month, n);
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <Field label={kind === "price" ? "Narx (soʻm)" : "Kunlar soni"} hint={branch}>
        {(id) => <Input id={id} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} />}
      </Field>
    </Modal>
  );
}

const TITLES: Record<Edit["kind"], string> = { branch: "filial", room: "xona", group: "guruh", source: "lid manbasi", discount: "chegirma turi", category: "xarajat kategoriyasi" };

/** One dialog for every reference table; the server checks and saves. */
function EditForm({ edit, onClose }: { edit: Edit; onClose: () => void }) {
  const { db } = useDb();
  const r = edit.row as Partial<Branch & Room & Group & DiscountType & ExpenseCategory> | null;
  const [f, setF] = useState({
    name: r?.name ?? "",
    status: r?.status ?? "Faol",
    accountId: r?.accountId ?? "",
    dailyAccountId: r?.dailyAccountId ?? "",
    branchId: r?.branchId ?? db.branches[0]?.id ?? "",
    capacity: r?.capacity !== undefined ? String(r.capacity) : "",
    teacherId: r?.teacherId ?? "",
    supporterId: r?.supporterId ?? "",
    roomId: r?.roomId ?? "",
    maxAmount: r?.maxAmount ? String(r.maxAmount) : "",
  });
  const [roles, setRoles] = useState<string[]>(r?.allowedRoles ?? []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const digits = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value.replace(/\D/g, "") });
  const id = edit.row?.id ?? null;

  const staff = (pick: (role: string) => boolean, current: string) => db.users.filter((u) => (u.active && pick(u.role)) || u.id === current).sort((a, b) => a.fullName.localeCompare(b.fullName));
  const teachers = staff((x) => x.includes("Ustoz") || x === "Metodist", f.teacherId);
  const supporters = staff((x) => x.includes("Yordamchi"), f.supporterId);
  const rooms = db.rooms.filter((x) => x.branchId === f.branchId);

  const valid = f.name.trim() !== "" && (edit.kind !== "discount" || Number(f.maxAmount) > 0) && (edit.kind !== "room" || f.capacity !== "");

  const save = () => {
    const name = f.name.trim();
    if (edit.kind === "branch") saveBranch({ id, name, accountId: f.accountId || null, dailyAccountId: f.dailyAccountId || null, status: f.status });
    if (edit.kind === "room") saveRoom({ id, branchId: f.branchId, name, capacity: Number(f.capacity), status: f.status });
    if (edit.kind === "group") saveGroup({ id, branchId: f.branchId, name, number: (edit.row as Group | null)?.number ?? 0, teacherId: f.teacherId || null, supporterId: f.supporterId || null, roomId: f.roomId || null, status: f.status });
    if (edit.kind === "source") saveLeadSource({ id, name });
    if (edit.kind === "discount") saveDiscountType({ id, name, maxAmount: Number(f.maxAmount) });
    if (edit.kind === "category") saveExpenseCategory({ id, name, allowedRoles: roles });
    onClose();
  };

  const statusField = (
    <Field label="Status">
      {(fid) => (
        <Select id={fid} value={f.status} onChange={set("status")}>
          {STATUSES.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </Select>
      )}
    </Field>
  );
  const branchField = (
    <Field label="Filial">
      {(fid) => (
        <Select id={fid} value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value, roomId: "" })} disabled={edit.kind === "group" && Boolean(edit.row)}>
          {db.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={`${edit.row ? "Tahrirlash" : "Yangi"}: ${TITLES[edit.kind]}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={!valid} onClick={save}>
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nomi" className="sm:col-span-2">
          {(fid) => <Input id={fid} value={f.name} onChange={set("name")} />}
        </Field>
        {edit.kind === "branch" && (
          <>
            <Field label="Kassasi (naqd hisob)">
              {(fid) => (
                <Select id={fid} value={f.accountId} onChange={set("accountId")}>
                  <option value="">—</option>
                  {db.accounts
                    .filter((a) => a.cashType === "Cash" && a.kind !== "daily")
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
            <Field label="Kunlik kassasi" hint="Kunlik kelgan bolalarning naqd puli shu yerga tushadi">
              {(fid) => (
                <Select id={fid} value={f.dailyAccountId} onChange={set("dailyAccountId")}>
                  <option value="">—</option>
                  {db.accounts
                    .filter((a) => a.cashType === "Cash" && a.kind === "daily" && a.name !== "Kunlik bosh hisob")
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
            {statusField}
          </>
        )}
        {edit.kind === "room" && (
          <>
            {branchField}
            <Field label="Sigʻimi (bola)">{(fid) => <Input id={fid} inputMode="numeric" value={f.capacity} onChange={digits("capacity")} />}</Field>
            {statusField}
          </>
        )}
        {edit.kind === "group" && (
          <>
            {branchField}
            <Field label="Xona">
              {(fid) => (
                <Select id={fid} value={f.roomId} onChange={set("roomId")}>
                  <option value="">—</option>
                  {rooms.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Ustoz">
              {(fid) => (
                <Select id={fid} value={f.teacherId} onChange={set("teacherId")}>
                  <option value="">—</option>
                  {teachers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Yordamchi">
              {(fid) => (
                <Select id={fid} value={f.supporterId} onChange={set("supporterId")}>
                  <option value="">—</option>
                  {supporters.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {statusField}
          </>
        )}
        {edit.kind === "discount" && (
          <Field label="Eng koʻp miqdori (soʻm)" className="sm:col-span-2">
            {(fid) => <Input id={fid} inputMode="numeric" value={f.maxAmount} onChange={digits("maxAmount")} />}
          </Field>
        )}
        {edit.kind === "category" && (
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-[13px] font-semibold">Kim kirita oladi</legend>
            <div className="flex flex-wrap gap-2">
              {ROLES.map((x) => {
                const on = roles.includes(x);
                return (
                  <button key={x} type="button" aria-pressed={on} onClick={() => setRoles(on ? roles.filter((y) => y !== x) : [...roles, x])} className={`h-9 rounded-lg border px-3 text-sm font-semibold ${on ? "border-primary bg-primary-soft text-primary-ink" : "border-border-strong text-muted"}`}>
                    {x}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
