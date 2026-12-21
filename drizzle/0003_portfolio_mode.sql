CREATE TYPE "public"."portfolio_mode" AS ENUM('rebalance', 'split');--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "portfolio_mode" "portfolio_mode" DEFAULT 'rebalance' NOT NULL;