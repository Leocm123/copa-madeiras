-- =====================================================================
--  Copa Madeiras 1v1 — schema para o NEON (Data API + Managed Better Auth)
--
--  ANTES de rodar: no Console do Neon, ative "Auth" (Managed Better Auth)
--  e o "Data API" (escolhendo Neon Auth como provedor). Isso cria os papéis
--  `authenticated` e `anonymous` e as funções auth.user_id() usadas abaixo.
--
--  Depois: SQL Editor → cole tudo → Run.
--  Por último, rode o bloco "TORNAR ADMIN" do final (depois do 1º login).
-- =====================================================================

-- ---------- Configurações do campeonato (uma linha só) ----------
create table if not exists public.settings (
  id         int primary key default 1 check (id = 1),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- Admins (id do usuário do Neon Auth, em texto) ----------
create table if not exists public.admins (
  user_id text primary key
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.user_id());
$$;

create or replace function public.registrations_open()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (data->>'registrationsOpen')::boolean from public.settings where id = 1), true);
$$;

-- ---------- Jogadores / inscrições ----------
create table if not exists public.players (
  id          uuid primary key default gen_random_uuid(),
  user_id     text unique,                                   -- UMA inscrição por conta
  nick        text not null check (char_length(nick) between 2 and 32),
  tiktok      text check (tiktok is null or char_length(tiktok) <= 40),
  status      text not null default 'pendente'
              check (status in ('pendente','aprovado','reserva','recusado','ausente')),
  checked_in  boolean not null default false,
  queue_pos   int,
  created_at  timestamptz not null default now()
);
create unique index if not exists players_nick_unique on public.players (lower(nick));

-- Contato (Discord): só o próprio jogador e o admin enxergam
create table if not exists public.player_contacts (
  player_id uuid primary key references public.players(id) on delete cascade,
  user_id   text,
  discord   text check (discord is null or char_length(discord) <= 40)
);

-- ---------- Partidas (15 = oitavas, quartas, semi e final) ----------
create table if not exists public.matches (
  id      text primary key,
  round   int  not null check (round between 1 and 4),
  slot    int  not null,
  p1      uuid references public.players(id) on delete set null,
  p2      uuid references public.players(id) on delete set null,
  s1      int check (s1 is null or s1 between 0 and 99),
  s2      int check (s2 is null or s2 between 0 and 99),
  winner  uuid references public.players(id) on delete set null,
  wo      boolean not null default false,
  status  text not null default 'aguardando' check (status in ('aguardando','ao_vivo','finalizada')),
  unique (round, slot)
);

insert into public.settings (id, data) values (1, '{}'::jsonb) on conflict (id) do nothing;

insert into public.matches (id, round, slot)
select 'r' || r || 'm' || s, r, s
from (values (1,8),(2,4),(3,2),(4,1)) as t(r, n), generate_series(1, n) as s
on conflict (id) do nothing;

-- ---------- Check-in pelo próprio jogador (só na janela, horário de Brasília) ----------
create or replace function public.self_checkin()
returns void language plpgsql security definer set search_path = public as $$
declare
  s  jsonb;
  t0 timestamptz;
  t1 timestamptz;
begin
  select data into s from public.settings where id = 1;
  if coalesce(s->>'date', '') = '' then raise exception 'A data do campeonato ainda não foi definida.'; end if;
  t0 := ((s->>'date') || ' ' || coalesce(nullif(s->>'checkin', ''), '19:00'))::timestamp at time zone 'America/Sao_Paulo';
  t1 := ((s->>'date') || ' ' || coalesce(nullif(s->>'checkinEnd', ''), '19:45'))::timestamp at time zone 'America/Sao_Paulo';
  if now() < t0 or now() > t1 then raise exception 'O check-in está fechado agora.'; end if;
  update public.players set checked_in = true
   where user_id = auth.user_id() and status in ('aprovado', 'reserva');
  if not found then raise exception 'Só jogadores confirmados ou reservas fazem check-in.'; end if;
end $$;

-- ---------- Permissões dos papéis do Data API ----------
grant usage on schema public to authenticated, anonymous;
grant select on public.settings, public.players, public.matches to anonymous;
grant select, insert, update, delete on public.settings, public.players, public.matches, public.player_contacts, public.admins to authenticated;
revoke all on function public.self_checkin() from public;
grant execute on function public.is_admin(), public.registrations_open() to authenticated, anonymous;
grant execute on function public.self_checkin() to authenticated;

-- ---------- Segurança por linha (RLS) ----------
alter table public.settings        enable row level security;
alter table public.admins          enable row level security;
alter table public.players         enable row level security;
alter table public.player_contacts enable row level security;
alter table public.matches         enable row level security;

