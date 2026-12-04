"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { ReactNode } from "react";
import { useDb } from "@/lib/data/store";
import { branchScope, contractStatus, financeIndex, groupLabel, lookups, studentName } from "@/lib/data/calc";
import type { ContractStatus } from "@/lib/data/types";
import { date, money, phone } from "@/lib/format";
import { Badge, Card, Empty, PageHeader, SearchInput, Select, Table, Tabs, Td, Th, type Tone } from "@/components/ui";
import { ExcelButton } from "@/components/excel-button";
import { ContractCard } from "@/components/contract-dialogs";
import type { Contract } from "@/lib/data/types";

const TONE: Record<ContractStatus, Tone> = { Faol: "success", Rejada: "info", Nofaol: "neutral" };

type SortKey = "start" | "end" | "paid" | "debt";

/** A column header that sorts the table: first click biggest/newest first, next click the other way. */
function SortTh({ label, k, sort, onSort, right }: { label: ReactNode; k: SortKey; sort: { key: SortKey; desc: boolean }; onSort: (k: SortKey) => void; right?: boolean }) {
  const on = sort.key === k;
  return (
    <Th right={right} sort={on ? (sort.desc ? "descending" : "ascending") : undefined}>
      <button type="button" onClick={() => onSort(k)} className={`inline-flex items-center gap-1 uppercase hover:text-primary ${on ? "text-text" : ""}`}>
        {label}
        {on ? sort.desc ? <ArrowDown size={14} aria-hidden="true" /> : <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" className="opacity-30" />}
      </button>
    </Th>
  );
}

export default function ContractsPage() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const L = lookups(db);
  const fin = financeIndex(db);
  const [tab, setTab] = useState<ContractStatus | "all" | "debt" | "plus">("Faol");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [teacherId, setTeacherId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "start", desc: true });
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: true }));
  const opened: Contract | undefined = db.contracts.find((c) => c.id === openId);

  // Teacher filter: the groups a person leads or assists, then their children.
  const groupsInScope = db.groups.filter((g) => scope.includes(g.branchId));
  const people = (pick: "teacherId" | "supporterId") =>
    [...new Set(groupsInScope.map((g) => g[pick]).filter((x): x is string => Boolean(x)))]
      .map((id) => L.user.get(id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  const teachers = people("teacherId");
  const assistants = people("supporterId").filter((u) => !teachers.some((t) => t.id === u.id));
  const theirGroups = teacherId ? groupsInScope.filter((g) => g.teacherId === teacherId || g.supporterId === teacherId) : [];
  const groupFilter = teacherId ? (groupId && theirGroups.some((g) => g.id === groupId) ? [groupId] : theirGroups.map((g) => g.id)) : null;

  const all = db.contracts.filter((c) => scope.includes(c.branchId) && (!groupFilter || (c.groupId !== null && groupFilter.includes(c.groupId))));
  const count = (s: ContractStatus) => all.filter((c) => contractStatus(c) === s).length;
  // "+": children still studying who paid ahead; closed contracts are left out.
  const overpaid = (c: Contract) => (fin.get(c.id)?.debt ?? 0) < 0 && contractStatus(c) !== "Nofaol";
  const byTab = (c: Contract) => (tab === "all" ? true : tab === "debt" ? (fin.get(c.id)?.debt ?? 0) > 0 : tab === "plus" ? overpaid(c) : contractStatus(c) === tab);
  const rows = all
    .filter(byTab)
    .filter((c) => !q || `${studentName(L, c.studentId)} ${c.number} ${c.fatherName} ${c.fatherPhone}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => {
      const v = (c: Contract): string | number =>
        sort.key === "paid" ? fin.get(c.id)?.paid ?? 0 : sort.key === "debt" ? fin.get(c.id)?.debt ?? 0 : sort.key === "end" ? c.endDate ?? "9999" : c.startDate;
      const x = v(a);
      const y = v(b);
      const d = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return (sort.desc ? -d : d) || b.startDate.localeCompare(a.startDate);
    });
  const split = tab === "Nofaol";

  return (
    <>
      <PageHeader title="Shartnomalar" subtitle="Tarbiyalanuvchilar bilan tuzilgan shartnomalar va ularning moliyaviy holati" actions={<ExcelButton name="shartnomalar" />} />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={(v) => {
          setTab(v);
          // The end-date column exists only on Nofaol.
          if (v !== "Nofaol" && sort.key === "end") setSort({ key: "start", desc: true });
          // Biggest overpayment first.
          if (v === "plus") setSort({ key: "debt", desc: false });
        }}
        items={[
          { value: "Faol", label: "Faol", count: count("Faol") },
          { value: "Rejada", label: "Rejada", count: count("Rejada") },
          { value: "Nofaol", label: "Nofaol", count: count("Nofaol") },
          { value: "debt", label: "Qarzdorlar", count: all.filter((c) => (fin.get(c.id)?.debt ?? 0) > 0).length },
          { value: "plus", label: "Ortiqcha toʻlov (+)", count: all.filter(overpaid).length },
          { value: "all", label: "Hammasi", count: all.length },
        ]}
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput value={q} onChange={setQ} placeholder="Ism, raqam yoki telefon" />
            <label htmlFor="teacher" className="sr-only">
              Ustoz
            </label>
            <Select
              id="teacher"
              value={teacherId}
              onChange={(e) => {
                setTeacherId(e.target.value);
                setGroupId("");
              }}
              className="w-60"
            >
              <option value="">Barcha ustozlar</option>
              <optgroup label="Ustozlar">
                {teachers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </optgroup>
              {assistants.length > 0 && (
                <optgroup label="Yordamchilar">
                  {assistants.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </div>
          <p className="text-sm text-muted">{rows.length} ta shartnoma</p>
        </div>
        {teacherId && (
          <div className="flex flex-wrap gap-2 border-b border-border px-4 py-3">
            {theirGroups.length === 0 && <p className="text-sm text-muted">Bu xodimga guruh biriktirilmagan</p>}
            {theirGroups.length > 1 && (
              <button
                type="button"
                aria-pressed={!groupId}
                onClick={() => setGroupId("")}
                className={`h-9 rounded-lg border px-3 text-sm font-semibold ${!groupId ? "border-primary bg-primary-soft text-primary-ink" : "border-border-strong text-muted"}`}
              >
                Barcha guruhlari
              </button>
            )}
            {theirGroups.map((g) => {
              const n = db.contracts.filter((c) => c.groupId === g.id && byTab(c)).length;
              const on = groupId === g.id || theirGroups.length === 1;
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setGroupId(g.id)}
                  className={`h-9 rounded-lg border px-3 text-sm font-semibold ${on ? "border-primary bg-primary-soft text-primary-ink" : "border-border-strong text-muted"}`}
                >
                  {g.name} · {L.branch.get(g.branchId)?.name}
                  {g.supporterId === teacherId && g.teacherId !== teacherId ? " (yordamchi)" : ""} <span className="num">({n})</span>
                </button>
              );
            })}
          </div>
        )}
        {rows.length === 0 ? (
          <Empty title="Shartnoma topilmadi" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Shartnoma</Th>
                <Th>Guruh</Th>
                {!split && <Th>Status</Th>}
{split ? (
                  <>
                    <SortTh label="Boshlangan" k="start" sort={sort} onSort={onSort} />
                    <SortTh label="Tugagan" k="end" sort={sort} onSort={onSort} />
                  </>
                ) : (
                  <SortTh label="Muddat" k="start" sort={sort} onSort={onSort} />
                )}
                <Th>Ota-ona</Th>
                <Th right>Oylik narx</Th>
                <SortTh label="Toʻlangan" k="paid" sort={sort} onSort={onSort} right />
                <SortTh label={tab === "plus" ? "Ortiqcha (+)" : "Qarz"} k="debt" sort={sort} onSort={onSort} right />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 250).map((c) => {
                const f = fin.get(c.id);
                const st = contractStatus(c);
                return (
                  <tr key={c.id} className="cursor-pointer hover:bg-surface-2" onClick={() => setOpenId(c.id)}>
                    <Td>
                      <button type="button" onClick={() => setOpenId(c.id)} className="text-left font-semibold hover:text-primary">
                        {studentName(L, c.studentId)}
                      </button>
                      <p className="text-xs text-muted">
                        № {c.number} · {L.branch.get(c.branchId)?.name}
                        {c.type === "Grant" && " · Grant"}
                      </p>
                    </Td>
                    <Td className="max-w-56 truncate">{groupLabel(L, c.groupId)}</Td>
                    {!split && (
                      <Td>
                        <Badge tone={TONE[st]}>{st}</Badge>
                      </Td>
                    )}
                    {split ? (
                      <>
                        <Td className="text-muted">{date(c.startDate)}</Td>
                        <Td className="text-muted">{c.endDate ? date(c.endDate) : "—"}</Td>
                      </>
                    ) : (
                      <Td className="text-muted">
                        {date(c.startDate)} — {c.endDate ? date(c.endDate) : "…"}
                      </Td>
                    )}
                    <Td>
                      <p>{c.fatherName}</p>
                      <p className="text-xs text-muted">{phone(c.fatherPhone)}</p>
                    </Td>
                    <Td right>{money(f?.monthlyPrice ?? 0)}</Td>
                    <Td right>{money(f?.paid ?? 0)}</Td>
                    <Td right className={(f?.debt ?? 0) > 0 ? "font-bold text-danger" : (f?.debt ?? 0) < 0 ? "font-bold text-success" : "text-muted"}>
                      {(f?.debt ?? 0) < 0 ? `+${money(-(f?.debt ?? 0))}` : money(f?.debt ?? 0)}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {opened && <ContractCard key={opened.id} contract={opened} onClose={() => setOpenId(null)} />}
    </>
  );
}
