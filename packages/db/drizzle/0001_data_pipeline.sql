CREATE TYPE "public"."market_outcome" AS ENUM('MISS', 'HOLD', 'FAKE');--> statement-breakpoint
CREATE TABLE "market_proofs" (
	"market_id" uuid PRIMARY KEY NOT NULL,
	"json" text NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pool_candles" (
	"pool_address" text NOT NULL,
	"t" bigint NOT NULL,
	"o" text NOT NULL,
	"h" text NOT NULL,
	"l" text NOT NULL,
	"c" text NOT NULL,
	"v" text NOT NULL,
	CONSTRAINT "pool_candles_pool_address_t_pk" PRIMARY KEY("pool_address","t")
);
--> statement-breakpoint
CREATE TABLE "pool_fetches" (
	"pool_address" text PRIMARY KEY NOT NULL,
	"fetched_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "outcome" "market_outcome";--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "settle_price" numeric;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "touched" boolean;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "held" boolean;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "proposed_at" bigint;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "review_reason" text;--> statement-breakpoint
ALTER TABLE "market_proofs" ADD CONSTRAINT "market_proofs_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;