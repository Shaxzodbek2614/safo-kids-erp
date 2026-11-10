import Image from "next/image";
import { notFound } from "next/navigation";
import { financeIndex } from "@/lib/data/calc";
import { date, money, phone } from "@/lib/format";
import { loadData } from "@/lib/server/load";
import { requireRoute } from "@/lib/server/session";
import { PrintButton } from "./print-button";

export const metadata = { title: "Shartnoma varaqasi" };

/** One A4 sheet per contract; the browser's "Save as PDF" makes the file. */
export default async function Page({ searchParams }: PageProps<"/chop/shartnoma">) {
  const user = await requireRoute("/shartnomalar");
  const { id } = await searchParams;
  const contractId = typeof id === "string" ? id : "";
  const d = await loadData(user, ["crm", "contacts", "finance"], { contractId });
  const c = d.contracts.find((x) => x.id === contractId);
  if (!c) notFound();
  const s = d.students.find((x) => x.id === c.studentId);
  const g = d.groups.find((x) => x.id === c.groupId);
  const teacher = d.users.find((u) => u.id === g?.teacherId);
  const branch = d.branches.find((b) => b.id === c.branchId);
  const f = financeIndex(d).get(c.id);

  const row = (label: string, value: React.ReactNode) => (
    <tr>
      <th className="w-52 border border-neutral-300 bg-neutral-50 px-3 py-2 text-left font-semibold">{label}</th>
      <td className="border border-neutral-300 px-3 py-2">{value || "—"}</td>
    </tr>
  );

  return (
    <div className="min-h-screen bg-neutral-100 py-6 text-neutral-900 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 px-4 print:hidden">
        <PrintButton backHref={`/shartnomalar/korish?id=${c.id}`} />
      </div>
      <article className="mx-auto max-w-[210mm] bg-white p-[18mm] text-[13px] leading-relaxed shadow print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-center justify-between border-b-2 border-neutral-800 pb-4">
          <div className="flex items-center gap-3">
            <Image src="/logo-mark.png" alt="" width={48} height={48} className="h-12 w-auto" />
            <div>
              <p className="text-lg font-extrabold">Safo Kids</p>
              <p className="text-neutral-600">{branch?.name}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-lg font-extrabold">Shartnoma № {c.number}</p>
            <p className="text-neutral-600">{date(c.startDate)}</p>
          </div>
        </header>

        <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide">Tarbiyalanuvchi</h2>
        <table className="w-full border-collapse">
          <tbody>
            {row("Familiyasi, ismi", s ? `${s.lastName} ${s.firstName} ${s.parentName}`.trim() : "")}
            {row("Tugʻilgan sanasi", s?.birthDate ? date(s.birthDate) : "")}
            {row("Jinsi", s?.gender)}
            {row("Guruh", g ? `${g.name}${teacher ? ` · ${teacher.fullName}` : ""}` : "")}
            {row("Tugʻilganlik guvohnomasi", c.hasCertificate || c.certificate ? "Taqdim etilgan" : "Taqdim etilmagan")}
          </tbody>
        </table>

        <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide">Ota-ona</h2>
        <table className="w-full border-collapse">
          <tbody>
            {row("Otasi", [c.fatherName, c.fatherPhone && phone(c.fatherPhone)].filter(Boolean).join(", "))}
            {row("Onasi", [c.motherName, c.motherPhone && phone(c.motherPhone)].filter(Boolean).join(", "))}
            {row("Manzil", c.address)}
          </tbody>
        </table>

        <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide">Shartlar</h2>
        <table className="w-full border-collapse">
          <tbody>
            {row("Shartnoma turi", c.type)}
            {row("Boshlanish sanasi", date(c.startDate))}
            {row("Tugash sanasi", c.endDate ? date(c.endDate) : "Belgilanmagan")}
            {row("Oylik toʻlov", f?.monthlyPrice ? `${money(f.monthlyPrice)} soʻm` : "")}
          </tbody>
        </table>

        <div className="mt-16 grid grid-cols-2 gap-12">
          {["Bogʻcha nomidan", "Ota-ona"].map((who) => (
            <div key={who}>
              <p className="font-semibold">{who}</p>
              <div className="mt-12 border-t border-neutral-800 pt-1 text-xs text-neutral-600">Imzo, F.I.Sh.</div>
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}
