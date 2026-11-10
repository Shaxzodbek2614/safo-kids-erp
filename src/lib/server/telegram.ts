// Telegram bot: links staff by phone and sends the weekly grading report
// (docs/TZ.md 13.7). Runs only in the worker; the app just reads its status.
import { and, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db, schema as s } from "../../db";
import { gradePeriods, gradeStats } from "../data/calc";
import type { DB, TelegramReport } from "../data/types";
import { todayIso } from "../today";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "";
export const telegramEnabled = TOKEN !== "";

export async function tg<T = unknown>(method: string, body?: Record<string, unknown> | FormData, timeoutMs = 20_000): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    ...(body instanceof FormData ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description}`);
  return json.result;
}

export const getSetting = async <T>(key: string): Promise<T | null> => ((await db.select().from(s.settings).where(eq(s.settings.key, key)))[0]?.value as T) ?? null;
export const setSetting = (key: string, value: unknown) => db.insert(s.settings).values({ key, value }).onConflictDoUpdate({ target: s.settings.key, set: { value } });

const APP_URL = process.env.APP_URL ?? "";
/** Opens the system inside Telegram; /tg signs the teacher in without a password. */
const openButton = APP_URL.startsWith("https://") ? { text: "Tizimni ochish", web_app: { url: `${APP_URL}/tg` } } : null;

/** Called once when the worker starts: lets the app show which bot is connected. */
export async function announceBot() {
  const me = await tg<{ username: string }>("getMe");
  await setSetting("telegramBot", { username: me.username });
  await tg("setMyCommands", { commands: [{ command: "start", description: "Ulanish va tizimni ochish" }, { command: "stop", description: "Hisobotlarni toʻxtatish" }] });
  if (openButton) await tg("setChatMenuButton", { menu_button: { type: "web_app", ...openButton } });
  return me.username;
}

// ── Linking a Telegram account to a staff member ─────────────────────────
interface Update {
  update_id: number;
  message?: { chat: { id: number; type: string }; from?: { id: number }; text?: string; contact?: { phone_number: string; user_id?: number } };
}

async function handle(u: Update) {
  const m = u.message;
  if (!m || m.chat.type !== "private") return;
  const chat = String(m.chat.id);
  const say = (text: string, extra: Record<string, unknown> = {}) => tg("sendMessage", { chat_id: m.chat.id, text, ...extra });
  if (m.contact) {
    // Only the sender's own number counts, never a forwarded contact.
    if (m.contact.user_id !== m.from?.id) return say("Iltimos, pastdagi tugma orqali oʻz raqamingizni yuboring.");
    const phone = m.contact.phone_number.replace(/\D/g, "").slice(-9);
    const users = await db.select({ id: s.users.id, fullName: s.users.fullName }).from(s.users).where(and(eq(s.users.phone, phone), eq(s.users.active, true)));
    if (!users.length) return say("Bu raqam tizimda topilmadi. Administratordan telefon raqamingizni tizimga kiritishni soʻrang va qayta urinib koʻring.", { reply_markup: { remove_keyboard: true } });
    await db.update(s.users).set({ telegramChatId: chat }).where(inArray(s.users.id, users.map((x) => x.id)));
    await say(`Rahmat, ${users[0].fullName}! Haftalik baholash hisobotlari endi shu yerga keladi. Toʻxtatish uchun /stop yuboring.`, { reply_markup: { remove_keyboard: true } });
    return openButton ? say("Davomat va baholash uchun tizimni shu yerdan oching:", { reply_markup: { inline_keyboard: [[openButton]] } }) : undefined;
  }
  if (m.text?.startsWith("/stop")) {
    await db.update(s.users).set({ telegramChatId: null }).where(eq(s.users.telegramChatId, chat));
    return say("Hisobotlar toʻxtatildi. Qayta ulash uchun /start yuboring.");
  }
  const [known] = await db.select({ fullName: s.users.fullName }).from(s.users).where(and(eq(s.users.telegramChatId, chat), eq(s.users.active, true)));
  if (known) return say(`Assalomu alaykum, ${known.fullName}! Siz ulangansiz.`, openButton ? { reply_markup: { inline_keyboard: [[openButton]] } } : {});
  return say("Assalomu alaykum! Safo Kids tizimiga ulanish uchun telefon raqamingizni yuboring.", {
    reply_markup: { keyboard: [[{ text: "📱 Telefon raqamni yuborish", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
  });
}

let offset = 0;
/** One long poll; returns after new messages or about 25 s. */
export async function pollUpdates() {
  const updates = await tg<Update[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] }, 35_000);
  for (const u of updates) {
    offset = u.update_id + 1;
    await handle(u).catch((e) => console.error("telegram update", e));
  }
}

// ── Weekly report ────────────────────────────────────────────────────────
interface Pair {
  cur: number | null;
  prev: number | null;
  curText: string;
  prevText: string;
}
interface Row {
  groupId: string;
  teacherId: string | null;
  label: string;
  sub: string;
  habit: Pair;
  poem: Pair;
}

const dm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

export async function reportRows(day = todayIso()) {
  const p = gradePeriods(day, "week");
  const [groups, branches, users, grades] = await Promise.all([
    db.select().from(s.groups).where(eq(s.groups.status, "Faol")),
    db.select().from(s.branches),
    db.select({ id: s.users.id, fullName: s.users.fullName }).from(s.users),
    db.select({ id: s.grades.id, groupId: s.grades.groupId, contractId: s.grades.contractId, date: s.grades.date, poem: s.grades.poem, habit: s.grades.habit }).from(s.grades).where(gte(s.grades.date, p.prev[0])),
  ]);
  const data = { grades } as unknown as DB;
  const pair = (groupId: string, field: "poem" | "habit"): Pair => {
    const c = gradeStats(data, groupId, field, p.cur);
    const v = gradeStats(data, groupId, field, p.prev);
    return { cur: c.rate, prev: v.rate, curText: `${c.ok}/${c.ok + c.no}`, prevText: `${v.ok}/${v.ok + v.no}` };
  };
  const rows: Row[] = groups
    .map((g) => ({
      groupId: g.id,
      teacherId: g.teacherId,
      label: g.name,
      sub: [branches.find((b) => b.id === g.branchId)?.name, users.find((u) => u.id === g.teacherId)?.fullName].filter(Boolean).join(" · "),
      habit: pair(g.id, "habit"),
      poem: pair(g.id, "poem"),
    }))
    .sort((a, b) => a.sub.localeCompare(b.sub) || a.label.localeCompare(b.label));
  return { rows, period: `${dm(p.cur[0])} – ${dm(p.cur[1])}`, week: p.cur[0] };
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const CUR = "#0274d8";
const PREV = "#c9741f";

/** The report as a picture: one line per group, this week against the last one. */
export function reportSvg(title: string, period: string, rows: Row[]) {
  const W = 920;
  const LEFT = 300;
  const PANEL = 280;
  const ROW = 78;
  const TOP = 150;
  const H = TOP + rows.length * ROW + 30;
  const font = `font-family="DejaVu Sans, Arial, Helvetica, sans-serif"`;
  const panel = (x: number, y: number, v: Pair) => {
    const bar = (yy: number, rate: number | null, color: string, text: string) => {
      const w = Math.round((PANEL - 110) * (rate ?? 0));
      return `<rect x="${x}" y="${yy}" width="${PANEL - 110}" height="14" rx="7" fill="#e9edf2"/>${w > 0 ? `<rect x="${x}" y="${yy}" width="${Math.max(w, 14)}" height="14" rx="7" fill="${color}"/>` : ""}<text x="${x + PANEL - 100}" y="${yy + 12}" ${font} font-size="15" font-weight="700" fill="#1f2937">${rate === null ? "—" : `${Math.round(rate * 100)}%`}</text><text x="${x + PANEL - 44}" y="${yy + 12}" ${font} font-size="12" fill="#6b7280">${rate === null ? "" : esc(text)}</text>`;
    };
    return bar(y + 18, v.cur, CUR, v.curText) + bar(y + 42, v.prev, PREV, v.prevText);
  };
  const body = rows
    .map((r, i) => {
      const y = TOP + i * ROW;
      return `${i ? `<line x1="30" y1="${y}" x2="${W - 30}" y2="${y}" stroke="#e5e7eb"/>` : ""}<text x="30" y="${y + 34}" ${font} font-size="18" font-weight="700" fill="#111827">${esc(r.label)}</text><text x="30" y="${y + 56}" ${font} font-size="12" fill="#6b7280">${esc(r.sub.length > 40 ? `${r.sub.slice(0, 39)}…` : r.sub)}</text>${panel(LEFT, y, r.habit)}${panel(LEFT + PANEL + 20, y, r.poem)}`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#ffffff"/>
<text x="30" y="46" ${font} font-size="24" font-weight="700" fill="#111827">${esc(title)}</text>
<text x="30" y="74" ${font} font-size="15" fill="#6b7280">Safo Kids · ${esc(period)}</text>
<rect x="30" y="94" width="14" height="14" rx="4" fill="${CUR}"/><text x="52" y="106" ${font} font-size="14" fill="#374151">Bu hafta</text>
<rect x="140" y="94" width="14" height="14" rx="4" fill="${PREV}"/><text x="162" y="106" ${font} font-size="14" fill="#374151">Oʻtgan hafta</text>
<text x="${LEFT}" y="136" ${font} font-size="14" font-weight="700" fill="#374151">ODAT</text><text x="${LEFT + PANEL + 20}" y="136" ${font} font-size="14" font-weight="700" fill="#374151">SHEʼR</text>
<line x1="30" y1="${TOP - 4}" x2="${W - 30}" y2="${TOP - 4}" stroke="#d1d5db"/>${body}</svg>`;
}

