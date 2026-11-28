-- sport-track v4: measurement systems for exercises, exercises linked to several activities,
-- no rating for intimate sessions.
--  * exercise types: sets (séries × kg × reps), reps (séries × reps, body weight), hold (durée,
--    seconds in value). st_session_values must match the type of its metric (trigger).
--  * st_save_exercise(): creates or updates an exercise (name, type, icon, linked activities)
--    in one transaction. Changing the type of an exercise that has values: sets -> reps keeps
--    séries and reps (kg cleared); any other change deletes its values. A direct type change
--    with values is refused (trigger), so the RPC is the only way.
--  * st_exercise_activities: many-to-many link exercise <-> activity (same owner; plain
--    activities only: not intimate, no profile icon). Filled from st_metrics.activity_id, which
--    is kept for now (read by app.js v3 still cached on a phone) but no longer written by the app.
--  * st_metrics.icon: exercise icons now use their own set (keys ex_*), null = chosen by the app
--    from the exercise name.
--  * st_save_session: an intimate session is saved with rating 0.
-- Applied once in a transaction.

begin;

-- exercise types ------------------------------------------------------------------

alter table public.st_metrics
  drop constraint st_metrics_type_check,
  add constraint st_metrics_type_check
    check (type in ('distance', 'duration', 'pace', 'speed', 'number', 'sets', 'reps', 'hold')),
  drop constraint st_metrics_exercise_is_sets,
  add constraint st_metrics_exercise_types
    check (profile is not null or type in ('sets', 'reps', 'hold')),
  add constraint st_metrics_id_user_id_key unique (id, user_id);

drop policy "st_metrics_update_own" on public.st_metrics;
create policy "st_metrics_update_own" on public.st_metrics
  for update to authenticated
  using (auth.uid() = user_id and profile is null)
  with check (auth.uid() = user_id and profile is null and type in ('sets', 'reps', 'hold'));

-- value shape: one number (value) or séries/reps (+ kg for the sets type)
alter table public.st_session_values
  drop constraint st_session_values_not_empty,
  add constraint st_session_values_shape check (
    (value is not null and sets is null and kg is null and reps is null)
    or (value is null and sets is not null and reps is not null)
  );

create or replace function public.st_session_values_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_type text;
begin
  select type into v_type from public.st_metrics where id = new.metric_id;
  if (v_type = 'sets' and (new.value is not null or new.sets is null or new.kg is null or new.reps is null))
     or (v_type = 'reps' and (new.value is not null or new.sets is null or new.kg is not null or new.reps is null))
     or (v_type not in ('sets', 'reps') and (new.value is null or new.sets is not null or new.kg is not null or new.reps is not null))
  then
    raise exception 'Value does not match the measurement system (value_shape)' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger st_session_values_guard
  before insert or update on public.st_session_values
  for each row execute function public.st_session_values_guard();

-- the type of an exercise with values only changes through st_save_exercise
create or replace function public.st_metrics_type_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.type is distinct from old.type
     and coalesce(current_setting('st.type_change', true), '') <> 'on'
     and exists (select 1 from public.st_session_values where metric_id = new.id) then
    raise exception 'Use st_save_exercise to change the type of an exercise with values' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger st_metrics_type_guard
  before update of type on public.st_metrics
  for each row execute function public.st_metrics_type_guard();

-- exercise <-> activities -------------------------------------------------------------

create table public.st_exercise_activities (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  metric_id uuid not null,
  activity_id uuid not null,
  primary key (metric_id, activity_id),
  constraint st_exercise_activities_metric_fkey
    foreign key (metric_id, user_id) references public.st_metrics (id, user_id) on delete cascade,
  constraint st_exercise_activities_activity_fkey
    foreign key (activity_id, user_id) references public.st_activities (id, user_id) on delete cascade
);

create index st_exercise_activities_activity_idx on public.st_exercise_activities (activity_id, user_id);
create index st_exercise_activities_metric_user_idx on public.st_exercise_activities (metric_id, user_id);

alter table public.st_exercise_activities enable row level security;

create policy "st_exercise_activities_select_own" on public.st_exercise_activities
  for select to authenticated using (auth.uid() = user_id);
