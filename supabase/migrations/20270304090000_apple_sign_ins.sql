-- Sign in with Apple's tokens (docs/specs/apple-sign-in.md).
--
-- Apple asks an app that offers Sign in with Apple to end Apple's link to an
-- account when the account is deleted (Apple's TN3194), and the only way is
-- Apple's revoke endpoint, given a token Apple issued for that person. Right
-- after someone signs in with Apple, the app sends the API Apple's one-time
-- code, and the API swaps it for a lasting refresh token and keeps it here,
-- one per person and client (the iPhone app or the website). The tick's
-- account deletion revokes each and removes the row; Apple's notice that
-- someone stopped using Apple with Jonz, or deleted their Apple account,
-- removes them by apple_sub.
--
-- Server only: the API writes and reads it with the service role, and the
-- token is useless without Jonz's key from Apple, which only the API holds.

create table public.apple_sign_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  client_id text not null constraint apple_sign_ins_client_id_check
    check (client_id in ('app.jonz', 'app.jonz.web')),
  apple_sub text not null check (char_length(apple_sub) between 1 and 200),
  refresh_token text not null check (char_length(refresh_token) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint apple_sign_ins_user_id_client_id_key unique (user_id, client_id)
);

create index apple_sign_ins_apple_sub_idx on public.apple_sign_ins (apple_sub);

create trigger apple_sign_ins_set_updated_at
  before update on public.apple_sign_ins
  for each row execute function public.set_updated_at();

comment on table public.apple_sign_ins is 'Apple''s refresh token for each person who signed in with Apple, per client (the iPhone app or the website), kept to end Apple''s link when their account is deleted. Server only.';

alter table public.apple_sign_ins enable row level security;
revoke all on public.apple_sign_ins from public, anon, authenticated;
grant select, insert, update, delete on public.apple_sign_ins to service_role;
