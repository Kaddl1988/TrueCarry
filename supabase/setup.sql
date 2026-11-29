-- TrueCarry – Datenbank für Konten & Cloud-Sync (Supabase)
-- Einmal im Supabase-Dashboard unter „SQL Editor“ → „New query“ einfügen und „Run“ klicken.
-- Mehrfaches Ausführen ist unschädlich.

-- 1) Eine Zeile pro Nutzer mit allen App-Daten (Bag, Training, Caddie, Platz) als JSON.
--    Vorname/Nachname/E-Mail liegen im Supabase-Auth-Nutzer selbst (user_metadata).
create table if not exists public.user_data (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- Schutz gegen versehentlich riesige Datensätze (Platzdaten sind ~150 KB, Limit großzügig).
alter table public.user_data drop constraint if exists user_data_size;
alter table public.user_data add constraint user_data_size check (pg_column_size(data) < 5000000);

-- 2) Row Level Security: Jeder sieht und ändert ausschließlich seine eigene Zeile.
--    Ohne diese Regeln wären die Daten mit dem öffentlichen „anon“-Schlüssel lesbar!
alter table public.user_data enable row level security;

drop policy if exists "Eigene Daten lesen"   on public.user_data;
drop policy if exists "Eigene Daten anlegen" on public.user_data;
drop policy if exists "Eigene Daten ändern"  on public.user_data;
drop policy if exists "Eigene Daten löschen" on public.user_data;

create policy "Eigene Daten lesen"   on public.user_data for select to authenticated using ((select auth.uid()) = user_id);
create policy "Eigene Daten anlegen" on public.user_data for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Eigene Daten ändern"  on public.user_data for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Eigene Daten löschen" on public.user_data for delete to authenticated using ((select auth.uid()) = user_id);

-- 3) Konto selbst löschen (DSGVO, Art. 17). Läuft mit erhöhten Rechten, löscht aber nur den
--    gerade angemeldeten Nutzer. Die Cloud-Daten verschwinden automatisch mit (on delete cascade).
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
