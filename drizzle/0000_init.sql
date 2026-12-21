CREATE TYPE "public"."allocation_destination" AS ENUM('tithe', 'expense', 'emergency_fund', 'portfolio', 'goal', 'car_installment', 'car_costs', 'loan_amortization');--> statement-breakpoint
CREATE TYPE "public"."allocation_status" AS ENUM('pending', 'done');--> statement-breakpoint
CREATE TYPE "public"."goal_kind" AS ENUM('savings', 'loan_payoff');--> statement-breakpoint
CREATE TYPE "public"."income_source" AS ENUM('salary_full', 'salary_pj', 'internship', 'extra');--> statement-breakpoint
CREATE TYPE "public"."loan_status" AS ENUM('planned', 'active', 'paid');--> statement-breakpoint
CREATE TYPE "public"."market_snapshot_kind" AS ENUM('rate', 'quote', 'fixed_income');--> statement-breakpoint
CREATE TYPE "public"."portfolio_slot" AS ENUM('cash', 'reits', 'equities', 'international');--> statement-breakpoint
CREATE TYPE "public"."rule_kind" AS ENUM('tithe', 'expense', 'emergency_fund', 'portfolio', 'goals');--> statement-breakpoint
CREATE TABLE "allocation_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"kind" "rule_kind" NOT NULL,
	"label" text NOT NULL,
	"priority" integer NOT NULL,
	"amount" bigint,
	"percent_bp" integer,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "allocation_rules_amount_non_negative" CHECK ("allocation_rules"."amount" is null or "allocation_rules"."amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "allocation_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"income_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"destination" "allocation_destination" NOT NULL,
	"label" text NOT NULL,
	"amount" bigint NOT NULL,
	"reason" text NOT NULL,
	"instruction" text NOT NULL,
	"rule_id" uuid,
	"goal_id" uuid,
	"portfolio_slot" "portfolio_slot",
	"portfolio_quantity" numeric(18, 6),
	"portfolio_spend" bigint,
	"status" "allocation_status" DEFAULT 'pending' NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "allocations_amount_non_negative" CHECK ("allocations"."amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "allocations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" "goal_kind" NOT NULL,
	"name" text NOT NULL,
	"target" bigint NOT NULL,
	"initial_balance" bigint DEFAULT 0 NOT NULL,
	"planned_start" date,
	"planned_end" date,
	"product_hint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goals_plan_position_key" UNIQUE("plan_id","position")
);
--> statement-breakpoint
ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "incomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"source" "income_source" NOT NULL,
	"channel" text DEFAULT 'manual' NOT NULL,
	"received_on" date NOT NULL,
	"reference_month" date NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "incomes_amount_positive" CHECK ("incomes"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "incomes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "loans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"principal" bigint NOT NULL,
	"monthly_rate" numeric(10, 8) NOT NULL,
	"installments" integer NOT NULL,
	"installment" bigint NOT NULL,
	"monthly_car_costs" bigint NOT NULL,
	"extra_amortization" bigint NOT NULL,
	"balance" bigint NOT NULL,
	"start_month" date,
	"status" "loan_status" DEFAULT 'planned' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loans_plan_key" UNIQUE("plan_id")
);
--> statement-breakpoint
ALTER TABLE "loans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "market_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid,
	"kind" "market_snapshot_kind" NOT NULL,
	"key" text NOT NULL,
	"value" numeric(18, 6) NOT NULL,
	"change30d" numeric(10, 6),
	"source" text NOT NULL,
	"reference_date" date NOT NULL,
	"payload" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_snapshots_key" UNIQUE NULLS NOT DISTINCT("plan_id","kind","key","reference_date")
);
--> statement-breakpoint
ALTER TABLE "market_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "monthly_tips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"reference_month" date NOT NULL,
	"income_id" uuid,
	"tips" jsonb NOT NULL,
	"summary" text NOT NULL,
	"ai_text" text,
	"snapshot_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "monthly_tips" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"monthly_income" bigint NOT NULL,
	"month_turn_day" smallint DEFAULT 25 NOT NULL,
	"goal_monthly_yield" numeric(8, 6) NOT NULL,
	"emergency_target" bigint NOT NULL,
	"emergency_target_after_car" bigint NOT NULL,
	"emergency_initial_balance" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_user_id_key" UNIQUE("user_id"),
	CONSTRAINT "plans_month_turn_day_range" CHECK ("plans"."month_turn_day" between 1 and 31)
);
--> statement-breakpoint
ALTER TABLE "plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "portfolio_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"slot" "portfolio_slot" NOT NULL,
	"label" text NOT NULL,
	"ticker" text NOT NULL,
	"target_bp" integer DEFAULT 2500 NOT NULL,
	"initial_quantity" numeric(18, 6) DEFAULT 0 NOT NULL,
	"unit_price" bigint NOT NULL,
	"min_fraction" numeric(10, 4) DEFAULT 1 NOT NULL,
	"unit_label" text DEFAULT 'cota' NOT NULL,
	"price_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolio_positions_plan_slot_key" UNIQUE("plan_id","slot")
);
--> statement-breakpoint
ALTER TABLE "portfolio_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "allocation_rules" ADD CONSTRAINT "allocation_rules_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_income_id_incomes_id_fk" FOREIGN KEY ("income_id") REFERENCES "public"."incomes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_rule_id_allocation_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."allocation_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_snapshots" ADD CONSTRAINT "market_snapshots_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_tips" ADD CONSTRAINT "monthly_tips_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_tips" ADD CONSTRAINT "monthly_tips_income_id_incomes_id_fk" FOREIGN KEY ("income_id") REFERENCES "public"."incomes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_positions" ADD CONSTRAINT "portfolio_positions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "allocation_rules_plan_priority_idx" ON "allocation_rules" USING btree ("plan_id","priority");--> statement-breakpoint
CREATE INDEX "allocations_plan_status_idx" ON "allocations" USING btree ("plan_id","status");--> statement-breakpoint
CREATE INDEX "allocations_income_idx" ON "allocations" USING btree ("income_id");--> statement-breakpoint
CREATE INDEX "incomes_plan_month_idx" ON "incomes" USING btree ("plan_id","reference_month");--> statement-breakpoint
CREATE INDEX "monthly_tips_plan_month_idx" ON "monthly_tips" USING btree ("plan_id","reference_month");