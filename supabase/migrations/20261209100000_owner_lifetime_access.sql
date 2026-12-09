alter table public.profiles add column lifetime_access boolean not null default false;

-- Owner lifetime grants are NOT seeded from this repository (no personal
-- emails or credit amounts in git). Grant manually per user UUID in the
-- Supabase SQL editor when needed, e.g.:
--
--   update public.profiles
--      set lifetime_access = true,
--          plan_id = 'pro',
--          subscription_status = 'active',
--          current_period_end = null
--    where user_id = '<USER_UUID>';
--
-- To revoke a previously seeded grant:
--
--   update public.profiles
--      set lifetime_access = false
--    where user_id = '<USER_UUID>';
