-- 附近步道：步道紀錄的資料庫。整份貼進 Supabase 的 SQL Editor 執行一次；重複執行也不會弄丟資料。
create table if not exists public.visits(
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  trail text not null check(char_length(trail) between 1 and 40),
  name text not null default '' check(char_length(name)<=120),
  day date not null,
  note text not null default '' check(char_length(note)<=2000),
  media jsonb not null default '[]' check(jsonb_typeof(media)='array' and jsonb_array_length(media)<=12 and pg_column_size(media)<8000),
  created_at timestamptz not null default now()
);
create index if not exists visits_user_day on public.visits(user_id,day desc);

-- 只有本人能看、寫自己的紀錄；沒登入的人什麼都不行
alter table public.visits enable row level security;
revoke all on public.visits from anon,authenticated;
grant select,insert,update,delete on public.visits to authenticated;
drop policy if exists "own visits" on public.visits;
create policy "own visits" on public.visits for all to authenticated
  using((select auth.uid())=user_id) with check((select auth.uid())=user_id);

-- 照片和影片：不公開，單檔 50 MB
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('trail-media','trail-media',false,52428800,array['image/jpeg','video/mp4','video/quicktime','video/webm'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

-- 每人總量上限 200 MB，避免免費的 1 GB 被一個人用光；要調整就改這個數字再執行一次
create schema if not exists trail_private;
create or replace function trail_private.has_room() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(sum((o.metadata->>'size')::bigint),0) < 200*1048576
  from storage.objects o
  where o.bucket_id='trail-media' and (string_to_array(o.name,'/'))[1]=(select auth.uid())::text
$$;
revoke all on function trail_private.has_room() from public;
grant usage on schema trail_private to authenticated;
grant execute on function trail_private.has_room() to authenticated;

drop policy if exists "own trail media read" on storage.objects;
create policy "own trail media read" on storage.objects for select to authenticated
  using(bucket_id='trail-media' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "own trail media add" on storage.objects;
create policy "own trail media add" on storage.objects for insert to authenticated
  with check(bucket_id='trail-media' and (storage.foldername(name))[1]=(select auth.uid())::text and (select trail_private.has_room()));
drop policy if exists "own trail media remove" on storage.objects;
create policy "own trail media remove" on storage.objects for delete to authenticated
  using(bucket_id='trail-media' and (storage.foldername(name))[1]=(select auth.uid())::text);

-- 使用者自己刪除帳號，紀錄會一起刪掉
create or replace function public.delete_my_account() returns void
language sql security definer set search_path='' as $$
  delete from auth.users where id=(select auth.uid())
$$;
revoke all on function public.delete_my_account() from public,anon;
grant execute on function public.delete_my_account() to authenticated;
