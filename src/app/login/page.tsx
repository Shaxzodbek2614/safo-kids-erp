import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/session";
import { LoginForm } from "./form";

export const metadata = { title: "Kirish" };

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-primary p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-white/15" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3c-2.5 3-6 4-6 8a6 6 0 0 0 12 0c0-4-3.5-5-6-8Z" />
              <path d="M9.5 13.5a2.5 2.5 0 0 0 5 0" />
            </svg>
          </span>
          <span className="text-lg font-extrabold">Safo Kids</span>
        </div>
        <div>
          <h1 className="max-w-md text-4xl font-extrabold leading-tight tracking-tight">Bogʻchangizni bitta joydan boshqaring</h1>
          <p className="mt-4 max-w-md text-white/80">Lidlar, shartnomalar, toʻlovlar, davomat va oyliklar — toʻrtala filial uchun.</p>
        </div>
        <p className="text-sm text-white/60">© 2026 Safo Kids</p>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-extrabold tracking-tight">Tizimga kirish</h2>
          <p className="mt-1 text-sm text-muted">Email yoki telefon raqamingiz bilan kiring</p>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
