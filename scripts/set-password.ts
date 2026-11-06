// Sets a user's password:  npm run set-password -- <email-or-phone> <password>
// Used for the first Admin; later passwords are set from the app.
import { eq, or } from "drizzle-orm";
import { db, schema as s } from "../src/db";
import { hashPassword } from "../src/lib/server/password";

async function main() {
  const [login, password] = process.argv.slice(2);
  if (!login || !password || password.length < 8) throw new Error("Usage: npm run set-password -- <email-or-phone> <password (8+ chars)>");
  const hash = await hashPassword(password);
  const phone = login.replace(/\D/g, "").slice(-9);
  const rows = await db.update(s.users).set({ passwordHash: hash }).where(or(eq(s.users.email, login.toLowerCase()), phone.length === 9 ? eq(s.users.phone, phone) : undefined)).returning({ name: s.users.fullName, role: s.users.role });
  console.log(rows.length ? `Parol oʻrnatildi: ${rows[0].name} (${rows[0].role})` : "Foydalanuvchi topilmadi");
  process.exit(rows.length ? 0 : 1);
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
