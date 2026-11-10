// Opens a backup sent to Telegram:
//   BACKUP_PASSPHRASE='...' npx tsx scripts/decrypt-backup.ts db-2026-11-10.dump.enc db-2026-11-10.dump
// A file sent in parts (.enc.001, .enc.002, …): give the first part, the rest are found next to it.
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { decryptFile } from "../src/lib/server/backup-crypt";

async function main() {
  const [src, dest] = process.argv.slice(2);
  const pass = process.env.BACKUP_PASSPHRASE ?? "";
  if (!src || !dest || !pass) throw new Error("Usage: BACKUP_PASSPHRASE=... npx tsx scripts/decrypt-backup.ts <file.enc | file.enc.001> <output>");
  let input = src;
  if (/\.enc\.\d{3}$/.test(src)) {
    input = `${dest}.joined.tmp`;
    const out = createWriteStream(input, { mode: 0o600 });
    for (let i = 1; ; i++) {
      const part = src.replace(/\d{3}$/, String(i).padStart(3, "0"));
      if (!existsSync(part)) break;
      await pipeline(createReadStream(part), out, { end: false });
    }
    await new Promise<void>((ok) => out.end(ok));
  }
  try {
    await decryptFile(input, dest, pass);
    console.log("Tayyor:", dest);
  } finally {
    if (input !== src) await rm(input, { force: true });
  }
}
main().catch((e) => {
  console.error(e instanceof Error && /auth|unsupported state/i.test(e.message) ? "Parol notoʻgʻri yoki fayl buzilgan" : e.message);
  process.exit(1);
});
