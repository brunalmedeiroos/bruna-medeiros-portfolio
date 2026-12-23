-- ---------------------------------------------------------------------
-- roteiro-pontos-alinhar.sql — Rode UMA VEZ no SQL Editor do Supabase.
-- É seguro rodar de novo. Só acrescenta uma coluna.
-- ---------------------------------------------------------------------
-- Pontos a alinhar com a marca: decisões que você tomou sem a marca ter dito
-- e dúvidas. Aparece para a marca no fim do roteiro.
alter table public.ugc_roteiros
  add column if not exists pontos_alinhar text;
