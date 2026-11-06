// Background jobs for the server (docker-compose `worker`).
import { createMonthlyCharges } from "../src/lib/server/charges";

const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const now = () => Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));

let lastRun = "";

async function tick() {
  const t = now();
  const key = `${t.year}-${t.month}`;
  if (t.day === "01" && Number(t.hour) === 0 && Number(t.minute) >= 5 && lastRun !== key) {
    lastRun = key;
    const r = await createMonthlyCharges(Number(t.year), Number(t.month));
    console.log(new Date().toISOString(), "monthly charges", r);
  }
}

console.log("worker started");
setInterval(() => tick().catch((e) => console.error(e)), 60_000);
