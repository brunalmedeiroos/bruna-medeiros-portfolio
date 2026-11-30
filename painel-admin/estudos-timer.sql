-- ---------------------------------------------------------------------
-- estudos-timer.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs), depois do estudos.sql.
-- ---------------------------------------------------------------------
-- Guarda cada sessão de estudo (quando foi, quantos minutos e o que
-- você aprendeu). Só cria uma tabela nova: nada que já existe é
-- apagado ou alterado, e só a conta dona do painel lê e escreve.
-- É seguro rodar de novo.

create table if not exists public.estudo_sessoes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  inicio timestamptz not null,
  minutos integer not null check (minutos between 1 and 1440),
  modo text not null default 'livre' check (modo in ('livre', 'pomodoro', 'manual')),
  caderno_id uuid references public.estudo_cadernos(id) on delete set null,
  aprendi text,
  virou_ideia boolean not null default false
);

create index if not exists estudo_sessoes_inicio_idx on public.estudo_sessoes (inicio desc);

alter table public.estudo_sessoes enable row level security;

drop policy if exists "Painel: sessões de estudo" on public.estudo_sessoes;
create policy "Painel: sessões de estudo"
  on public.estudo_sessoes for all to authenticated using (public.is_owner()) with check (public.is_owner());
