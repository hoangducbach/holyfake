CREATE TYPE "public"."trade_kind" AS ENUM('buy', 'sell', 'mint_set', 'merge_set');--> statement-breakpoint
CREATE TABLE "market_trade_cursors" (
	"market_id" uuid PRIMARY KEY NOT NULL,
	"signature" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_trades" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "market_trades_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"market_id" uuid NOT NULL,
	"signature" text NOT NULL,
	"index" integer NOT NULL,
	"slot" bigint NOT NULL,
	"ts" bigint NOT NULL,
	"wallet" text NOT NULL,
	"kind" "trade_kind" NOT NULL,
	"outcome" "market_outcome",
	"tokens_micro" numeric NOT NULL,
	"usdc_micro" numeric NOT NULL,
	"fee_micro" numeric NOT NULL
);
--> statement-breakpoint
ALTER TABLE "market_trade_cursors" ADD CONSTRAINT "market_trade_cursors_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_trades" ADD CONSTRAINT "market_trades_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "market_trades_signature_index_key" ON "market_trades" USING btree ("signature","index");--> statement-breakpoint
CREATE INDEX "market_trades_market_slot_idx" ON "market_trades" USING btree ("market_id","slot","id");