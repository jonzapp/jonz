-- The side-by-side check over every house (docs/specs/one-ledger.md): where
-- the ledger, worked out from what happened, and today's sums disagree, as
-- at the start of each house's current week. Read only: run it by hand
-- against a database (psql -f, or the Supabase SQL editor). No rows means
-- they agree everywhere.

select h.id as house_id, d.user_id, d.what, d.month, d.ledger, d.today
from public.houses h
cross join lateral public.ledger_check(
  h.id,
  coalesce((select max(w.starts_on) from public.weeks w where w.house_id = h.id and w.starts_at <= now()), current_date)
) d
order by h.id, d.what, d.month, d.user_id;
