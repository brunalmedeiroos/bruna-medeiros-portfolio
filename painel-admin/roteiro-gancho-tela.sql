-- ---------------------------------------------------------------------
-- roteiro-gancho-tela.sql — Rode UMA VEZ no SQL Editor do Supabase.
-- É seguro rodar de novo. Só acrescenta uma coluna.
-- ---------------------------------------------------------------------
-- "Tela" de cada gancho: o que aparece na imagem enquanto você fala o gancho.
alter table public.ugc_roteiros
  add column if not exists ganchos_tela jsonb;
