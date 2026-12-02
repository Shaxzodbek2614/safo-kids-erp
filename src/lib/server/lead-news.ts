// Tells the managers in Telegram about new leads, lead status changes and new
// contracts. Actions write lead_events; the worker sends them here and stamps them.
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "../../db";
import { phone } from "../format";
import { tg } from "./telegram";

/** Who gets the news. */
const RECIPIENTS = ["Bosh menejer"];

const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const status = (x: string | null) => (x ?? "").replace(/^\d+\.\s*/, "");
const dmy = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
/** created_at is stored as UTC without a zone. */
const when = (at: string) => clock.format(new Date(`${at.replace(" ", "T")}Z`)).replace(",", "").replace("/", ".");

const KIND = {
  new: { icon: "🆕", title: "Yangi lid", by: "Kiritdi" },
  status: { icon: "🔄", title: "Lid holati oʻzgardi", by: "Oʻzgartirdi" },
  contract: { icon: "📄", title: "Shartnoma tuzildi", by: "Tuzdi" },
} as const;

/** Sends what is waiting, oldest first. Without anyone to tell, the news is dropped rather than piled up. */
export async function sendLeadNews() {
  const events = await db.select().from(s.leadEvents).where(isNull(s.leadEvents.sentAt)).orderBy(asc(s.leadEvents.id)).limit(30);
  if (!events.length) return 0;
  const chats = await db
    .select({ chat: s.users.telegramChatId })
    .from(s.users)
    .where(and(eq(s.users.active, true), inArray(s.users.role, RECIPIENTS), isNotNull(s.users.telegramChatId)));
  let sent = 0;
  for (const e of events) {
    await db.update(s.leadEvents).set({ sentAt: sql`now()` }).where(eq(s.leadEvents.id, e.id));
    if (!chats.length) continue;
    const text = await describe(e).catch((err) => console.error("lead news", e.id, err));
    if (!text) continue;
    for (const { chat } of chats) {
      try {
        await tg("sendMessage", { chat_id: chat, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
        sent++;
      } catch (err) {
        console.error("lead news send", e.id, err instanceof Error ? err.message : err);
      }
    }
  }
  return sent;
}

async function describe(e: typeof s.leadEvents.$inferSelect) {
  const [l] = await db
    .select({ lead: s.leads, first: s.students.firstName, last: s.students.lastName, branch: s.branches.name })
    .from(s.leads)
    .innerJoin(s.students, eq(s.students.id, s.leads.studentId))
    .innerJoin(s.branches, eq(s.branches.id, s.leads.branchId))
    .where(eq(s.leads.id, e.leadId));
  if (!l) return null;
  const lead = l.lead;
  const name = (id: string | null, table: "users" | "groups" | "sources") => {
    if (!id) return Promise.resolve(null);
    if (table === "users") return db.select({ n: s.users.fullName }).from(s.users).where(eq(s.users.id, id)).then((r) => r[0]?.n ?? null);
    if (table === "groups") return db.select({ n: s.groups.name }).from(s.groups).where(eq(s.groups.id, id)).then((r) => r[0]?.n ?? null);
    return db.select({ n: s.leadSources.name }).from(s.leadSources).where(eq(s.leadSources.id, id)).then((r) => r[0]?.n ?? null);
  };
  const [by, source] = await Promise.all([name(e.createdBy, "users"), name(lead.sourceId, "sources")]);
  const contract = e.contractId ? (await db.select().from(s.contracts).where(eq(s.contracts.id, e.contractId)))[0] : undefined;
  const group = await name(contract?.groupId ?? lead.groupId, "groups");
  const k = KIND[e.kind as keyof typeof KIND] ?? KIND.status;

  const lines = [`${k.icon} <b>${k.title}</b>${contract ? ` №${contract.number}` : ""} · ${esc(l.branch)}`, `👶 <b>${esc(`${l.first} ${l.last}`.trim())}</b>${lead.ageGroup ? `, ${lead.ageGroup} yosh` : ""}`];
  if (e.kind === "status") lines.push(`📌 ${esc(status(e.fromStatus))} ➜ <b>${esc(status(e.toStatus))}</b>`);
  else if (e.kind === "new") lines.push(`📌 Holati: ${esc(status(e.toStatus))}`);
  if (group) lines.push(`👥 Guruh: ${esc(group)}`);
  if (contract) lines.push(`📅 Boshlanishi: ${dmy(contract.startDate)}`);
  if (e.kind === "new") {
    if (lead.address) lines.push(`📍 ${esc(lead.address)}`);
    if (source) lines.push(`📣 Manba: ${esc(source)}`);
  }
  if (lead.fatherPhone) lines.push(`👨 ${esc(lead.fatherName || "Otasi")}: ${phone(lead.fatherPhone)}`);
  if (lead.motherPhone) lines.push(`👩 ${esc(lead.motherName || "Onasi")}: ${phone(lead.motherPhone)}`);
  lines.push(`✍️ ${k.by}: ${esc(by ?? "—")} · ${when(e.createdAt)}`);
  return lines.join("\n");
}
