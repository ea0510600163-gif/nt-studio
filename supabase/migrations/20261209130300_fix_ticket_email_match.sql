-- Marker migration: the live fix for apply_gumroad_payment (ticket path now
-- also requires t.email = v_email) was applied to the hosted project via the
-- Supabase MCP on 2026-12-09 under the name "fix_ticket_email_match", by
-- replacing the function definition with the single added condition.
-- Fresh databases get the same condition from
-- 20261207155741_verified_gumroad_payments.sql in this repository.
-- This file is intentionally a no-op so local and hosted histories converge.
select 1;
