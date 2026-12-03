-- =====================================================================
--  Copa Madeiras — cadastra os 15 jogadores do bracket antigo e monta
--  a 1ª rodada com os mesmos confrontos. Rode uma vez no SQL Editor.
--  (Pode rodar de novo: nick repetido é ignorado.)
-- =====================================================================

-- 1) Jogadores (confirmados, sem conta — depois é só mandar o convite)
with nomes(ord, nick) as (values
  (1,'ALEXANDRE PNEUS'), (2,'AUGFALL'),
  (3,'LUANA VITÓRIA'),   (4,'AIFFENER'),
  (5,'MANDARIM'),        (6,'DARLLYSON'),
  (7,'GOMES'),           (8,'FN.PEDRIN013'),
  (9,'JOTAZIN'),         (10,'NATHAN'),
  (11,'PACOTINHO'),      (12,'MATHEUS 1001'),
  (13,'BEEFITINGBEE3325'),(14,'FIRE MUSIC JR'),
  (15,'FERNANDO999')
)
insert into public.players (nick, status, created_at)
select nick, 'aprovado', now() + ord * interval '1 second' from nomes
on conflict do nothing;

-- 2) Oitavas na mesma ordem do bracket antigo (jogo 8 = FERNANDO999 x vaga aberta)
with nomes(ord, nick) as (values
  (1,'ALEXANDRE PNEUS'), (2,'AUGFALL'), (3,'LUANA VITÓRIA'), (4,'AIFFENER'),
  (5,'MANDARIM'), (6,'DARLLYSON'), (7,'GOMES'), (8,'FN.PEDRIN013'),
  (9,'JOTAZIN'), (10,'NATHAN'), (11,'PACOTINHO'), (12,'MATHEUS 1001'),
  (13,'BEEFITINGBEE3325'), (14,'FIRE MUSIC JR'), (15,'FERNANDO999')
), pl as (
  select n.ord, p.id from nomes n join public.players p on lower(p.nick) = lower(n.nick)
)
update public.matches m
   set p1 = (select id from pl where ord = m.slot * 2 - 1),
       p2 = (select id from pl where ord = m.slot * 2)
 where m.round = 1 and m.winner is null;

-- 3) Conferir (deve listar 8 jogos; o 8 com p2 vazio)
select m.slot as jogo, a.nick as jogador_1, b.nick as jogador_2
  from public.matches m
  left join public.players a on a.id = m.p1
  left join public.players b on b.id = m.p2
 where m.round = 1
 order by m.slot;
