import Image from "next/image";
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
          <span className="inline-flex size-12 items-center justify-center rounded-xl bg-white p-1">
            <Image src="/logo-mark.png" alt="" width={40} height={40} priority />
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
          <Image src="/logo.png" alt="Safo bogʻchasi" width={431} height={640} priority className="mx-auto mb-8 h-44 w-auto lg:hidden" />
          <h2 className="text-2xl font-extrabold tracking-tight">Tizimga kirish</h2>
          <p className="mt-1 text-sm text-muted">Email yoki telefon raqamingiz bilan kiring</p>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
