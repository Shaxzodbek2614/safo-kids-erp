// Checks the data a Telegram Mini App hands to the page. Telegram signs it with
// the bot token, so a valid signature proves which Telegram account opened it.
import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_AGE_SECONDS = 3600;

/** Returns the Telegram user id, or null if the data is forged, altered or old. */
export function verifyInitData(initData: string, botToken: string, now = Date.now()): string | null {
  if (!botToken || !initData || initData.length > 4096) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  const check = [...params.entries()]
    .filter(([k]) => k !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) return null;
  const age = now / 1000 - Number(params.get("auth_date"));
  if (!Number.isFinite(age) || age < -60 || age > MAX_AGE_SECONDS) return null;
  try {
    const id = (JSON.parse(params.get("user") ?? "") as { id?: unknown }).id;
    return typeof id === "number" && Number.isSafeInteger(id) ? String(id) : null;
  } catch {
    return null;
  }
}
