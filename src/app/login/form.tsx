"use client";

import { useActionState } from "react";
import { signIn } from "@/app/actions";

const field = "h-11 rounded-lg border border-border-strong bg-surface px-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="login" className="text-[13px] font-semibold">
          Email yoki telefon
        </label>
        <input id="login" name="login" required autoComplete="username" className={field} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="password" className="text-[13px] font-semibold">
          Parol
        </label>
        <input id="password" name="password" type="password" required autoComplete="current-password" className={field} />
      </div>
      {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>}
      <button type="submit" disabled={pending} className="h-11 rounded-lg bg-primary font-semibold text-white hover:bg-primary-hover disabled:opacity-60">
        {pending ? "Tekshirilmoqda…" : "Kirish"}
      </button>
    </form>
  );
}
