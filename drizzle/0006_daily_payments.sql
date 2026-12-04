CREATE TABLE "daily_payments" (
	"id" text PRIMARY KEY NOT NULL,
	"branch_id" text NOT NULL,
	"date" date NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"amount" bigint DEFAULT 0 NOT NULL,
	"cash_type" text NOT NULL,
	"account_id" text NOT NULL,
	"non_cash_status" text,
	"non_cash_confirmed_by" text,
	"comment" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "daily_account_id" text;--> statement-breakpoint
ALTER TABLE "daily_payments" ADD CONSTRAINT "daily_payments_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_payments" ADD CONSTRAINT "daily_payments_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "daily_payments_period" ON "daily_payments" USING btree ("year","month");--> statement-breakpoint
CREATE INDEX "daily_payments_account" ON "daily_payments" USING btree ("account_id");--> statement-breakpoint
-- One daily cash box per branch, run by the same people as the branch's own box: "Safo Kids 2" -> "2-Filial kunlik hisobi".
INSERT INTO "accounts" ("id", "cash_type", "name", "responsibles", "initial_balance")
SELECT substr(md5('daily' || b.id), 1, 8), 'Cash',
  CASE WHEN b.name ~ '\d+\s*$' THEN substring(b.name from '(\d+)\s*$') || '-Filial kunlik hisobi' ELSE b.name || ' kunlik hisobi' END,
  coalesce(a.responsibles, '{}'), 0
FROM "branches" b LEFT JOIN "accounts" a ON a.id = b.account_id
WHERE b.daily_account_id IS NULL
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
UPDATE "branches" SET "daily_account_id" = substr(md5('daily' || id), 1, 8) WHERE "daily_account_id" IS NULL;
