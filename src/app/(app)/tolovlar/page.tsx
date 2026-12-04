import { DbProvider } from "@/lib/data/store";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import { todayIso } from "@/lib/today";
import Client from "./client";

export default async function Page({ searchParams }: PageProps<"/tolovlar">) {
  const user = await requireRoute("/tolovlar");
  const { oy } = await searchParams;
  const thisMonth = Number(todayIso().slice(5, 7));
  const asked = Number(typeof oy === "string" ? oy : NaN);
  // Only the chosen month of this year is sent; the month picker reloads the page.
  const month = Number.isInteger(asked) && asked >= 1 && asked <= thisMonth ? asked : thisMonth;
  const data = await loadData(user, ["crm", "finance", "payments", "dailyPayments"], { month, paidInMonth: true });
  return (
    <DbProvider data={data} user={user}>
      <Client month={month} />
    </DbProvider>
  );
}
