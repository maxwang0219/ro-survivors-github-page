-- Optional, private, bounded LeiJi NPC advice sync. Install only after testing.
-- No game save schema, data, billing plan or existing RPC is modified.
begin;
create table if not exists ro_private.npc_advice (
  player uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision >= 0),
  advice jsonb not null check (jsonb_typeof(advice)='array' and jsonb_array_length(advice)<=128
    and octet_length(advice::text)<=262144),
  updated_at timestamptz not null default clock_timestamp(),
  sent_day date not null default (timezone('UTC',now())::date),
  sent_bytes bigint not null default 0 check(sent_bytes>=0 and sent_bytes<=8388608)
);
alter table ro_private.npc_advice add column if not exists sent_day date not null default (timezone('UTC',now())::date);
alter table ro_private.npc_advice add column if not exists sent_bytes bigint not null default 0;
alter table ro_private.npc_advice enable row level security;
revoke all on ro_private.npc_advice from public, anon, authenticated;
create or replace function public.ro_npc_advice_sync(player_id uuid, known bigint default 0, upload jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  save_head bigint;
  head bigint := 0;
  previous jsonb := '[]'::jsonb;
  merged jsonb := '[]'::jsonb;
  row jsonb;
  candidate jsonb;
  gear_row jsonb;
  affix_row jsonb;
  team_row jsonb;
  counter_name text;
  today date := timezone('UTC',clock_timestamp())::date;
  budget_day date;
  sent bigint;
  response_bytes bigint;
begin
  if who is null or who is distinct from player_id then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  -- Reuse the existing verified Google owner allowlist and native save lock.
  -- Supplying its current head performs an authorization read, not an upload.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(who::text,0));
  select coalesce(max(revision),0) into save_head from ro_private.saves where player=who;
  perform public.ro_sync(who,save_head,null,null);
  if known is null or known<0 or upload is null or jsonb_typeof(upload)<>'array' then
    raise exception 'Invalid advice';
  end if;
  if jsonb_array_length(upload)>128 or octet_length(upload::text)>262144 then raise exception 'Advice quota exceeded'; end if;
  for row in select value from jsonb_array_elements(upload) loop
    if jsonb_typeof(row)<>'object' then raise exception 'Invalid advice'; end if;
    if octet_length(row::text)>9000 or row->>'account' is distinct from '0000000000000000'
      or coalesce(row->>'hero','') !~ '^[A-Za-z0-9_-]{1,80}$'
      or coalesce(row->>'build','') !~ '^[0-9a-f]{16}$'
      or coalesce(row->>'common','') !~ '^[0-9a-f]{16}$'
      or coalesce(row->>'mode','') not in ('clear','raid','boss')
      or length(coalesce(row->>'stage','')) not between 1 and 80
      or length(coalesce(row->>'ruleset','')) not between 1 and 256
      or coalesce(row->>'at','') !~ '^[0-9]{1,16}$'
      or coalesce(row->>'difficulty','') !~ '^[0-9]{1,3}$'
      or coalesce(row->>'teamConfig','') !~ '^[0-9a-f]{16}$'
      or coalesce(row->'baseline'->>'runs','')<>'5' or coalesce(row->'confirmed'->>'runs','')<>'10'
      or jsonb_typeof(row->'skills') is distinct from 'array' or jsonb_typeof(row->'gear') is distinct from 'array'
      or jsonb_typeof(row->'stats') is distinct from 'object' or jsonb_typeof(row->'talents') is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(row) k where k not in
        ('hero','account','build','common','mode','stage','ruleset','at','type','level','jobLevel','spec','secondarySpec',
        'skills','focus','deity','stats','talents','gear','pet','difficulty','teamConfig','team','baseline','confirmed'))
      then raise exception 'Invalid advice'; end if;
    if (row->>'at')::bigint<=0 or (row->>'at')::bigint > (extract(epoch from clock_timestamp())*1000+300000)::bigint
      or jsonb_array_length(row->'skills') not between 1 and 5
      or jsonb_array_length(row->'gear') not between 1 and 10 then raise exception 'Invalid advice'; end if;
    -- Match the portable client shape, including nested records. A single
    -- corrupt row previously passed the RPC but made every device reject the
    -- entire returned archive. Do not change or delete previously stored rows.
    if row->>'hero' in ('__proto__','constructor','prototype')
      or jsonb_typeof(row->'hero') is distinct from 'string'
      or jsonb_typeof(row->'account') is distinct from 'string'
      or jsonb_typeof(row->'build') is distinct from 'string'
      or jsonb_typeof(row->'common') is distinct from 'string'
      or jsonb_typeof(row->'mode') is distinct from 'string'
      or jsonb_typeof(row->'stage') is distinct from 'string'
      or jsonb_typeof(row->'ruleset') is distinct from 'string'
      or jsonb_typeof(row->'teamConfig') is distinct from 'string'
      or jsonb_typeof(row->'at') is distinct from 'number'
      or jsonb_typeof(row->'difficulty') is distinct from 'number'
      or jsonb_typeof(row->'focus') is distinct from 'string'
      or jsonb_typeof(row->'deity') is distinct from 'string'
      or not (row->'skills' @> jsonb_build_array(row->'focus'))
      or not (row->'skills' @> jsonb_build_array(row->'deity'))
      or exists(select 1 from jsonb_array_elements(row->'skills') s(value)
        where jsonb_typeof(value)<>'string' or (value#>>'{}') !~ '^[A-Za-z0-9_-]{1,80}$'
          or (value#>>'{}') in ('__proto__','constructor','prototype'))
      or jsonb_typeof(row->'team') is distinct from 'array'
      or jsonb_typeof(row->'baseline') is distinct from 'object'
      or jsonb_typeof(row->'confirmed') is distinct from 'object'
      or jsonb_typeof(row->'baseline'->'runs') is distinct from 'number'
      or jsonb_typeof(row->'confirmed'->'runs') is distinct from 'number'
      then raise exception 'Invalid advice'; end if;
    if jsonb_array_length(row->'team')>4
      or exists(select 1 from jsonb_each(row->'stats') e(k,v)
        where k not in ('str','agi','vit','int','dex','luk') or jsonb_typeof(v) not in ('number','string','null'))
      or exists(select 1 from jsonb_each(row->'talents') e(k,v)
        where k !~ '^[A-Za-z0-9_.-]{1,100}$' or jsonb_typeof(v)<>'number' or (v#>>'{}') !~ '^(0|[1-9][0-9]?|100)$')
      or exists(select 1 from jsonb_each(row->'baseline') e(k,v)
        where k not in ('runs','wins','deaths','down','shield','dps','time','source','focus','deity','module','npcExact','referenceId')
          or jsonb_typeof(v) not in ('number','string','null'))
      or exists(select 1 from jsonb_each(row->'confirmed') e(k,v)
        where k not in ('runs','wins','deaths','down','shield','dps','time','source') or jsonb_typeof(v) not in ('number','string','null'))
      then raise exception 'Invalid advice'; end if;
    foreach counter_name in array array['wins','deaths','down','shield'] loop
      if jsonb_typeof(row->'confirmed'->counter_name) is distinct from 'number'
        or coalesce(row->'confirmed'->>counter_name,'') !~ '^[0-9]{1,16}$' then raise exception 'Invalid advice'; end if;
      if (row->'confirmed'->>counter_name)::numeric>9007199254740991 then raise exception 'Invalid advice'; end if;
    end loop;
    if (row->'confirmed'->>'wins')::numeric>10 then raise exception 'Invalid advice'; end if;
    for gear_row in select value from jsonb_array_elements(row->'gear') loop
      if jsonb_typeof(gear_row)<>'object' then raise exception 'Invalid advice'; end if;
      if coalesce(gear_row->>'slot','') not in ('weapon','shield','head_top','head_mid','head_low','armor','garment','shoes','acc1','acc2')
        or jsonb_typeof(gear_row->'slot') is distinct from 'string'
        or jsonb_typeof(gear_row->'itemId') is distinct from 'number'
        or coalesce(gear_row->>'itemId','') !~ '^[0-9]{1,16}$'
        or jsonb_typeof(gear_row->'cards') is distinct from 'array'
        or jsonb_typeof(gear_row->'jewels') is distinct from 'array'
        or jsonb_typeof(gear_row->'affixes') is distinct from 'array'
        or exists(select 1 from jsonb_each(gear_row) e(k,v) where k not in
          ('slot','uid','itemId','tier','quality','refine','affixes','cards','jewels') or
          (k not in ('affixes','cards','jewels') and jsonb_typeof(v) not in ('number','string','null')))
        then raise exception 'Invalid advice'; end if;
      if (gear_row->>'itemId')::numeric>9007199254740991
        or exists(select 1 from jsonb_array_elements(gear_row->'cards') s(value) where jsonb_typeof(value)<>'null' and
          (jsonb_typeof(value)<>'number' or coalesce(value#>>'{}','') !~ '^[0-9]{1,16}$'
            or case when coalesce(value#>>'{}','') ~ '^[0-9]{1,16}$' then (value#>>'{}')::numeric>9007199254740991 else false end))
        or exists(select 1 from jsonb_array_elements(gear_row->'jewels') s(value) where jsonb_typeof(value) not in ('string','null'))
        then raise exception 'Invalid advice'; end if;
      for affix_row in select value from jsonb_array_elements(gear_row->'affixes') loop
        if jsonb_typeof(affix_row)<>'object' then raise exception 'Invalid advice'; end if;
        if exists(select 1 from jsonb_each(affix_row) e(k,v) where k not in ('stat','skill','value')
          or jsonb_typeof(v) not in ('number','string','null')) then raise exception 'Invalid advice'; end if;
      end loop;
    end loop;
    for team_row in select value from jsonb_array_elements(row->'team') loop
      if jsonb_typeof(team_row)<>'object' then raise exception 'Invalid advice'; end if;
      if exists(select 1 from jsonb_each(team_row) e(k,v) where k not in ('job','role','kit')
        or jsonb_typeof(v) not in ('number','string','null')) then raise exception 'Invalid advice'; end if;
    end loop;
  end loop;
  select revision,advice,sent_day,sent_bytes into head,previous,budget_day,sent from ro_private.npc_advice where player=who;
  if not found then head:=0;previous:='[]'::jsonb;sent:=0;budget_day:=today; end if;
  if budget_day is distinct from today then sent:=0;end if;
  if known>head then raise exception 'Unknown advice revision'; end if;
  if jsonb_array_length(upload)>0 then
    -- Merge independent devices by exact encounter identity, keeping newest
    -- confirmed result. Never accumulate battle logs or revision snapshots.
    for row in
      select data from (
        select distinct on (identity) data, identity from (
          select value data, jsonb_build_array(value->>'hero',value->>'mode',value->>'stage',value->>'difficulty',
            value->>'teamConfig',value->>'ruleset')::text identity
          from jsonb_array_elements(previous||upload)
        ) x order by identity,(data->>'at')::bigint desc,data->>'build' desc,data::text desc
      ) y order by (data->>'at')::bigint desc, identity
    loop
      if jsonb_array_length(merged)>=128 then exit; end if;
      candidate:=merged||jsonb_build_array(row);
      if octet_length(candidate::text)<=262144 then merged:=candidate; end if;
    end loop;
    if merged is distinct from previous then
      head:=head+1;
      insert into ro_private.npc_advice(player,revision,advice) values(who,head,merged)
      on conflict(player) do update set revision=excluded.revision,advice=excluded.advice,updated_at=clock_timestamp();
      previous:=merged;
    end if;
  end if;
  if known is distinct from head then
    response_bytes:=octet_length(previous::text)+512;
    -- Account-wide 8 MiB/day egress guard; all devices share this limit.
    -- Ordinary saves never consume this separate advice allowance.
    if sent+response_bytes>8388608 then
      return jsonb_build_object('revision',known,'rows',null,'paused',true);
    end if;
    update ro_private.npc_advice set sent_day=today,sent_bytes=sent+response_bytes where player=who;
  end if;
  return jsonb_build_object('revision',head,'rows',case when known is distinct from head then previous else null end);
end $$;
revoke all on function public.ro_npc_advice_sync(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.ro_npc_advice_sync(uuid,bigint,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
