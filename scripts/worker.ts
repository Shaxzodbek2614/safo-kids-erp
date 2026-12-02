// Background jobs for the server (docker-compose `worker`).
import { createMonthlyCharges } from "../src/lib/server/charges";
import { backupTick, telegramBackupEnabled } from "../src/lib/server/backup-telegram";
import { sendLeadNews } from "../src/lib/server/lead-news";
import { announceBot, pollUpdates, telegramEnabled, telegramTick } from "../src/lib/server/telegram";

const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const now = () => Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));

let lastRun = "";

async function tick() {
  if (telegramBackupEnabled) await backupTick().catch((e) => console.error("telegram backup", e));
  const t = now();
  const key = `${t.year}-${t.month}`;
  if (t.day === "01" && Number(t.hour) === 0 && Number(t.minute) >= 5 && lastRun !== key) {
    lastRun = key;
    const r = await createMonthlyCharges(Number(t.year), Number(t.month));
    console.log(new Date().toISOString(), "monthly charges", r);
  }
}

console.log("worker started", telegramBackupEnabled ? "(backups also go to Telegram)" : "");
setInterval(() => tick().catch((e) => console.error(e)), 60_000);

// Telegram: answer /start at once, check the schedule and test requests between polls.
async function telegram() {
  let last = 0;
  let announced = false;
  for (;;) {
    try {
      if (!announced) {
        console.log("telegram bot:", await announceBot());
        announced = true;
      }
      await pollUpdates();
      await sendLeadNews();
      if (Date.now() - last > 15_000) {
        last = Date.now();
        await telegramTick();
      }
    } catch (e) {
      console.error("telegram", e instanceof Error ? e.message : e);
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
}
if (telegramEnabled) telegram().catch((e) => console.error("telegram stopped", e));
else console.log("telegram bot: TELEGRAM_BOT_TOKEN is not set");
