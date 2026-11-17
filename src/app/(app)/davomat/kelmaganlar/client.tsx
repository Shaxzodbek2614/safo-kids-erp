"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useDb } from "@/lib/data/store";
import { canSee, NAV } from "@/components/shell/nav";
import { branchScope, lookups, studentName } from "@/lib/data/calc";
import { cn, date } from "@/lib/format";
import { Card, Empty, PageHeader, SearchInput, Table, Td, Th } from "@/components/ui";

export default function AbsentPage() {
  const { db, session } = useDb();
  const scope = branchScope(db, session);
  const L = lookups(db);
  const [day, setDay] = useState<string | null>(null);
  const [q, setQ] = useState("");
  // Teachers do not open contracts; for them the name is plain text.
  const contractsItem = NAV.flatMap((n) => n.items).find((i) => i.href === "/shartnomalar");
  const canOpen = !contractsItem || canSee(contractsItem, session.role);

  const absent = db.attendance
    .filter((a) => a.status === "X" && scope.includes(L.group.get(a.groupId)?.branchId ?? ""))
    .filter((a) => !q || studentName(L, L.contract.get(a.contractId)?.studentId).toLowerCase().includes(q.toLowerCase()));
  const days = [...absent.reduce((m, a) => m.set(a.date, (m.get(a.date) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[0].localeCompare(a[0]));
  const rows = absent
    .filter((a) => !day || a.date === day)
    .sort((a, b) => b.date.localeCompare(a.date) || (L.branch.get(L.group.get(a.groupId)?.branchId)?.name ?? "").localeCompare(L.branch.get(L.group.get(b.groupId)?.branchId)?.name ?? "") || (L.group.get(a.groupId)?.name ?? "").localeCompare(L.group.get(b.groupId)?.name ?? ""));

  const dayButton = (value: string | null, label: string, n: number) => (
    <button
      key={value ?? "all"}
      type="button"
      aria-pressed={day === value}
      onClick={() => setDay(value)}
      className={cn("flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm", day === value ? "bg-primary-soft font-semibold text-primary-ink" : "hover:bg-surface-2")}
    >
      <span>{label}</span>
      <span className="num rounded-full bg-black/[.06] px-2 text-xs">{n}</span>
    </button>
  );

  return (
    <>
      <Link href="/davomat" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft size={16} aria-hidden="true" /> Davomat
      </Link>
      <PageHeader title="Kelmaganlar" subtitle="Oxirgi 90 kunda kelmagan bolalar, kunlar boʻyicha" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[11rem_minmax(0,1fr)]">
        <Card className="h-fit p-2">
          <nav aria-label="Kunlar" className="flex max-h-[70vh] flex-col gap-0.5 overflow-y-auto">
            {dayButton(null, "Barchasi", absent.length)}
            {days.map(([d, n]) => dayButton(d, date(d), n))}
          </nav>
        </Card>
        <Card className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
            <SearchInput value={q} onChange={setQ} placeholder="Bola ismi boʻyicha" />
            <p className="text-sm text-muted">{rows.length} ta</p>
          </div>
          {rows.length === 0 ? (
            <Empty title="Kelmaganlar yoʻq" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Tarbiyalanuvchi</Th>
                  <Th>Sana</Th>
                  <Th>Izoh</Th>
                  <Th>Guruh, tarbiyachi</Th>
                  <Th>Qoʻshdi</Th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((a) => {
                  const c = L.contract.get(a.contractId);
                  const g = L.group.get(a.groupId);
                  return (
                    <tr key={a.id} className="hover:bg-surface-2">
                      <Td>
                        {c && !canOpen ? (
                          <span className="font-semibold">{studentName(L, c.studentId)}</span>
                        ) : c ? (
                          <Link href={`/shartnomalar/korish?id=${c.id}`} className="font-semibold hover:text-primary">
                            {studentName(L, c.studentId)} <span className="font-normal text-muted">№ {c.number}</span>
                          </Link>
                        ) : (
                          "—"
                        )}
                      </Td>
                      <Td className="num whitespace-nowrap">{date(a.date)}</Td>
                      <Td className="w-48 max-w-48 whitespace-normal">{a.comment ? <span className="font-medium">{a.comment}</span> : <span className="text-muted">—</span>}</Td>
                      <Td>
                        <span className="block">
                          {g?.name ?? "—"} <span className="text-muted">· {L.branch.get(g?.branchId)?.name}</span>
                        </span>
                        <span className="block text-xs text-muted">{L.user.get(a.teacherId ?? g?.teacherId)?.fullName ?? ""}</span>
                      </Td>
                      <Td className="text-xs text-muted">{L.user.get(a.createdBy)?.fullName ?? "—"}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
          {rows.length > 500 && <p className="border-t border-border p-3 text-sm text-muted">Birinchi 500 tasi koʻrsatildi. Kunni tanlang.</p>}
        </Card>
      </div>
    </>
  );
}
