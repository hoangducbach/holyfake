CREATE TYPE "public"."market_state" AS ENUM('open', 'closed', 'proposed', 'under_review', 'finalized', 'voided');--> statement-breakpoint
CREATE TABLE "market_candles" (
	"market_id" uuid NOT NULL,
	"t" bigint NOT NULL,
	"o" text NOT NULL,
	"h" text NOT NULL,
	"l" text NOT NULL,
	"c" text NOT NULL,
	"v" text NOT NULL,
	CONSTRAINT "market_candles_market_id_t_pk" PRIMARY KEY("market_id","t")
);
--> statement-breakpoint
CREATE TABLE "markets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_id" uuid NOT NULL,
	"reference_pool" text NOT NULL,
	"p0" numeric NOT NULL,
	"k" numeric NOT NULL,
	"k_bps" integer NOT NULL,
	"duration_sec" integer NOT NULL,
	"open_ts" bigint NOT NULL,
	"close_ts" bigint NOT NULL,
	"state" "market_state" DEFAULT 'open' NOT NULL,
	"touched_at" bigint,
	"p0_data_hash" text NOT NULL,
	"last_price" numeric,
	"price_updated_at" bigint,
	"onchain_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "markets_close_after_open" CHECK ("markets"."close_ts" = "markets"."open_ts" + "markets"."duration_sec")
);
--> statement-breakpoint
CREATE TABLE "tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"address" text NOT NULL,
	"symbol" text,
	"name" text,
	"image_url" text,
	"safety" jsonb,
	"safety_fetched_at" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tokens_address_unique" UNIQUE("address")
);
--> statement-breakpoint
ALTER TABLE "market_candles" ADD CONSTRAINT "market_candles_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "markets" ADD CONSTRAINT "markets_token_id_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "markets_token_k_duration_open_ts_key" ON "markets" USING btree ("token_id","k_bps","duration_sec","open_ts");--> statement-breakpoint
CREATE UNIQUE INDEX "markets_one_open_per_token_k_duration" ON "markets" USING btree ("token_id","k_bps","duration_sec") WHERE "markets"."state" = 'open';--> statement-breakpoint
CREATE INDEX "markets_state_close_ts_idx" ON "markets" USING btree ("state","close_ts");