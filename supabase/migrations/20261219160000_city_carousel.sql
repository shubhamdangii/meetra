begin;
alter table public.homepage_theme add column if not exists photo_order jsonb not null default '{}';

-- Return only photos from public, started events in the requested city.
create or replace function public.city_carousel_photos(p_city text,p_editor boolean default false)
returns table (key text,src text,caption text,day timestamptz)
language sql stable security invoker set search_path='' as $$
  select 'photo-'||p.id,p.url,d.title,d.starts_at
  from public.photo_diaries(p_city) d
  join public.event_photos p on p.plan_ref=d.plan_ref
  cross join public.homepage_theme h
  where d.city_slug=p_city and d.starts_at<=now() and p.url like 'https://%'
  order by array_position(array(select jsonb_array_elements_text(h.photo_order->p_city)), 'photo-'||p.id) nulls last,
           d.starts_at desc,p.taken_at desc,p.id desc
  limit case when p_editor then 1000 else 5 end
$$;
revoke all on function public.city_carousel_photos(text,boolean) from public;
grant execute on function public.city_carousel_photos(text,boolean) to anon,authenticated;

create or replace function public.admin_set_city_carousel(p_city text,p_keys text[],p_revision bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare updated public.homepage_theme;
begin
 if private.is_admin() is not true then raise exception 'Verified main admin required' using errcode='42501'; end if;
 if not exists(select from public.cities where slug=p_city) or p_keys is null or cardinality(p_keys)>5
    or cardinality(p_keys)<>(select count(distinct k) from unnest(p_keys) k)
    or exists(select from unnest(p_keys) k where not (
       (p_city='ahmedabad' and k ~ '^recap-[1-8]$') or
       (p_city in ('bhilwara','delhi') and k ~ '^recap-([1-9]|1[0-5])$') or
       exists (select from public.photo_diaries(p_city) d join public.event_photos p using(plan_ref)
               where d.city_slug=p_city and d.starts_at<=now() and 'photo-'||p.id=k)
    )) then raise exception 'Check photo selection and city'; end if;
 update public.homepage_theme set photo_order=case when cardinality(p_keys)=0 then photo_order-p_city
   else jsonb_set(photo_order,array[p_city],to_jsonb(p_keys)) end,revision=revision+1
 where singleton and revision=p_revision returning * into updated;
 if not found then raise exception 'Homepage changed. Refresh before saving.'; end if;
 return to_jsonb(updated);
end $$;
revoke all on function public.admin_set_city_carousel(text,text[],bigint) from public,anon;
grant execute on function public.admin_set_city_carousel(text,text[],bigint) to authenticated;
notify pgrst,'reload schema';
commit;
