import { DbProvider } from "@/lib/data/store";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import { todayIso } from "@/lib/today";
import Client from "./client";

export default async function Page() {
  const user = await requireRoute("/sozlamalar");
  const data = await loadData(user, ["leads", "settings", "grades"], {
    leadsLite: true,
    // The weekly report preview compares this week with the last one.
    since: new Date(Date.parse(todayIso()) - 14 * 86_400_000).toISOString().slice(0, 10),
  });
  return (
    <DbProvider data={data} user={user}>
      <Client />
    </DbProvider>
  );
}
