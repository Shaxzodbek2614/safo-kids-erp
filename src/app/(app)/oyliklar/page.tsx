import { DbProvider } from "@/lib/data/store";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import Client from "./client";

export default async function Page() {
  const user = await requireRoute("/oyliklar");
  const data = await loadData(user, ["salaries", "staffAttendance"]);
  return (
    <DbProvider data={data} user={user}>
      <Client />
    </DbProvider>
  );
}
