"use client";

import { useState } from "react";
import { updatePerson, useDb } from "@/lib/data/store";
import { ADDRESSES, type Lead, type Student } from "@/lib/data/types";
import { cn, phoneDigits } from "@/lib/format";
import { seesAllBranches } from "@/lib/data/calc";
import { Button, Field, Input, Modal, Select } from "@/components/ui";

interface Contact {
  fatherName: string;
  fatherPhone: string;
  motherName: string;
  motherPhone: string;
  address: string;
}

/** Edits a child and the parents' contacts. Opened from a lead or a contract. */
export function PersonForm({ student, contact, lead, onClose }: { student: Student; contact: Contact; lead?: Lead; onClose: () => void }) {
  const { db, session } = useDb();
  const [f, setF] = useState({
    first: student.firstName,
    last: student.lastName,
    gender: student.gender === "Ayol" ? "Ayol" : "Erkak",
    birth: student.birthDate ?? "",
    address: contact.address,
    father: contact.fatherName,
    fphone: contact.fatherPhone,
    mother: contact.motherName,
    mphone: contact.motherPhone,
    branch: lead?.branchId ?? student.branchId,
    source: lead?.sourceId ?? "",
    age: String(lead?.ageGroup ?? ""),
    demo: lead?.demoDate ?? "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const digits = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: phoneDigits(e.target.value) });
  const phoneOk = (v: string, need: boolean) => (v === "" ? !need : /^\d{9}$/.test(v));
  const valid = f.first.trim().length >= 2 && phoneOk(f.fphone, true) && phoneOk(f.mphone, false);
  // Imported addresses are free text; keep the current one selectable.
  const me = db.users.find((u) => u.id === session.userId);
  const branches = db.branches.filter((b) => b.id === f.branch || seesAllBranches(session) || me?.branchIds.includes(b.id));
  const addresses = ADDRESSES.includes(f.address as never) || !f.address ? ADDRESSES : [f.address, ...ADDRESSES];

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Maʼlumotlarni tahrirlash"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              updatePerson({
                studentId: student.id,
                firstName: f.first,
                lastName: f.last,
                gender: f.gender,
                birthDate: f.birth || null,
                address: f.address,
                fatherName: f.father,
                fatherPhone: f.fphone,
                motherName: f.mother,
                motherPhone: f.mphone,
                lead: lead ? { sourceId: f.source || null, ageGroup: Number(f.age) || 0, demoDate: f.demo || null, branchId: f.branch !== lead.branchId ? f.branch : undefined } : undefined,
              });
              onClose();
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Bolaning ismi">{(id) => <Input id={id} value={f.first} onChange={set("first")} />}</Field>
        <Field label="Familiyasi">{(id) => <Input id={id} value={f.last} onChange={set("last")} />}</Field>
        <Field label="Jinsi">
          {(id) => (
            <Select id={id} value={f.gender} onChange={set("gender")}>
              <option>Erkak</option>
              <option>Ayol</option>
            </Select>
          )}
        </Field>
        <Field label="Tugʻilgan sana">{(id) => <Input id={id} type="date" value={f.birth} onChange={set("birth")} />}</Field>
        <Field label="Otasining ismi">{(id) => <Input id={id} value={f.father} onChange={set("father")} />}</Field>
        <Field label="Otasining telefoni" hint="9 ta raqam, masalan 901234567">
          {(id) => <Input id={id} inputMode="numeric" value={f.fphone} onChange={digits("fphone")} className={cn(!phoneOk(f.fphone, true) && "border-danger")} />}
        </Field>
        <Field label="Onasining ismi">{(id) => <Input id={id} value={f.mother} onChange={set("mother")} />}</Field>
        <Field label="Onasining telefoni">
          {(id) => <Input id={id} inputMode="numeric" value={f.mphone} onChange={digits("mphone")} className={cn(!phoneOk(f.mphone, false) && "border-danger")} />}
        </Field>
        <Field label="Manzil">
          {(id) => (
            <Select id={id} value={f.address} onChange={set("address")}>
              {!f.address && <option value="">—</option>}
              {addresses.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </Select>
          )}
        </Field>
        {lead && (
          <>
            <Field label="Filial" hint={f.branch !== lead.branchId && lead.groupId ? "Eski filialdagi guruh olib tashlanadi" : undefined}>
              {(id) => (
                <Select id={id} value={f.branch} onChange={set("branch")}>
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
                  <option value="">—</option>
                  {db.leadSources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Yoshi">
              {(id) => (
                <Select id={id} value={f.age} onChange={set("age")}>
                  {[...new Set([Number(f.age) || 3, 2, 3, 4, 5, 6, 7])].sort((a, b) => a - b).map((a) => (
                    <option key={a} value={a}>
                      {a} yosh
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Sinov darsi sanasi">{(id) => <Input id={id} type="date" value={f.demo} onChange={set("demo")} />}</Field>
          </>
        )}
      </div>
      <p className="mt-4 text-xs text-muted">Oʻzgarish bolaning lidi va shartnomalarida ham yangilanadi.</p>
    </Modal>
  );
}
