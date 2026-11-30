-- Run once in the Supabase SQL editor. One small key/value table holds the team's edits.
-- The original dataset is NOT stored here: it ships with the app (public/attendee.json) and is never modified.
create table if not exists kv (key text primary key, value jsonb not null);

-- PROTOTYPE ONLY: open read/write for the anon key so the demo works without sign-in.
-- Replace with authenticated policies before using this for anything real.
alter table kv enable row level security;
create policy "open kv" on kv for all using (true) with check (true);
-- The app writes the default edits (targets, budget caps, tasks...) the first time it sees an empty table.
