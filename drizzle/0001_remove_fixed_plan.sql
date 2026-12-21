ALTER TABLE "goals" DROP CONSTRAINT "goals_plan_position_key";--> statement-breakpoint
ALTER TABLE "allocations" ALTER COLUMN "destination" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."allocation_destination";--> statement-breakpoint
CREATE TYPE "public"."allocation_destination" AS ENUM('expense', 'emergency_fund', 'portfolio', 'goal', 'loan_amortization');--> statement-breakpoint
ALTER TABLE "allocations" ALTER COLUMN "destination" SET DATA TYPE "public"."allocation_destination" USING "destination"::"public"."allocation_destination";--> statement-breakpoint
ALTER TABLE "allocation_rules" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."rule_kind";--> statement-breakpoint
CREATE TYPE "public"."rule_kind" AS ENUM('expense', 'emergency_fund', 'portfolio', 'goals');--> statement-breakpoint
ALTER TABLE "allocation_rules" ALTER COLUMN "kind" SET DATA TYPE "public"."rule_kind" USING "kind"::"public"."rule_kind";--> statement-breakpoint
ALTER TABLE "goals" DROP COLUMN "planned_start";--> statement-breakpoint
ALTER TABLE "incomes" DROP COLUMN "source";--> statement-breakpoint
ALTER TABLE "loans" DROP COLUMN "monthly_car_costs";--> statement-breakpoint
ALTER TABLE "loans" DROP COLUMN "extra_amortization";--> statement-breakpoint
ALTER TABLE "plans" DROP COLUMN "monthly_income";--> statement-breakpoint
ALTER TABLE "plans" DROP COLUMN "emergency_target_after_car";--> statement-breakpoint
DROP TYPE "public"."income_source";