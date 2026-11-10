// Second copy of the nightly backup: encrypted and sent to a Telegram chat
// (docs/SERVER.md "Zaxira nusxa"). Runs in the worker after backup.sh at 03:00.
import { readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chunks, encryptFile } from "./backup-crypt";
import { getSetting, setSetting, tg } from "./telegram";
import { todayIso } from "../today";

const DIR = process.env.BACKUP_DIR ?? "/backups";
const PASS = process.env.BACKUP_PASSPHRASE ?? "";
const CHAT = process.env.TELEGRAM_BACKUP_CHAT_ID ?? "";
export const telegramBackupEnabled = PASS.length >= 16 && /^-?\d+$/.test(CHAT);

const clock = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

async function sendFile(name: string, src: string) {
  const enc = path.join(tmpdir(), `${name}.enc`);
  await encryptFile(src, enc, PASS);
  try {
    const parts: Buffer[] = [];
    for await (const c of chunks(enc)) parts.push(c);
    for (const [i, part] of parts.entries()) {
      const file = parts.length > 1 ? `${name}.enc.${String(i + 1).padStart(3, "0")}` : `${name}.enc`;
      const form = new FormData();
      form.set("chat_id", CHAT);
      form.set("document", new Blob([new Uint8Array(part)]), file);
      form.set("disable_notification", "true");
      await tg("sendDocument", form, 300_000);
    }
    return parts.length;
  } finally {
    await rm(enc, { force: true });
  }
}

/** Once a day after 03:20 Tashkent: sends that night's files, or a warning if there are none. */
export async function backupTick(force = false) {
  const day = todayIso();
  if (!force && clock() < "03:20") return;
  const done = await getSetting<{ day: string }>("telegramBackupSent");
  if (!force && done?.day === day) return;
  await setSetting("telegramBackupSent", { day });
  const files = (await readdir(DIR)).filter((f) => f.includes(day) && !f.endsWith(".tmp")).sort();
  if (!files.length) {
    await tg("sendMessage", { chat_id: CHAT, text: `⚠️ Safo Kids: ${day} uchun zaxira nusxa topilmadi. Serverni tekshiring.` });
    return;
  }
  const lines: string[] = [];
  for (const f of files) {
    const full = path.join(DIR, f);
    const n = await sendFile(f, full);
    lines.push(`${f} · ${mb((await stat(full)).size)}${n > 1 ? ` · ${n} qism` : ""}`);
  }
  await tg("sendMessage", { chat_id: CHAT, text: `✅ Safo Kids zaxira nusxasi, ${day}\n${lines.join("\n")}\n\nFayllar shifrlangan. Ochish yoʻriqnomasi: docs/SERVER.md`, disable_notification: true });
}