create policy "st_exercise_activities_insert_own" on public.st_exercise_activities
  for insert to authenticated with check (auth.uid() = user_id);
create policy "st_exercise_activities_delete_own" on public.st_exercise_activities
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.st_exercise_activities from anon, public;
grant select, insert, delete on public.st_exercise_activities to authenticated;
grant all on public.st_exercise_activities to service_role;

-- only an exercise, only a plain activity
create or replace function public.st_exercise_activities_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.st_metrics m where m.id = new.metric_id and m.profile is not null) then
    raise exception 'Only an exercise can be linked to an activity' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.st_activities a
    where a.id = new.activity_id
      and (a.intimate or a.icon in ('directions_run', 'sprint', 'directions_bike', 'pool', 'hiking'))
  ) then
    raise exception 'An exercise can only be linked to a plain activity' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger st_exercise_activities_guard
  before insert or update on public.st_exercise_activities
  for each row execute function public.st_exercise_activities_guard();

-- an activity that becomes intimate or gets a profile icon loses its exercise links
create or replace function public.st_activities_unlink()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.intimate or new.icon in ('directions_run', 'sprint', 'directions_bike', 'pool', 'hiking') then
    update public.st_metrics set activity_id = null where activity_id = new.id;
    delete from public.st_exercise_activities where activity_id = new.id;
  end if;
  return new;
end;
$$;

insert into public.st_exercise_activities (user_id, metric_id, activity_id)
select m.user_id, m.id, m.activity_id
from public.st_metrics m
where m.profile is null and m.activity_id is not null
on conflict do nothing;

comment on column public.st_metrics.activity_id is
  'Deprecated since v4 (read by app.js v3 only): links live in st_exercise_activities.';

-- st_save_exercise ------------------------------------------------------------------------

