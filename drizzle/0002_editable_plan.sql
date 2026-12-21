CREATE TYPE "public"."income_kind" AS ENUM('salary', 'extra');--> statement-breakpoint
ALTER TYPE "public"."allocation_destination" ADD VALUE 'loan_installment' BEFORE 'loan_amortization';--> statement-breakpoint
ALTER TYPE "public"."allocation_destination" ADD VALUE 'loan_costs' BEFORE 'loan_amortization';--> statement-breakpoint
CREATE TABLE "income_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"name" text NOT NULL,
	"amount" bigint NOT NULL,
	"position" integer NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "income_sources_amount_positive" CHECK ("income_sources"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "income_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plans" ALTER COLUMN "name" SET DEFAULT 'Meu plano';--> statement-breakpoint
ALTER TABLE "plans" ALTER COLUMN "emergency_target" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incomes" ADD COLUMN "kind" "income_kind" NOT NULL;--> statement-breakpoint
ALTER TABLE "incomes" ADD COLUMN "source_id" uuid;--> statement-breakpoint
ALTER TABLE "incomes" ADD COLUMN "label" text NOT NULL;--> statement-breakpoint
ALTER TABLE "loans" ADD COLUMN "monthly_costs" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "emergency_target_after_loan" bigint;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "income_sources" ADD CONSTRAINT "income_sources_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "income_sources_plan_position_idx" ON "income_sources" USING btree ("plan_id","position");--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_source_id_income_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."income_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goals_plan_position_idx" ON "goals" USING btree ("plan_id","position");--> statement-breakpoint
ALTER TABLE "allocation_rules" ADD CONSTRAINT "allocation_rules_expense_value" CHECK ("allocation_rules"."kind" <> 'expense' or (("allocation_rules"."amount" is null) <> ("allocation_rules"."percent_bp" is null)));--> statement-breakpoint
ALTER TABLE "allocation_rules" ADD CONSTRAINT "allocation_rules_percent_range" CHECK ("allocation_rules"."percent_bp" is null or "allocation_rules"."percent_bp" between 1 and 10000);