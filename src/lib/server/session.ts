import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, or, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db, schema as s } from "@/db";
import { canSee, NAV } from "@/components/shell/nav";
import type { Role } from "@/lib/data/types";
import { verifyPassword } from "./password";
import { verifyInitData } from "./telegram-auth";

export interface SessionUser {
  id: string;
  fullName: string;
  role: Role;
  branchIds: string[];
}

const COOKIE = "sid";
const DAYS = 30;
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export async function login(loginName: string, password: string): Promise<string | null> {
  const name = loginName.trim().toLowerCase();
  const phone = name.replace(/\D/g, "").slice(-9);
  const [attempt] = await db.select().from(s.loginAttempts).where(eq(s.loginAttempts.login, name));
  if (attempt?.lockedUntil && attempt.lockedUntil > new Date().toISOString().slice(0, 19).replace("T", " ")) {
    return `Juda koʻp urinish. ${LOCK_MINUTES} daqiqadan keyin qayta urining.`;
  }
  const [user] = await db
    .select()
    .from(s.users)
    .where(and(eq(s.users.active, true), or(eq(s.users.email, name), phone.length === 9 ? eq(s.users.phone, phone) : undefined)));

  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    const failures = (attempt?.failures ?? 0) + 1;
    const lockedUntil = failures >= MAX_FAILURES ? sql`now() + interval '${sql.raw(String(LOCK_MINUTES))} minutes'` : null;
    await db
      .insert(s.loginAttempts)
      .values({ login: name, failures, lockedUntil: lockedUntil as never })
      .onConflictDoUpdate({ target: s.loginAttempts.login, set: { failures: failures >= MAX_FAILURES ? 0 : failures, lockedUntil: lockedUntil as never } });
    return "Login yoki parol notoʻgʻri";
  }

  await db.delete(s.loginAttempts).where(eq(s.loginAttempts.login, name));
  await startSession(user.id);
  return null;
}

async function startSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + DAYS * 86_400_000);
  await db.insert(s.sessions).values({ tokenHash: hash(token), userId, expiresAt: expires.toISOString().slice(0, 19).replace("T", " ") });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.COOKIE_SECURE === "true", path: "/", expires });
}

/** Roles that may enter from the Telegram bot without a password. Office and finance roles always type one. */
const TELEGRAM_ROLES: Role[] = ["Ustoz", "Yordamchi", "Ustoz+Yordamchi", "Metodist", "Ingliz tili", "Mental"];

/** Signs in the staff member whose Telegram account opened the bot's Mini App. */
export async function loginWithTelegram(initData: string): Promise<string | null> {
  const telegramId = verifyInitData(initData, process.env.TELEGRAM_BOT_TOKEN ?? "");
  if (!telegramId) return "Telegram maʼlumoti tasdiqlanmadi. Botni yopib, qayta oching.";
  const users = await db.select().from(s.users).where(and(eq(s.users.active, true), eq(s.users.telegramChatId, telegramId)));
  if (!users.length) return "Telegram akkauntingiz tizimga ulanmagan. Botga /start yuborib, telefon raqamingizni ulang.";
  const user = users.find((u) => TELEGRAM_ROLES.includes(u.role as Role));
  if (!user) return "Sizning lavozimingiz uchun parol bilan kirish kerak.";
  await startSession(user.id);
  return null;
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(s.sessions).where(eq(s.sessions.tokenHash, hash(token)));
  jar.delete(COOKIE);
}

export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ id: s.users.id, fullName: s.users.fullName, role: s.users.role, branchIds: s.users.branchIds, active: s.users.active })
    .from(s.sessions)
    .innerJoin(s.users, eq(s.users.id, s.sessions.userId))
    .where(and(eq(s.sessions.tokenHash, hash(token)), gt(s.sessions.expiresAt, sql`now()`)));
  if (!row?.active) return null;
  return { id: row.id, fullName: row.fullName, role: row.role as Role, branchIds: row.branchIds };
});

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

/** Same rule as the menu: a page hidden from a role is not reachable by URL either. */
export async function requireRoute(href: string) {
  const user = await requireUser();
  const item = NAV.flatMap((n) => n.items).find((i) => i.href === href);
  if (item && !canSee(item, user.role)) notFound();
  return user;
}
