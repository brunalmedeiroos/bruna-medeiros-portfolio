-- ---------------------------------------------------------------------
-- roteiro-gancho-extra.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Pedido de ganchos extras pela marca: quantos ela quer e um comentário
-- (ou um gancho que ela já tem em mente). O valor de cada gancho vem do
-- seu pacote do tipo "adicional" com "gancho" no nome (Precificação).
--
-- Só acrescenta duas colunas; nada que já existe é apagado ou alterado.

alter table public.ugc_roteiros
  add column if not exists gancho_extra_qtd integer,
  add column if not exists gancho_extra_obs text;
