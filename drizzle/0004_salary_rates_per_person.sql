-- Salaries are set per person only. Each role rate in force is copied to every
-- person of that role (former staff too, so past months add up the same), unless
-- they already had their own rate by then; the role rates are then removed.
INSERT INTO "salary_rates" ("id", "role", "user_id", "kind", "amount", "from_year", "from_month", "created_at", "created_by")
SELECT substr(md5(r."id" || u."id"), 1, 12), r."role", u."id", r."kind", r."amount", r."from_year", r."from_month", r."created_at", r."created_by"
FROM (
  SELECT DISTINCT ON ("role", "from_year", "from_month") * FROM "salary_rates"
  WHERE "user_id" IS NULL
  ORDER BY "role", "from_year", "from_month", "created_at" DESC
) r
JOIN "users" u ON u."role" = r."role"
WHERE NOT EXISTS (
  SELECT 1 FROM "salary_rates" p
  WHERE p."user_id" = u."id" AND p."from_year" * 12 + p."from_month" <= r."from_year" * 12 + r."from_month"
);--> statement-breakpoint
DELETE FROM "salary_rates" WHERE "user_id" IS NULL;--> statement-breakpoint
ALTER TABLE "salary_rates" ALTER COLUMN "user_id" SET NOT NULL;