-- Todo mundo (até sem login) vê configurações e partidas; só admin altera
drop policy if exists settings_read  on public.settings;
drop policy if exists settings_admin on public.settings;
create policy settings_read  on public.settings for select to anonymous, authenticated using (true);
create policy settings_admin on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists matches_read  on public.matches;
drop policy if exists matches_admin on public.matches;
create policy matches_read  on public.matches for select to anonymous, authenticated using (true);
create policy matches_admin on public.matches for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists admins_self on public.admins;
create policy admins_self on public.admins for select to authenticated using (user_id = auth.user_id());

-- Jogadores: público vê confirmados / reservas / ausentes; pendentes e recusados só o dono e o admin
drop policy if exists players_read_public on public.players;
drop policy if exists players_read_auth   on public.players;
drop policy if exists players_insert_self on public.players;
drop policy if exists players_delete_self on public.players;
drop policy if exists players_admin       on public.players;
create policy players_read_public on public.players for select to anonymous
  using (status in ('aprovado','reserva','ausente'));
create policy players_read_auth on public.players for select to authenticated
  using (status in ('aprovado','reserva','ausente') or user_id = auth.user_id() or public.is_admin());
create policy players_insert_self on public.players for insert to authenticated
  with check (
    user_id = auth.user_id()
    and status = 'pendente' and checked_in = false and queue_pos is null
    and public.registrations_open()
  );
create policy players_delete_self on public.players for delete to authenticated
  using (user_id = auth.user_id() and status = 'pendente');
create policy players_admin on public.players for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Contatos
drop policy if exists contacts_read        on public.player_contacts;
drop policy if exists contacts_insert_self on public.player_contacts;
drop policy if exists contacts_admin       on public.player_contacts;
create policy contacts_read on public.player_contacts for select to authenticated
  using (user_id = auth.user_id() or public.is_admin());
create policy contacts_insert_self on public.player_contacts for insert to authenticated
  with check (user_id = auth.user_id()
    and exists (select 1 from public.players p where p.id = player_id and p.user_id = auth.user_id()));
create policy contacts_admin on public.player_contacts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Moderador (Mesa de controle) — mesmo conteúdo de migracao-moderador.sql ----------

create table if not exists public.moderators (
  user_id text primary key
);
alter table public.moderators enable row level security;   -- sem políticas: só as funções abaixo mexem nela

create or replace function public.is_moderator()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.moderators where user_id = auth.user_id());
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.is_moderator();
$$;

