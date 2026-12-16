ALTER TABLE "contracts" ADD COLUMN "fixed_discount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "fixed_discount_reason" text;