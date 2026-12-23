-- Biblioteca de exemplos aprovados: guarda quais roteiros viram exemplo para a skill /roteiro-ugc.
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem problema.
alter table public.ugc_roteiros add column if not exists exemplo_guardado_em timestamptz;
alter table public.ugc_roteiros add column if not exists exemplo_nota text;