-- Admin adiciona/remove/lista moderador pelo e-mail (a pessoa precisa ter entrado no site uma vez)
create or replace function public.add_moderator(p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare uid text;
begin
  if not public.is_admin() then raise exception 'Só admin pode adicionar moderador.'; end if;
  select id::text into uid from neon_auth."user" where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'Ninguém entrou no site com esse e-mail ainda. Peça para a pessoa entrar uma vez com o Google e tente de novo.'; end if;
  insert into public.moderators (user_id) values (uid) on conflict do nothing;
  return uid;
end $$;

create or replace function public.remove_moderator(p_user_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Só admin pode remover moderador.'; end if;
  delete from public.moderators where user_id = p_user_id;
end $$;

create or replace function public.list_moderators()
returns table (user_id text, email text) language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Só admin pode ver os moderadores.'; end if;
  return query select m.user_id, u.email::text from public.moderators m left join neon_auth."user" u on u.id::text = m.user_id;
end $$;

revoke all on function public.add_moderator(text), public.remove_moderator(text), public.list_moderators() from public;
grant execute on function public.is_moderator(), public.is_staff() to authenticated, anonymous;
grant execute on function public.add_moderator(text), public.remove_moderator(text), public.list_moderators() to authenticated;

-- Moderador atualiza partidas (só UPDATE: não cria nem apaga)
drop policy if exists matches_staff_update on public.matches;
create policy matches_staff_update on public.matches for update to authenticated
  using (public.is_moderator()) with check (public.is_moderator());

-- Moderador atualiza jogadores (limitado pelo gatilho abaixo)
drop policy if exists players_staff_update on public.players;
create policy players_staff_update on public.players for update to authenticated
  using (public.is_moderator()) with check (public.is_moderator());

-- Gatilho: o que um não-admin pode mudar numa linha de jogador
create or replace function public.players_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if (new.nick, new.tiktok, new.user_id, new.created_at) is distinct from (old.nick, old.tiktok, old.user_id, old.created_at) then
    raise exception 'Só admin altera nick e dados do jogador.';
  end if;
  -- check-in do próprio jogador (função self_checkin): só muda checked_in
  if old.user_id is not null and old.user_id = auth.user_id()
     and (new.status, new.queue_pos) is not distinct from (old.status, old.queue_pos) then
    return new;
  end if;
  if public.is_moderator() then
    if new.status is distinct from old.status and not (
         (old.status = 'reserva'  and new.status = 'aprovado')   -- reserva entra na chave
      or (old.status = 'aprovado' and new.status = 'ausente')    -- faltou
      or (old.status = 'ausente'  and new.status = 'aprovado')   -- desfazer
      or (old.status = 'aprovado' and new.status = 'reserva')    -- desfazer troca
    ) then
      raise exception 'Moderador não pode mudar esse status (de % para %).', old.status, new.status;
    end if;
    return new;
  end if;
  raise exception 'Sem permissão para alterar jogadores.';
end $$;

drop trigger if exists players_guard on public.players;
create trigger players_guard before update on public.players
  for each row execute function public.players_guard();

-- Conferir:
-- select proname from pg_proc where proname in ('is_moderator','add_moderator','list_moderators','players_guard');

-- ---------- Convites (mesmo conteúdo de migracao-convites.sql) ----------

create table if not exists public.player_invites (
  player_id  uuid primary key references public.players(id) on delete cascade,
  code       text not null unique,
  created_at timestamptz not null default now()
);
alter table public.player_invites enable row level security;   -- sem políticas: só as funções abaixo

-- Admin gera (ou regera) o convite de um jogador ainda sem conta
create or replace function public.create_invite(p_player_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_admin() then raise exception 'Só admin gera convites.'; end if;
  if not exists (select 1 from public.players where id = p_player_id) then raise exception 'Jogador não encontrado.'; end if;
  if exists (select 1 from public.players where id = p_player_id and user_id is not null) then
    raise exception 'Esse jogador já tem uma conta ligada.';
  end if;
  c := replace(gen_random_uuid()::text, '-', '');            -- 32 caracteres aleatórios
  insert into public.player_invites (player_id, code) values (p_player_id, c)
    on conflict (player_id) do update set code = excluded.code, created_at = now();
  return c;
end $$;

-- Qualquer um com o link vê só o nick do convite (para a tela "Convite para FULANO")
create or replace function public.invite_info(p_code text)
returns table (nick text) language sql stable security definer set search_path = public as $$
  select p.nick from public.player_invites i join public.players p on p.id = i.player_id
   where i.code = p_code and p.user_id is null;
$$;

-- A pessoa logada aceita o convite: liga a conta dela ao jogador
create or replace function public.claim_invite(p_code text)
returns text language plpgsql security definer set search_path = public as $$
declare pid uuid; n text;
begin
  if auth.user_id() is null then raise exception 'Entre com sua conta para aceitar o convite.'; end if;
  select i.player_id, p.nick into pid, n from public.player_invites i join public.players p on p.id = i.player_id
   where i.code = p_code and p.user_id is null;
  if pid is null then raise exception 'Convite inválido ou já usado. Peça um novo para a organização.'; end if;
  if exists (select 1 from public.players where user_id = auth.user_id()) then
    raise exception 'Sua conta já está ligada a outro jogador.';
  end if;
  perform set_config('copa.bypass_guard', 'on', true);       -- libera o gatilho só nesta transação
  update public.players set user_id = auth.user_id() where id = pid;
  delete from public.player_invites where player_id = pid;
  return n;
end $$;

revoke all on function public.create_invite(uuid), public.invite_info(text), public.claim_invite(text) from public;
grant execute on function public.create_invite(uuid), public.claim_invite(text) to authenticated;
grant execute on function public.invite_info(text) to authenticated, anonymous;

-- Gatilho de jogadores: deixa passar a ligação feita pelo claim_invite
create or replace function public.players_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if current_setting('copa.bypass_guard', true) = 'on' then return new; end if;
  if (new.nick, new.tiktok, new.user_id, new.created_at) is distinct from (old.nick, old.tiktok, old.user_id, old.created_at) then
    raise exception 'Só admin altera nick e dados do jogador.';
  end if;
  if old.user_id is not null and old.user_id = auth.user_id()
     and (new.status, new.queue_pos) is not distinct from (old.status, old.queue_pos) then
    return new;
  end if;
  if public.is_moderator() then
    if new.status is distinct from old.status and not (
         (old.status = 'reserva'  and new.status = 'aprovado')
      or (old.status = 'aprovado' and new.status = 'ausente')
      or (old.status = 'ausente'  and new.status = 'aprovado')
      or (old.status = 'aprovado' and new.status = 'reserva')
    ) then
      raise exception 'Moderador não pode mudar esse status (de % para %).', old.status, new.status;
    end if;
    return new;
  end if;
  raise exception 'Sem permissão para alterar jogadores.';
end $$;

-- =====================================================================
--  TORNAR ADMIN — o Rapha (madcatlink@gmail.com) e o Moreno
--  (leonardocamilottimoreno@gmail.com) entram UMA vez no site com
--  "Entrar com Google". Depois rode só este bloco:
-- =====================================================================
-- insert into public.admins (user_id)
-- select id::text from neon_auth."user"
--  where lower(email) in ('madcatlink@gmail.com', 'leonardocamilottimoreno@gmail.com')
-- on conflict do nothing;
--
-- Conferir:  select * from public.admins;
