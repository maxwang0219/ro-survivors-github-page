-- Run on your own Supabase project. Replace this placeholder before running.
begin;
create schema if not exists ro_private;
revoke all on schema ro_private from public, anon, authenticated;
create table if not exists ro_private.saves (
  player uuid not null references auth.users(id) on delete cascade,
  revision bigint not null,
  saved_at timestamptz not null default clock_timestamp(),
  payload text not null check (octet_length(payload) between 1 and 16777216),
  primary key (player, revision)
);
alter table ro_private.saves enable row level security;
revoke all on ro_private.saves from public, anon, authenticated;

-- Only the player's own verified Google identity can reach this private table.
create or replace function public.ro_sync(player_id uuid, known bigint default null,
  upload text default null, restore_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  head bigint;
  result jsonb;
  allowed_email constant text := 'YOUR_GOOGLE_EMAIL';
begin
  if who is null or who is distinct from player_id or
     not exists (select 1 from auth.users u where u.id = who
       and u.email_confirmed_at is not null and lower(u.email) = lower(allowed_email)
       and u.raw_app_meta_data->>'provider' = 'google') then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text, 0));
  select coalesce(max(revision),0) into head from ro_private.saves where player = who;
  if upload is not null then
    if known is distinct from head or restore_version is not null then
      raise exception 'Version conflict' using errcode = 'PT409';
    end if;
    if octet_length(upload) > 16777216 or
       (upload::jsonb->>'format') is distinct from 'ro-survivors-save' or
       jsonb_typeof(upload::jsonb->'data'->'ro-survivors.characters.v1') is distinct from 'array'
       then raise exception 'Invalid save'; end if;
    head := head + 1;
    insert into ro_private.saves(player,revision,payload) values(who,head,upload);
    delete from ro_private.saves where player = who and revision <= head - 5;
  end if;
  select jsonb_build_object('revision',head,
    'history',coalesce(jsonb_agg(jsonb_build_object('revision',revision,'at',saved_at)
                         order by revision desc),'[]'::jsonb),
    'payload',case when upload is null and (restore_version is not null or known is distinct from head)
      then max(payload) filter (where revision = coalesce(restore_version,head)) end)
    into result from ro_private.saves where player = who;
  return result;
end $$;
revoke all on function public.ro_sync(uuid,bigint,text,bigint) from public,anon,authenticated;
grant execute on function public.ro_sync(uuid,bigint,text,bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
