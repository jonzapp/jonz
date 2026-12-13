-- An owner is a row in app_owners plus a sign-in that gave the authenticator
-- code (aal2). An owner with no verified authenticator isn't protected by the
-- code at all: the owner pages' code screen lets them add their first one, so
-- anyone who got into that sign-in could add their own and pass. This takes
-- such owners off the list. Someone added later sets up their authenticator
-- straight away (docs/specs/owner-admin.md, "Who gets in").

delete from public.app_owners o
where not exists (
  select 1 from auth.mfa_factors f
  where f.user_id = o.user_id and f.status = 'verified'
);
