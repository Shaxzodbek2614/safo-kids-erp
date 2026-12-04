import { DbProvider } from "@/lib/data/store";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import { todayIso } from "@/lib/today";
import Client from "./client";

export default async function Page() {
  const user = await requireRoute("/");
  const data = await loadData(user, ["crm", "recentLeads", "finance", "paymentTotals", "dailyPayments", "pendingApprovals", "pendingTransfers", "latestAttendance"], {
    // This month and the last one are all the dashboard shows.
    paymentsFromMonth: Number(todayIso().slice(5, 7)) - 1,
    noContractStudents: true,
  });
  return (
    <DbProvider data={data} user={user}>
      <Client />
    </DbProvider>
  );
}
