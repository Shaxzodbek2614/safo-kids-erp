"use client";

import { useState, type DragEvent } from "react";
import { CalendarDays, FileSignature } from "lucide-react";
import { setLeadStatus, useDb } from "@/lib/data/store";
import { lookups, studentName } from "@/lib/data/calc";
import { LEAD_STATUSES, type DB, type Lead, type LeadStatus } from "@/lib/data/types";
import { cn, date, phone } from "@/lib/format";
import { Badge, type Tone } from "@/components/ui";

/** Finished steps hold hundreds of children; a column shows its newest ones and the list has the rest. */
const PER_COLUMN = 30;

/**
 * The leads as cards, one column per step. Dragging a card to another column changes its status; on a phone,
 * or with the keyboard, the card opens and the status is changed there. A child with a contract stays put.
 */
export function LeadBoard({ leads, signed, tone, onOpen, onNeedsCertificate, onMore }: { leads: Lead[]; signed: Set<string>; tone: (s: LeadStatus) => Tone; onOpen: (id: string) => void; onNeedsCertificate: (id: string) => void; onMore: (stage: string) => void }) {
  const { db, session } = useDb();
  const L = lookups(db);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<LeadStatus | null>(null);
  // A dropped card shows in its new column at once, until the server's answer brings new data.
  const [moves, setMoves] = useState<{ db: DB; id: string; status: LeadStatus }[]>([]);
  const statusOf = (l: Lead) => moves.findLast((m) => m.db === db && m.id === l.id)?.status ?? l.status;

  const accept = (e: DragEvent, s: LeadStatus) => {
    if (!dragged) return;
    e.preventDefault();
    setOver(s);
  };
  const drop = (to: LeadStatus) => {
    const lead = leads.find((l) => l.id === dragged);
    setDragged(null);
    setOver(null);
    if (!lead || statusOf(lead) === to) return;
    // The birth certificate is mandatory before a child can start.
    if (to === LEAD_STATUSES[4] && !lead.certificate) return onNeedsCertificate(lead.id);
    setMoves((m) => [...m.filter((x) => x.db === db), { db, id: lead.id, status: to }]);
    setLeadStatus(lead.id, to);
  };

  return (
    <div className="flex items-start gap-3 overflow-x-auto pb-3 scroll-thin">
      {LEAD_STATUSES.map((s) => {
        const cards = leads.filter((l) => statusOf(l) === s);
        return (
          <section
            key={s}
            aria-label={s}
            // Accepted on entry too, or a card let go right after crossing the edge is lost.
            onDragEnter={(e) => accept(e, s)}
            onDragOver={(e) => accept(e, s)}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(s);
            }}
            className={cn("flex w-64 shrink-0 flex-col rounded-xl border bg-black/[.03] transition-colors", over === s ? "border-primary bg-primary-soft" : "border-transparent")}
          >
            <header className="flex items-center justify-between gap-2 px-3 py-2.5">
              <h2 className="truncate text-[13px] font-bold">{s}</h2>
              <Badge tone={tone(s)}>{cards.length}</Badge>
            </header>
            <ul className="flex max-h-[calc(100dvh-14rem)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2 scroll-thin">
              {cards.length === 0 && <li className="rounded-lg border border-dashed border-border-strong px-3 py-6 text-center text-xs text-muted">Lid yoʻq</li>}
              {cards.slice(0, PER_COLUMN).map((l) => {
                const fixed = signed.has(l.studentId);
                return (
                  // The card itself is dragged, not a button: Firefox does not let buttons be dragged.
                  <li
                    key={l.id}
                    draggable={!fixed}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", l.id);
                      setDragged(l.id);
                    }}
                    onDragEnd={() => {
                      setDragged(null);
                      setOver(null);
                    }}
                    onClick={() => onOpen(l.id)}
                    className={cn("flex flex-col items-start gap-1 rounded-lg border border-border bg-surface p-3 text-xs text-muted transition-shadow hover:shadow-md", fixed ? "cursor-pointer" : "cursor-grab active:cursor-grabbing", dragged === l.id && "opacity-40")}
                  >
                    <button type="button" className="text-left text-sm font-semibold text-text hover:text-primary">
                      {studentName(L, l.studentId)}
                    </button>
                    <span>
                      {l.ageGroup} yosh{session.branchId === "all" && ` · ${L.branch.get(l.branchId)?.name}`}
                    </span>
                    <span>{L.source.get(l.sourceId)?.name}</span>
                    <span className="num">{phone(l.fatherPhone)}</span>
                    {fixed ? (
                      <span className="flex items-center gap-1.5 font-semibold text-success">
                        <FileSignature size={13} aria-hidden="true" /> Shartnoma tuzilgan
                      </span>
                    ) : (
                      l.demoDate && (
                        <span className="flex items-center gap-1.5">
                          <CalendarDays size={13} aria-hidden="true" /> Sinov: {date(l.demoDate)}
                        </span>
                      )
                    )}
                  </li>
                );
              })}
              {cards.length > PER_COLUMN && (
                <li>
                  <button type="button" onClick={() => onMore(s[0])} className="w-full rounded-lg px-3 py-2 text-xs font-semibold text-primary hover:bg-surface">
                    Yana {cards.length - PER_COLUMN} ta — roʻyxatda koʻrish
                  </button>
                </li>
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
