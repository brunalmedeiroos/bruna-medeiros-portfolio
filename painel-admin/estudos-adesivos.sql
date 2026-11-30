-- ---------------------------------------------------------------------
-- estudos-adesivos.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs), depois do estudos.sql.
-- ---------------------------------------------------------------------
--  1) cada tópico e cada caderno ganham um lugar (vazio) pra guardar os
--     adesivos colados e onde estão;
--  2) uma tabela nova com os adesivos que você trocou por pontos.
--
-- Nada que já existe é apagado ou alterado, e só a conta dona do painel
-- lê e escreve. É seguro rodar de novo.

alter table public.estudo_topicos
  add column if not exists adesivos jsonb not null default '[]'::jsonb;

alter table public.estudo_cadernos
  add column if not exists adesivos jsonb not null default '[]'::jsonb;

create table if not exists public.estudo_colecao (
  chave text primary key,
  custo integer not null check (custo >= 0),
  created_at timestamptz not null default now()
);

alter table public.estudo_colecao enable row level security;

drop policy if exists "Painel: coleção de adesivos" on public.estudo_colecao;
create policy "Painel: coleção de adesivos"
  on public.estudo_colecao for all to authenticated using (public.is_owner()) with check (public.is_owner());
