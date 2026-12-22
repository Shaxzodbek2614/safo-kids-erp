"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FileSignature, MessageSquare, Pencil, Phone, Plus } from "lucide-react";
import { addLead, addLeadComment, createContractFromLead, setLeadStatus, uploadLeadCertificate, useDb } from "@/lib/data/store";
import { canSetContractTerms } from "@/lib/data/permissions";
import { branchScope, groupLabel, lookups, monthLabel, studentName, TODAY } from "@/lib/data/calc";
import { ADDRESSES, LEAD_STATUSES, type Lead, type LeadStatus } from "@/lib/data/types";
import { cn, date, percent, phone, phoneDigits } from "@/lib/format";
import { PersonForm } from "@/components/person-form";
import { Badge, Button, Card, CertificatePreview, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, Stat, Table, Tabs, Td, Textarea, Th, type Tone } from "@/components/ui";
import { ExcelButton } from "@/components/excel-button";
import { LeadBoard } from "./board";

const STATUS_TONE: Record<string, Tone> = { "1": "accent", "2": "info", "3": "primary", "4": "primary", "5": "success", "6": "neutral", "7": "neutral" };
const leadTone = (s: LeadStatus) => STATUS_TONE[s[0]];

export default function LeadsPage() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const L = lookups(db);
  const [q, setQ] = useState("");
  const [stage, setStage] = useState("all");
  const [source, setSource] = useState("");
  const [month, setMonth] = useState("");
  const [view, setView] = useState<"list" | "board">("list");
  const [openId, setOpenId] = useState<string | null>(null);
  const [askCertificate, setAskCertificate] = useState(false);
  const [adding, setAdding] = useState(false);

  const all = db.leads.filter((l) => scope.includes(l.branchId));
  const months = [...new Set(all.map((l) => l.createdAt.slice(0, 7)))].sort().reverse();
  // The figures follow the source and month; the search and the stage only narrow the list.
  const chosen = all.filter((l) => (!source || l.sourceId === source) && (!month || l.createdAt.startsWith(month)));
  const share = (n: number) => (chosen.length ? percent(n / chosen.length) : "—");
  const stages = [{ value: "all", label: "Barchasi", count: chosen.length }, ...LEAD_STATUSES.map((s) => ({ value: s[0], label: s as string, count: chosen.filter((l) => l.status === s).length }))];

  const signed = useMemo(() => new Set(db.contracts.map((c) => c.studentId)), [db.contracts]);
  const past = (step: number) => chosen.filter((l) => (l.reached ?? 0) >= step || signed.has(l.studentId)).length;
  const funnel = [
    { label: "Sinov darsga yozilgan", count: past(3) },
    { label: "Sinov darsga qatnashgan", count: past(4) },
    { label: "Oʻqishni boshlagan", count: past(5) },
    { label: "Shartnoma tuzgan", count: chosen.filter((l) => signed.has(l.studentId)).length },
  ];

  const found = chosen
    .filter((l) => {
      if (!q) return true;
      const hay = `${studentName(L, l.studentId)} ${l.fatherName} ${l.motherName} ${l.fatherPhone} ${l.address}`.toLowerCase();
      return hay.includes(q.toLowerCase());
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rows = found.filter((l) => stage === "all" || l.status[0] === stage);

  const current = openId ? db.leads.find((l) => l.id === openId) : null;

  return (
    <>
      <PageHeader
        title="Lidlar"
        subtitle="Murojaat qilgan ota-onalar va sinov darslari"
        actions={
          <>
            <ExcelButton name="lidlar" />
            <Button onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden="true" /> Yangi lid
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={q} onChange={setQ} placeholder="Ism, telefon yoki manzil" />
        <Select aria-label="Manba" value={source} onChange={(e) => setSource(e.target.value)} className="sm:w-52">
          <option value="">Barcha manbalar</option>
          {db.leadSources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Murojaat oyi" value={month} onChange={(e) => setMonth(e.target.value)} className="sm:w-44">
          <option value="">Barcha oylar</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1)}
            </option>
          ))}
        </Select>
        <Tabs
          className="sm:ml-auto"
          value={view}
          onChange={setView}
          items={[
            { value: "list", label: "Roʻyxat" },
            { value: "board", label: "Doska" },
          ]}
        />
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {funnel.map((f) => (
          <Stat key={f.label} label={f.label} value={share(f.count)} hint={`${chosen.length} tadan ${f.count} ta`} />
        ))}
      </div>

      {view === "board" ? (
        <LeadBoard
          leads={found}
          signed={signed}
          tone={leadTone}
          onOpen={setOpenId}
          onNeedsCertificate={(id) => {
            setAskCertificate(true);
            setOpenId(id);
          }}
          onMore={(x) => {
            setStage(x);
            setView("list");
          }}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[290px_minmax(0,1fr)]">
          <Card className="flex gap-1 overflow-x-auto p-2 scroll-thin xl:flex-col" role="group" aria-label="Bosqichlar">
            {stages.map((s) => (
              <button
                key={s.value}
                type="button"
                aria-pressed={stage === s.value}
                onClick={() => setStage(s.value)}
                className={cn("flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-left text-[13px] font-semibold transition-colors", stage === s.value ? "bg-primary-soft text-primary-ink" : "hover:bg-surface-2")}
              >
                <span className="flex-1">{s.label}</span>
                <span className="num">{s.count}</span>
                <span className="num w-9 text-right text-xs font-normal text-muted">{share(s.count)}</span>
              </button>
            ))}
          </Card>

          <Card className="min-w-0">
            <p className="border-b border-border px-4 py-3 text-sm text-muted">{rows.length > 200 ? `${rows.length} ta lid, oxirgi 200 tasi koʻrsatilgan` : `${rows.length} ta lid`}</p>
            {rows.length === 0 ? (
              <Empty title="Lid topilmadi" hint="Qidiruv yoki filtrni oʻzgartirib koʻring" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Murojaatchi</Th>
                    <Th>Status</Th>
                    <Th>Filial</Th>
                    <Th>Yosh</Th>
                    <Th>Ota-ona</Th>
                    <Th>Manba</Th>
                    <Th>Sinov darsi</Th>
                    <Th>Qoʻshilgan</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 200).map((l) => (
                    <tr key={l.id} className="cursor-pointer hover:bg-surface-2" onClick={() => setOpenId(l.id)}>
                      <Td>
                        <button type="button" className="text-left font-semibold hover:text-primary" onClick={() => setOpenId(l.id)}>
                          {studentName(L, l.studentId)}
                        </button>
                        <p className="text-xs text-muted">{l.address}</p>
                      </Td>
                      <Td>
                        <Badge tone={leadTone(l.status)}>{l.status.slice(3)}</Badge>
                      </Td>
                      <Td>{L.branch.get(l.branchId)?.name}</Td>
                      <Td>{l.ageGroup} yosh</Td>
                      <Td>
                        <p>{l.fatherName}</p>
                        <p className="text-xs text-muted">{phone(l.fatherPhone)}</p>
                      </Td>
                      <Td>{L.source.get(l.sourceId)?.name}</Td>
                      <Td>{date(l.demoDate)}</Td>
                      <Td className="text-muted">{date(l.createdAt)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      )}

      {current && (
        <LeadDetail
          lead={current}
          askCertificate={askCertificate}
          onClose={() => {
            setOpenId(null);
            setAskCertificate(false);
          }}
        />
      )}
      <NewLead open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function LeadDetail({ lead, askCertificate, onClose }: { lead: Lead; askCertificate: boolean; onClose: () => void }) {
  const { db, session } = useDb();
  const L = lookups(db);
  const router = useRouter();
  const [note, setNote] = useState("");
  const [needsCertificate, setNeedsCertificate] = useState(askCertificate);
  const [editing, setEditing] = useState(false);
  const [grant, setGrant] = useState(false);
  const student = L.student.get(lead.studentId);
  const comments = db.leadComments.filter((c) => c.leadId === lead.id);
  const contract = db.contracts.find((c) => c.studentId === lead.studentId);
  const groups = db.groups.filter((g) => g.branchId === lead.branchId && g.status !== "Nofaol");
  const needsGroup = ["3", "4", "5"].includes(lead.status[0]);
  const STARTED = LEAD_STATUSES[4];
  const changeStatus = (s: LeadStatus) => {
    // The birth certificate is mandatory before a child can start.
    if (s === STARTED && !lead.certificate && !contract) return setNeedsCertificate(true);
    setNeedsCertificate(false);
    setLeadStatus(lead.id, s);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const saved = await uploadLeadCertificate(lead.id, file);
    if (saved && needsCertificate) {
      await setLeadStatus(lead.id, STARTED);
      setNeedsCertificate(false);
    }
  };

  if (editing && student) return <PersonForm student={student} contact={lead} lead={lead} onClose={() => setEditing(false)} />;

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={studentName(L, lead.studentId)}
      footer={
        contract ? (
          <Button onClick={() => router.push(`/shartnomalar/korish?id=${contract.id}`)}>
            <FileSignature size={16} aria-hidden="true" /> Shartnomani ochish
          </Button>
        ) : lead.status.startsWith("5") ? (
          <>
            {canSetContractTerms(session.role) && (
              <label className="mr-auto flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={grant} onChange={(e) => setGrant(e.target.checked)} className="size-4" />
                Grant (doimiy bepul)
              </label>
            )}
            <Button
              disabled={!lead.groupId || !lead.certificate}
              onClick={async () => {
                const id = await createContractFromLead(lead.id, grant);
                if (id) router.push(`/shartnomalar/korish?id=${id}`);
              }}
            >
              <FileSignature size={16} aria-hidden="true" /> Shartnoma tuzish
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Field label="Status">
            {(id) => (
              <Select id={id} value={lead.status} onChange={(e) => changeStatus(e.target.value as LeadStatus)}>
                {LEAD_STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            )}
          </Field>
          {(needsCertificate || (lead.status === STARTED && !contract)) && (
            <div className={cn("flex flex-col gap-3 rounded-xl border p-4", lead.certificate ? "border-border" : "border-warning/40 bg-warning-soft")}>
              <Field label="Tugʻilganlik guvohnomasi (metrika)" hint={lead.certificate ? undefined : "“Oʻqishni boshladi” statusi uchun metrikani yuklash majburiy"}>
                {(id) => <input id={id} type="file" accept="image/*,application/pdf" onChange={(e) => upload(e.target.files?.[0])} className="text-sm file:mr-3 file:h-9 file:rounded-lg file:border file:border-border-strong file:bg-surface file:px-3 file:text-sm file:font-semibold" />}
              </Field>
              {lead.certificate && <CertificatePreview file={lead.certificate} />}
            </div>
          )}
          {needsGroup && (
            <Field label="Guruh" hint={lead.status.startsWith("5") && !lead.groupId ? "Shartnoma tuzish uchun guruh tanlang" : undefined}>
              {(id) => (
                <Select id={id} value={lead.groupId ?? ""} onChange={(e) => setLeadStatus(lead.id, lead.status, e.target.value || null)}>
                  <option value="">Tanlang…</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {groupLabel(L, g.id)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-surface-2 p-4 text-sm">
            <dt className="text-muted">Filial</dt>
            <dd className="font-semibold">{L.branch.get(lead.branchId)?.name}</dd>
            <dt className="text-muted">Yosh guruhi</dt>
            <dd className="font-semibold">{lead.ageGroup} yosh</dd>
            <dt className="text-muted">Manzil</dt>
            <dd className="font-semibold">{lead.address}</dd>
            <dt className="text-muted">Manba</dt>
            <dd className="font-semibold">{L.source.get(lead.sourceId)?.name}</dd>
            <dt className="text-muted">Sinov darsi</dt>
            <dd className="font-semibold">{date(lead.demoDate)}</dd>
          </dl>
          <Button variant="secondary" size="sm" className="self-start" onClick={() => setEditing(true)}>
            <Pencil size={15} aria-hidden="true" /> Maʼlumotlarni tahrirlash
          </Button>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <a href={`tel:+998${lead.fatherPhone}`} className="flex items-center gap-3 rounded-xl border border-border p-3 hover:bg-surface-2">
              <Phone size={18} className="text-primary" aria-hidden="true" />
              <span className="text-sm">
                <span className="block font-semibold">{lead.fatherName} (ota)</span>
                <span className="num text-muted">{phone(lead.fatherPhone)}</span>
              </span>
            </a>
            {lead.motherPhone && (
              <a href={`tel:+998${lead.motherPhone}`} className="flex items-center gap-3 rounded-xl border border-border p-3 hover:bg-surface-2">
                <Phone size={18} className="text-primary" aria-hidden="true" />
                <span className="text-sm">
                  <span className="block font-semibold">{lead.motherName} (ona)</span>
                  <span className="num text-muted">{phone(lead.motherPhone)}</span>
                </span>
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-col">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
            <MessageSquare size={16} aria-hidden="true" /> Izohlar
          </h3>
          <ul className="flex flex-col gap-3">
            {comments.length === 0 && <li className="text-sm text-muted">Hali izoh yoʻq</li>}
            {comments.map((c) => (
              <li key={c.id} className="rounded-xl bg-surface-2 p-3 text-sm">
                <p>{c.text}</p>
                <p className="mt-1 text-xs text-muted">
                  {L.user.get(c.createdBy)?.fullName} · {date(c.createdAt)}
                </p>
              </li>
            ))}
          </ul>
          <form
            className="mt-4 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.trim()) return;
              addLeadComment(lead.id, note.trim());
              setNote("");
            }}
          >
            <label htmlFor="lead-note" className="sr-only">
              Yangi izoh
            </label>
            <Textarea id="lead-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Qoʻngʻiroq natijasi, kelishuv…" />
            <Button type="submit" variant="secondary" className="self-end">
              Izoh qoʻshish
            </Button>
          </form>
        </div>
      </div>
    </Modal>
  );
}

function NewLead({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const branches = db.branches.filter((b) => scope.includes(b.id));
  const empty = { branchId: branches[0]?.id ?? "", first: "", last: "", gender: "Erkak", age: "3", address: ADDRESSES[0], source: db.leadSources[0].id, father: "", fphone: "", mother: "", mphone: "", status: LEAD_STATUSES[0] as LeadStatus };
  const [f, setF] = useState(empty);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const setPhone = (k: "fphone" | "mphone") => (e: { target: { value: string } }) => setF({ ...f, [k]: phoneDigits(e.target.value) });
  const nameOk = (v: string) => v.trim().length >= 3;
  const valid = nameOk(f.first) && nameOk(f.last) && /^\d{9}$/.test(f.fphone) && (!f.mphone || /^\d{9}$/.test(f.mphone));

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Yangi lid"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              addLead({ branchId: f.branchId, firstName: f.first, lastName: f.last, gender: f.gender, ageGroup: Number(f.age), address: f.address, sourceId: f.source, status: f.status, fatherName: f.father, fatherPhone: f.fphone, motherName: f.mother, motherPhone: f.mphone });
              setF(empty);
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Filial">
          {(id) => (
            <Select id={id} value={f.branchId} onChange={set("branchId")}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Manba">
          {(id) => (
            <Select id={id} value={f.source} onChange={set("source")}>
              {db.leadSources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Bolaning ismi">{(id) => <Input id={id} value={f.first} onChange={set("first")} placeholder="Masalan, Oysha" />}</Field>
        <Field label="Familiyasi">{(id) => <Input id={id} value={f.last} onChange={set("last")} />}</Field>
        <Field label="Jinsi">
          {(id) => (
            <Select id={id} value={f.gender} onChange={set("gender")}>
              <option>Erkak</option>
              <option>Ayol</option>
            </Select>
          )}
        </Field>
        <Field label="Yoshi">
          {(id) => (
            <Select id={id} value={f.age} onChange={set("age")}>
              {[2, 3, 4, 5, 6, 7].map((a) => (
                <option key={a} value={a}>
                  {a} yosh
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Manzil">
          {(id) => (
            <>
              <Input id={id} list={`${id}-addr`} value={f.address} onChange={set("address")} placeholder="Manzilni yozing yoki tanlang" autoComplete="off" />
              <datalist id={`${id}-addr`}>
                {ADDRESSES.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Status">
          {(id) => (
            <Select id={id} value={f.status} onChange={set("status")}>
              {LEAD_STATUSES.slice(0, 4).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Otasining ismi">{(id) => <Input id={id} value={f.father} onChange={set("father")} />}</Field>
        <Field label="Otasining telefoni" hint="9 ta raqam, masalan 901234567">
          {(id) => <Input id={id} inputMode="numeric" value={f.fphone} onChange={setPhone("fphone")} className={cn(f.fphone && !/^\d{9}$/.test(f.fphone) && "border-danger")} />}
        </Field>
        <Field label="Onasining ismi">{(id) => <Input id={id} value={f.mother} onChange={set("mother")} />}</Field>
        <Field label="Onasining telefoni">{(id) => <Input id={id} inputMode="numeric" value={f.mphone} onChange={setPhone("mphone")} className={cn(f.mphone && !/^\d{9}$/.test(f.mphone) && "border-danger")} />}</Field>
      </div>
      <p className="mt-4 text-xs text-muted">Qoʻshilgan sana: {date(TODAY)}</p>
    </Modal>
  );
}
