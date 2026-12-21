CREATE TYPE "public"."portfolio_pick" AS ENUM('accumulating', 'rebalance', 'rotation', 'opportunity', 'split');--> statement-breakpoint
ALTER TABLE "allocation_rules" ADD COLUMN "due_month" smallint;--> statement-breakpoint
ALTER TABLE "allocations" ADD COLUMN "portfolio_pick" "portfolio_pick";--> statement-breakpoint
ALTER TABLE "allocation_rules" ADD CONSTRAINT "allocation_rules_due_month" CHECK ("allocation_rules"."due_month" is null or ("allocation_rules"."kind" = 'expense' and "allocation_rules"."amount" is not null and "allocation_rules"."due_month" between 1 and 12));