import { AppShell } from "@/components/shell/app-shell";
import { TelegramKeepOpen } from "@/components/telegram-keep-open";
import { requireUser } from "@/lib/server/session";
import { db, schema } from "@/db";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const branches = await db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).orderBy(schema.branches.name);
  return (
    <AppShell user={user} branches={branches}>
      {children}
      <TelegramKeepOpen />
    </AppShell>
  );
}
