CREATE TABLE "debt_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"contract_id" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" text
);
--> statement-breakpoint
ALTER TABLE "debt_comments" ADD CONSTRAINT "debt_comments_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "debt_comments_contract" ON "debt_comments" USING btree ("contract_id");