-- sport-track v4.2: order of the exercises linked to an activity.
--  * st_exercise_activities.position: order of the exercise cards of an activity (set in the activity
--    sheet, reused for every new session of that activity). Existing links: by exercise position, then name.
--  * st_set_activity_exercises(): replaces the linked exercises of one activity, in the given order.
--  * st_save_exercise: keeps the positions of the links it keeps; a new link goes last.
-- Applied once in a transaction.

begin;

alter table public.st_exercise_activities
  add column position integer not null default 0;

update public.st_exercise_activities l
set position = o.rn
from (
  select l2.metric_id, l2.activity_id,
         row_number() over (partition by l2.activity_id order by m.position, m.name) - 1 as rn
  from public.st_exercise_activities l2
  join public.st_metrics m on m.id = l2.metric_id
) o
where o.metric_id = l.metric_id and o.activity_id = l.activity_id;

create policy "st_exercise_activities_update_own" on public.st_exercise_activities
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant update on public.st_exercise_activities to authenticated;

create or replace function public.st_set_activity_exercises(p_activity_id uuid, p_metric_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.st_activities where id = p_activity_id and user_id = auth.uid()) then
    raise exception 'Activity not found' using errcode = 'no_data_found';
  end if;

  delete from public.st_exercise_activities
  where activity_id = p_activity_id
    and not (metric_id = any (coalesce(p_metric_ids, '{}'::uuid[])));

  insert into public.st_exercise_activities (metric_id, activity_id, position)
  select x.metric_id, p_activity_id, (x.ord - 1)::integer
  from unnest(coalesce(p_metric_ids, '{}'::uuid[])) with ordinality as x (metric_id, ord)
  on conflict (metric_id, activity_id) do update set position = excluded.position;
end;
$$;

revoke execute on function public.st_set_activity_exercises(uuid, uuid[]) from public, anon;
grant execute on function public.st_set_activity_exercises(uuid, uuid[]) to authenticated;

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

  -- links kept keep their position; a new link goes last in its activity
  delete from public.st_exercise_activities
  where metric_id = v_id
    and not (activity_id = any (coalesce(p_activity_ids, '{}'::uuid[])));

  insert into public.st_exercise_activities (metric_id, activity_id, position)
  select v_id, a,
         coalesce((select max(l.position) + 1 from public.st_exercise_activities l where l.activity_id = a), 0)
  from unnest(coalesce(p_activity_ids, '{}'::uuid[])) as a
  on conflict (metric_id, activity_id) do nothing;

  return v_id;
end;
$$;

commit;
