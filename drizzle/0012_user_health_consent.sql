ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "health_consent_at" timestamp with time zone;
--> statement-breakpoint
-- Inga uttryckliga hälsosamtycken fanns före denna migration: rensa sjukdata tills användaren samtycker.
DELETE FROM "sick_leave_periods"
WHERE "user_id" IN (
  SELECT "id" FROM "users" WHERE "health_consent_at" IS NULL
);
