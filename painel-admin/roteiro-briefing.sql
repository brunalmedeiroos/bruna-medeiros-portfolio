-- ---------------------------------------------------------------------
-- roteiro-briefing.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Etapa B: cada roteiro pode ter o seu próprio briefing (observação
-- principal, pode falar, não pode falar e referências), no mesmo formato
-- do briefing da marca. Quando o roteiro não tem briefing, a página
-- continua mostrando o briefing geral da marca.
--
-- Só acrescenta uma coluna; nada que já existe é apagado ou alterado.
-- Faça um backup antes, como sempre.

alter table public.ugc_roteiros
  add column if not exists briefing text;
