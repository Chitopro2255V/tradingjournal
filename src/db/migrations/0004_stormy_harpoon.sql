ALTER TABLE "chat_threads" DROP CONSTRAINT "chat_threads_analysis_id_market_analyses_id_fk";
--> statement-breakpoint
DROP INDEX "chat_threads_user_analysis_uq";--> statement-breakpoint
ALTER TABLE "chat_threads" ALTER COLUMN "analysis_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_threads" ADD COLUMN "symbol" text DEFAULT 'EURUSD' NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_threads" ADD COLUMN "interval" text DEFAULT '1h' NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_threads" ADD CONSTRAINT "chat_threads_analysis_id_market_analyses_id_fk" FOREIGN KEY ("analysis_id") REFERENCES "public"."market_analyses"("id") ON DELETE set null ON UPDATE no action;