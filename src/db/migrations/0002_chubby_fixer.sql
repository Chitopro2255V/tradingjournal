CREATE TABLE "market_analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"interval" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_candle_at" timestamp with time zone NOT NULL,
	"last_price" numeric(14, 5) NOT NULL,
	"atr" numeric(14, 5),
	"bias" text NOT NULL,
	"stale" boolean DEFAULT false NOT NULL,
	"result" jsonb NOT NULL,
	"model" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "kind" text DEFAULT 'review' NOT NULL;--> statement-breakpoint
CREATE INDEX "market_analyses_pair_created_idx" ON "market_analyses" USING btree ("symbol","interval","created_at");--> statement-breakpoint
CREATE INDEX "market_analyses_created_idx" ON "market_analyses" USING btree ("created_at");