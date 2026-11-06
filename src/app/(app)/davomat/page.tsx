import { SCHOOL_DAYS_DESC } from "@/lib/data/calc";
import { DbProvider } from "@/lib/data/store";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import Client from "./client";

export default async function Page() {
  const user = await requireRoute("/davomat");
  const data = await loadData(user, ["crm", "attendance", "staffAttendance"], { since: SCHOOL_DAYS_DESC.at(-1) });
  return (
    <DbProvider data={data} user={user}>
      <Client />
    </DbProvider>
  );
}
