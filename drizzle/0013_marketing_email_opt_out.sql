ALTER TABLE "users" ADD COLUMN "marketing_emails_opt_out_at" timestamp with time zone;-->statement-breakpoint
ALTER TABLE "users" ADD COLUMN "scheduled_marketing_email_ids" jsonb;