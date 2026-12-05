ALTER TABLE "accounts" ADD COLUMN "kind" text DEFAULT 'main' NOT NULL;--> statement-breakpoint
UPDATE "accounts" SET "kind" = 'daily' WHERE "id" IN (SELECT "daily_account_id" FROM "branches" WHERE "daily_account_id" IS NOT NULL);
--> statement-breakpoint
-- The daily boxes' own head account, run by the same people as Bosh hisob.
INSERT INTO "accounts" ("id", "cash_type", "name", "responsibles", "initial_balance", "kind")
SELECT substr(md5('daily-head'), 1, 8), 'Cash', 'Kunlik bosh hisob', coalesce((SELECT "responsibles" FROM "accounts" WHERE "name" = 'Bosh hisob' LIMIT 1), '{}'), 0, 'daily'
ON CONFLICT ("id") DO NOTHING;
