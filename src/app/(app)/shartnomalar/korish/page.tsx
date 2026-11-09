import { DbProvider } from "@/lib/data/store";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import Client from "./client";

export default async function Page({ searchParams }: PageProps<"/shartnomalar/korish">) {
  const user = await requireRoute("/shartnomalar");
  const { id } = await searchParams;
  const contractId = typeof id === "string" ? id : "";
  const data = await loadData(user, ["crm", "contacts", "charges", "payments", "attendance", "grades"], { contractId });
  return (
    <DbProvider data={data} user={user}>
      <Client />
    </DbProvider>
  );
}
