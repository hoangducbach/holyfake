ALTER TABLE "markets" ADD COLUMN "mint_miss" text;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "mint_hold" text;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "mint_fake" text;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "onchain_settled" boolean DEFAULT false NOT NULL;