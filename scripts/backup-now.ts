// Sends today's backup files to the Telegram backup chat at once:
//   docker compose exec worker npx tsx scripts/backup-now.ts
import { backupTick, telegramBackupEnabled } from "../src/lib/server/backup-telegram";

if (!telegramBackupEnabled) {
  console.error("BACKUP_PASSPHRASE and TELEGRAM_BACKUP_CHAT_ID are not set");
  process.exit(1);
}
backupTick(true)
  .then(() => {
    console.log("sent");
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
