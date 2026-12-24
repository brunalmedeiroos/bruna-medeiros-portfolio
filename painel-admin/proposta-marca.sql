-- Propostas e moodboard para marcas: uma página com link próprio.
-- Rode UMA VEZ no SQL Editor do Supabase. Pode rodar de novo sem problema.
-- Só acrescenta uma tabela nova; nada do que já existe é alterado.
-- A marca nunca lê a tabela direto: ela abre o link, que passa por uma função
-- (proposta-publica) que confere o código secreto e devolve só a proposta.

create table if not exists public.ugc_propostas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  marca_chave text not null,
  marca text,
  titulo text,
  tipo text not null default 'marca' check (tipo in ('marca', 'plataforma')),
  token uuid not null default gen_random_uuid(),
  dados jsonb not null default '{}'::jsonb,
  aberturas integer not null default 0,
  ultima_abertura timestamptz
);

create unique index if not exists ugc_propostas_token_idx on public.ugc_propostas (token);
create index if not exists ugc_propostas_marca_idx on public.ugc_propostas (marca_chave);

alter table public.ugc_propostas enable row level security;

drop policy if exists "Painel: leitura das propostas" on public.ugc_propostas;
drop policy if exists "Painel: criação das propostas" on public.ugc_propostas;
drop policy if exists "Painel: atualização das propostas" on public.ugc_propostas;
drop policy if exists "Painel: exclusão das propostas" on public.ugc_propostas;

create policy "Painel: leitura das propostas" on public.ugc_propostas for select to authenticated using (public.is_owner());
create policy "Painel: criação das propostas" on public.ugc_propostas for insert to authenticated with check (public.is_owner());
create policy "Painel: atualização das propostas" on public.ugc_propostas for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "Painel: exclusão das propostas" on public.ugc_propostas for delete to authenticated using (public.is_owner());
