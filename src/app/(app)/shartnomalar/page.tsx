import { DbProvider } from "@/lib/data/store";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import Client from "./client";

export default async function Page() {
  const user = await requireRoute("/shartnomalar");
  const data = await loadData(user, ["crm", "charges", "paymentTotals"]);
  return (
    <DbProvider data={data} user={user}>
      <Client />
    </DbProvider>
  );
}
