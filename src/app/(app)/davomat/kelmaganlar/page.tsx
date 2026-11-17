import { DbProvider } from "@/lib/data/store";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import { todayIso } from "@/lib/today";
import Client from "./client";

export const metadata = { title: "Kelmaganlar" };

/** All absences of the last 90 days, by day (AppSheet's "Davomatlar › Kelmaganlar"). */
export default async function Page() {
  const user = await requireRoute("/davomat");
  const since = new Date(Date.parse(todayIso()) - 90 * 86_400_000).toISOString().slice(0, 10);
  const data = await loadData(user, ["crm", "absences"], { since });
  return (
    <DbProvider data={data} user={user}>
      <Client />
    </DbProvider>
  );
}
