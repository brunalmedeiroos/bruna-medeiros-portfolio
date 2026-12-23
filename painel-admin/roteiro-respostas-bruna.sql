-- ---------------------------------------------------------------------
-- roteiro-respostas-bruna.sql — Rode UMA VEZ no SQL Editor do Supabase.
-- É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Deixa você responder a um comentário da marca: a resposta aparece
-- embaixo do comentário, na página que a marca abre.

alter table public.ugc_roteiro_respostas
  drop constraint if exists ugc_roteiro_respostas_tipo_check;
alter table public.ugc_roteiro_respostas
  add constraint ugc_roteiro_respostas_tipo_check
  check (tipo in ('comentario', 'sugestao', 'resposta'));

alter table public.ugc_roteiro_respostas
  add column if not exists resposta_a uuid references public.ugc_roteiro_respostas(id) on delete cascade;

drop policy if exists "Painel: criar resposta a comentário" on public.ugc_roteiro_respostas;
create policy "Painel: criar resposta a comentário"
  on public.ugc_roteiro_respostas for insert to authenticated
  with check (public.is_owner() and tipo = 'resposta');
