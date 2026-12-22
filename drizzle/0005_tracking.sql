CREATE TYPE "public"."balance_target" AS ENUM('emergency_fund', 'goal', 'portfolio');--> statement-breakpoint
CREATE TYPE "public"."reminder_kind" AS ENUM('payday', 'month_close');--> statement-breakpoint
CREATE TABLE "balance_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"target" "balance_target" NOT NULL,
	"goal_id" uuid,
	"slot" "portfolio_slot",
	"amount" bigint,
	"quantity" numeric(18, 6),
	"reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "balance_reports_target" CHECK (("balance_reports"."target" = 'emergency_fund' and "balance_reports"."goal_id" is null and "balance_reports"."slot" is null and "balance_reports"."amount" is not null and "balance_reports"."quantity" is null)
        or ("balance_reports"."target" = 'goal' and "balance_reports"."goal_id" is not null and "balance_reports"."slot" is null and "balance_reports"."amount" is not null and "balance_reports"."quantity" is null)
        or ("balance_reports"."target" = 'portfolio' and "balance_reports"."goal_id" is null and "balance_reports"."slot" is not null and "balance_reports"."amount" is null and "balance_reports"."quantity" is not null)),
	CONSTRAINT "balance_reports_non_negative" CHECK (coalesce("balance_reports"."amount", 0) >= 0 and coalesce("balance_reports"."quantity", 0) >= 0)
);
--> statement-breakpoint
ALTER TABLE "balance_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "expense_actuals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"label" text NOT NULL,
	"reference_month" date NOT NULL,
	"amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_actuals_rule_month_key" UNIQUE("rule_id","reference_month"),
	CONSTRAINT "expense_actuals_amount_non_negative" CHECK ("expense_actuals"."amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "expense_actuals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"last_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_key" UNIQUE("endpoint")
);
--> statement-breakpoint
ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reminder_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"kind" "reminder_kind" NOT NULL,
	"reference_month" date NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminder_deliveries_key" UNIQUE("plan_id","kind","reference_month")
);
--> statement-breakpoint
ALTER TABLE "reminder_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "allocation_rules" ADD COLUMN "tracked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "payday" smallint;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "remind_payday" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "remind_close" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "balance_reports" ADD CONSTRAINT "balance_reports_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balance_reports" ADD CONSTRAINT "balance_reports_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_actuals" ADD CONSTRAINT "expense_actuals_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_actuals" ADD CONSTRAINT "expense_actuals_rule_id_allocation_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."allocation_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "balance_reports_plan_idx" ON "balance_reports" USING btree ("plan_id","reported_at");--> statement-breakpoint
CREATE INDEX "expense_actuals_plan_month_idx" ON "expense_actuals" USING btree ("plan_id","reference_month");--> statement-breakpoint
CREATE INDEX "push_subscriptions_plan_idx" ON "push_subscriptions" USING btree ("plan_id");--> statement-breakpoint
ALTER TABLE "allocation_rules" ADD CONSTRAINT "allocation_rules_tracked" CHECK (not "allocation_rules"."tracked" or ("allocation_rules"."kind" = 'expense' and "allocation_rules"."due_month" is null));--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_payday_range" CHECK ("plans"."payday" is null or "plans"."payday" between 1 and 31);