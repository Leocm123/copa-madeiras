-- =====================================================================
--  Copa Madeiras — MIGRAÇÃO: links de convite para jogadores cadastrados
--  pelo admin. Rode uma vez no SQL Editor do Neon (pode rodar de novo).
--
--  Fluxo: Painel → "Convite" no jogador → manda o link no privado →
--  a pessoa entra com o Google → a conta dela fica ligada àquele jogador.
--  Cada link funciona uma vez; gerar de novo invalida o anterior.
-- =====================================================================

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
