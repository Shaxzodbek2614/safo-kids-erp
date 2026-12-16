// Monthly charges (docs/TZ.md section 7). Used by the worker and the Settings button.
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, schema as s } from "../../db";

/** Adds the month's charge to every paid contract that runs in it and has none yet. Safe to repeat. */
export async function createMonthlyCharges(year: number, month: number) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const rows = await db.execute<{ id: string; branch_id: string; price: string | null; discount: string | null; reason: string | null; fixed_discount: string | null; fixed_discount_reason: string | null }>(sql`
    select c.id, c.branch_id, p.price, last.discount, last.discount_reason as reason, c.fixed_discount, c.fixed_discount_reason
    from contracts c
    left join lateral (
      -- No price entered for this month yet: keep charging the branch's latest earlier price.
      select price from course_prices cp where cp.branch_id = c.branch_id and cp.year * 12 + cp.month <= ${year * 12 + month} order by cp.year desc, cp.month desc limit 1
    ) p on true
    left join lateral (
      select discount, discount_reason from charges x where x.contract_id = c.id order by x.year desc, x.month desc limit 1
    ) last on true
    where c.type = 'Pullik'
      and c.start_date < (${first}::date + interval '1 month')
      and (c.end_date is null or c.end_date >= ${first}::date)
      and not exists (select 1 from charges x where x.contract_id = c.id and x.year = ${year} and x.month = ${month})`);

  const missingPrice = new Set<string>();
  const values = rows.flatMap((r) => {
    if (r.price === null) {
      missingPrice.add(r.branch_id);
      return [];
    }
    const basePrice = Number(r.price);
    // A standing discount (set by a manager) is applied already approved; otherwise last month's one waits for approval again.
    const fixed = Math.min(Number(r.fixed_discount ?? 0), basePrice);
    if (fixed > 0) return [{ id: randomBytes(6).toString("hex"), contractId: r.id, branchId: r.branch_id, year, month, basePrice, discount: fixed, discountReason: r.fixed_discount_reason ?? r.reason, discountStatus: "Tasdiqlandi" }];
    const discount = Number(r.discount ?? 0);
    return [{ id: randomBytes(6).toString("hex"), contractId: r.id, branchId: r.branch_id, year, month, basePrice, discount, discountReason: r.reason, discountStatus: discount > 0 ? "Tasdiqlashga" : null }];
  });
  for (let i = 0; i < values.length; i += 500) await db.insert(s.charges).values(values.slice(i, i + 500));
  return { created: values.length, branchesWithoutPrice: [...missingPrice] };
}