export async function toPng(svg: string) {
  const sharp = (await import("sharp")).default;
  return sharp(Buffer.from(svg), { density: 144 }).png().toBuffer();
}

async function sendPhoto(chatId: string, png: Buffer, caption: string) {
  const form = new FormData();
  form.set("chat_id", chatId);
  form.set("caption", caption);
  form.set("photo", new Blob([new Uint8Array(png)], { type: "image/png" }), "hisobot.png");
  await tg("sendPhoto", form, 60_000);
}

/** Sends the report. With `onlyUser`, just to that person (the Settings test button). */
export async function sendWeeklyReport(onlyUser?: string) {
  const t = (await getSetting<TelegramReport>("telegramReport")) ?? { weekday: 5, time: "18:00", recipients: [] };
  const { rows, period } = await reportRows();
  const graded = rows.filter((r) => [r.habit, r.poem].some((v) => v.cur !== null || v.prev !== null));
  const people = await db.select({ id: s.users.id, role: s.users.role, chat: s.users.telegramChatId }).from(s.users).where(and(eq(s.users.active, true), isNotNull(s.users.telegramChatId)));
  const caption = `📊 Haftalik baholash natijasi · ${period}`;
  let sent = 0;
  const cache = new Map<string, Buffer>();
  const png = async (key: string, title: string, rs: Row[]) => {
    if (!cache.has(key)) cache.set(key, await toPng(reportSvg(title, period, rs)));
    return cache.get(key)!;
  };
  for (const p of people) {
    if (onlyUser && p.id !== onlyUser) continue;
    try {
      const manager = (p.role === "Metodist" && t.recipients.includes("Metodist")) || (p.role === "Bosh menejer" && t.recipients.includes("Bosh menejer")) || (onlyUser && ["Admin", "Bosh menejer", "Metodist"].includes(p.role));
      if (manager && graded.length) {
        await sendPhoto(p.chat!, await png("all", "Guruhlar boʻyicha haftalik natija", graded), caption);
        sent++;
      }
      if (onlyUser || t.recipients.includes("Guruh ustozi")) {
        for (const r of graded.filter((x) => x.teacherId === p.id)) {
          await sendPhoto(p.chat!, await png(r.groupId, `${r.label} guruhi — haftalik natija`, [r]), caption);
          sent++;
        }
      }
      if (onlyUser && sent === 0) await tg("sendMessage", { chat_id: p.chat, text: "Bot ulangan ✅ Bu hafta va oʻtgan haftada baholash kiritilmagan, shuning uchun diagramma yoʻq." });
    } catch (e) {
      console.error("telegram send", p.id, e);
    }
  }
  return sent;
}

/** Every minute: the scheduled weekly send and the "send me a test" requests from Settings. */
export async function telegramTick() {
  const test = await getSetting<{ userId: string }>("telegramTest");
  if (test) {
    await db.delete(s.settings).where(eq(s.settings.key, "telegramTest"));
    console.log(new Date().toISOString(), "telegram test", await sendWeeklyReport(test.userId));
  }
  const t = await getSetting<TelegramReport>("telegramReport");
  if (!t) return;
  const day = todayIso();
  const weekday = ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const week = gradePeriods(day, "week").cur[0];
  const done = await getSetting<{ week: string }>("telegramReportSent");
  if (weekday !== t.weekday || clock < t.time || done?.week === week) return;
  await setSetting("telegramReportSent", { week });
  console.log(new Date().toISOString(), "weekly report sent to", await sendWeeklyReport());
}