create or replace function public.st_save_exercise(
  p_id uuid,
  p_name text,
  p_type text,
  p_icon text,
  p_activity_ids uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_old text;
begin
  if p_type not in ('sets', 'reps', 'hold') then
    raise exception 'Unknown measurement system' using errcode = 'check_violation';
  end if;

  if p_id is null then
    insert into public.st_metrics (name, type, icon, position)
    values (
      btrim(p_name), p_type, p_icon,
      coalesce((select max(position) + 1 from public.st_metrics where user_id = auth.uid()), 0)
    )
    returning id into v_id;
  else
    select type into v_old from public.st_metrics
    where id = p_id and user_id = auth.uid() and profile is null
    for update;
    if v_old is null then
      raise exception 'Exercise not found' using errcode = 'no_data_found';
    end if;
    v_id := p_id;

    if v_old <> p_type then
      perform set_config('st.type_change', 'on', true);
      if v_old = 'sets' and p_type = 'reps' then
        -- séries × kg × reps -> séries × reps: kg cleared once the type has changed
        update public.st_metrics set type = p_type where id = v_id;
        update public.st_session_values set kg = null where metric_id = v_id;
      else
        delete from public.st_session_values where metric_id = v_id;
        update public.st_metrics set type = p_type where id = v_id;
      end if;
      perform set_config('st.type_change', '', true);
    end if;

    update public.st_metrics set name = btrim(p_name), icon = p_icon, activity_id = null where id = v_id;
  end if;

  delete from public.st_exercise_activities where metric_id = v_id;
  insert into public.st_exercise_activities (metric_id, activity_id)
  select v_id, a from unnest(coalesce(p_activity_ids, '{}'::uuid[])) as a
  on conflict do nothing;

  return v_id;
end;
$$;

-- st_save_session: intimate = rating 0 and no values ---------------------------------------

create or replace function public.st_save_session(
  p_id uuid,
  p_activity_id uuid,
  p_date date,
  p_description text,
  p_rating smallint,
  p_values jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_intimate boolean;
  v_rating smallint;
begin
  select intimate into v_intimate from public.st_activities where id = p_activity_id;
  v_rating := case when coalesce(v_intimate, false) then 0 else coalesce(p_rating, 0) end;

  if p_id is null then
    insert into public.st_sessions (activity_id, date, description, rating)
    values (p_activity_id, p_date, coalesce(p_description, ''), v_rating)
    returning id into v_id;
  else
    update public.st_sessions
    set activity_id = p_activity_id,
        date = p_date,
        description = coalesce(p_description, ''),
        rating = v_rating
    where id = p_id and user_id = auth.uid()
    returning id into v_id;
    if v_id is null then
      raise exception 'Session not found' using errcode = 'no_data_found';
    end if;
    delete from public.st_session_values where session_id = v_id;
  end if;

  if coalesce(v_intimate, false) then
    return v_id;
  end if;

  insert into public.st_session_values (session_id, metric_id, value, sets, kg, reps)
  select v_id,
         (x ->> 'metric_id')::uuid,
         (x ->> 'value')::numeric,
         (x ->> 'sets')::integer,
         (x ->> 'kg')::numeric,
         (x ->> 'reps')::integer
  from jsonb_array_elements(coalesce(p_values, '[]'::jsonb)) as x;

  return v_id;
end;
$$;

-- st_ensure_defaults: the starting exercise is linked through st_exercise_activities -------

create or replace function public.st_ensure_defaults()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_metric uuid;
begin
  if auth.uid() is null then
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('st_defaults:' || auth.uid()::text, 0));

  insert into public.st_settings (user_id) values (auth.uid())
  on conflict (user_id) do nothing;

  insert into public.st_metrics (user_id, profile, name, type, unit, position)
  select auth.uid(), b.profile, b.name, b.type, b.unit, b.position
  from (values
    ('run',  'Distance',         'distance', null,        0),
    ('run',  'Durée',            'duration', null,        1),
    ('run',  'Allure',           'pace',     null,        2),
    ('run',  'Vitesse moyenne',  'speed',    null,        3),
    ('bike', 'Durée',            'duration', null,        4),
    ('bike', 'Distance',         'distance', null,        5),
    ('bike', 'Vitesse moyenne',  'speed',    null,        6),
    ('swim', 'Durée',            'duration', null,        7),
    ('swim', 'Longueurs',        'number',   'longueurs', 8),
    ('hike', 'Durée',            'duration', null,        9),
    ('hike', 'Distance',         'distance', null,        10),
    ('hike', 'Dénivelé positif', 'number',   'm D+',      11)
  ) as b (profile, name, type, unit, position)
  on conflict (user_id, profile, type) where profile is not null do nothing;

  if exists (select 1 from public.st_activities where user_id = auth.uid()) then
    return;
  end if;

  insert into public.st_activities (user_id, name, subtitle, icon, color, position) values
    (auth.uid(), 'Musculation', 'Bras / pecs', 'fitness_center', 'c7', 0),
    (auth.uid(), 'Musculation', 'Dos / legs', 'exercise', 'c8', 1),
    (auth.uid(), 'Sport collectif', 'Volley', 'sports_volleyball', 'c6', 2),
    (auth.uid(), 'Tennis', null, 'sports_tennis', 'c4', 3),
    (auth.uid(), 'Cardio', 'Running', 'directions_run', 'c1', 4),
    (auth.uid(), 'Yoga', null, 'self_improvement', 'c11', 5);

  if not exists (select 1 from public.st_metrics where user_id = auth.uid() and profile is null) then
    insert into public.st_metrics (user_id, name, type, position)
    values (auth.uid(), 'Exercice biceps', 'sets', 100)
    returning id into v_metric;
    insert into public.st_exercise_activities (metric_id, activity_id)
    select v_metric, a.id from public.st_activities a
    where a.user_id = auth.uid() and a.position = 0
    limit 1;
  end if;
end;
$$;

-- grants ---------------------------------------------------------------------------------

revoke execute on function
  public.st_session_values_guard(),
  public.st_metrics_type_guard(),
  public.st_exercise_activities_guard(),
  public.st_activities_unlink()
from public, anon, authenticated;

revoke execute on function public.st_save_exercise(uuid, text, text, text, uuid[]) from public, anon;
grant execute on function public.st_save_exercise(uuid, text, text, text, uuid[]) to authenticated;

commit;
