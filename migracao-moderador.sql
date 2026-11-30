-- =====================================================================
--  Copa Madeiras — MIGRAÇÃO: papel de MODERADOR (Mesa de controle)
--  Rode uma vez no SQL Editor do Neon. Pode rodar de novo sem problema.
--
--  O moderador pode: pôr confronto ao vivo, mudar placar, fechar/desfazer
--  resultado, dar W.O., marcar check-in e trocar ausente por reserva.
--  Não pode: aprovar/recusar inscrições, apagar jogadores, editar nicks,
--  mexer nas configurações nem ver contatos.
--  Admins continuam podendo tudo (e também usam a Mesa de controle).
-- =====================================================================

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
