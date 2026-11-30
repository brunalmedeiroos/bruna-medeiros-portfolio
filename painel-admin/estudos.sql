-- ---------------------------------------------------------------------
-- estudos.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Aba Estudos, primeira parte: cadernos, tópicos escritos e anexos
-- (PDF ou link).
--
-- Só cria coisas novas. Nada que já existe é apagado ou alterado.
-- Segurança: só a conta dona do painel lê e escreve, e o espaço dos PDFs
-- é privado (o arquivo só abre por um endereço temporário).

create table if not exists public.estudo_cadernos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  assunto text not null default 'Sem assunto',
  titulo text not null,
  capa text not null default 'lisa',
  cor text not null default '#9cbbd8',
  pagina text not null default 'pautada'
    check (pagina in ('lisa', 'pautada', 'quadriculada', 'pontilhada')),
  link text
);

create table if not exists public.estudo_topicos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  caderno_id uuid not null references public.estudo_cadernos(id) on delete cascade,
  titulo text not null default 'Sem título',
  conteudo text not null default ''
);

create index if not exists estudo_topicos_caderno_idx on public.estudo_topicos (caderno_id);

create table if not exists public.estudo_anexos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  caderno_id uuid not null references public.estudo_cadernos(id) on delete cascade,
  tipo text not null check (tipo in ('pdf', 'link')),
  titulo text not null,
  url text,
  caminho text
);

create index if not exists estudo_anexos_caderno_idx on public.estudo_anexos (caderno_id);

alter table public.estudo_cadernos enable row level security;
alter table public.estudo_topicos enable row level security;
alter table public.estudo_anexos enable row level security;

drop policy if exists "Painel: cadernos de estudo" on public.estudo_cadernos;
create policy "Painel: cadernos de estudo"
  on public.estudo_cadernos for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "Painel: topicos de estudo" on public.estudo_topicos;
create policy "Painel: topicos de estudo"
  on public.estudo_topicos for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "Painel: anexos de estudo" on public.estudo_anexos;
create policy "Painel: anexos de estudo"
  on public.estudo_anexos for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Espaço privado pros PDFs.
insert into storage.buckets (id, name, public)
values ('estudos', 'estudos', false)
on conflict (id) do nothing;

drop policy if exists "Painel: arquivos de estudo" on storage.objects;
create policy "Painel: arquivos de estudo"
  on storage.objects for all to authenticated
  using (bucket_id = 'estudos' and public.is_owner())
  with check (bucket_id = 'estudos' and public.is_owner());
