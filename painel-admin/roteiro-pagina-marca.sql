-- ---------------------------------------------------------------------
-- roteiro-pagina-marca.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Etapa 2: uma página única por marca, com um link só.
-- Só acrescenta uma tabela nova; nada do que já existe é alterado ou apagado.
--
-- Cada linha é uma marca (o nome, sem diferenciar maiúscula e espaço) e guarda:
--   - o código secreto do link da marca (token);
--   - o endereço da logo (a imagem fica no armazenamento que os roteiros já usam);
--   - o briefing organizado (observação principal, pode falar, não pode falar e referências).
--
-- Segurança: só você (dona do painel) lê e escreve nesta tabela. A marca
-- nunca acessa a tabela direto: ela abre o link, que passa por uma função
-- que confere o código secreto e devolve só o que a marca pode ver.
--
-- BACKUP (opcional, mas combinado): esta etapa não mexe em dados existentes.
-- Se quiser guardar uma cópia dos roteiros antes, rode:
--   create table if not exists ugc_roteiros_backup_pagina_marca as select * from ugc_roteiros;
--   alter table ugc_roteiros_backup_pagina_marca enable row level security;

create table if not exists public.ugc_marca_paginas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  marca_chave text not null unique,
  marca text,
  token uuid not null default gen_random_uuid(),
  logo_url text,
  briefing text check (briefing is null or char_length(briefing) <= 20000)
);

create unique index if not exists ugc_marca_paginas_token_idx
  on public.ugc_marca_paginas (token);

alter table public.ugc_marca_paginas enable row level security;

drop policy if exists "Painel: leitura das páginas de marca" on public.ugc_marca_paginas;
drop policy if exists "Painel: criação das páginas de marca" on public.ugc_marca_paginas;
drop policy if exists "Painel: atualização das páginas de marca" on public.ugc_marca_paginas;
drop policy if exists "Painel: exclusão das páginas de marca" on public.ugc_marca_paginas;

create policy "Painel: leitura das páginas de marca"
  on public.ugc_marca_paginas for select to authenticated using (public.is_owner());
create policy "Painel: criação das páginas de marca"
  on public.ugc_marca_paginas for insert to authenticated with check (public.is_owner());
create policy "Painel: atualização das páginas de marca"
  on public.ugc_marca_paginas for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "Painel: exclusão das páginas de marca"
  on public.ugc_marca_paginas for delete to authenticated using (public.is_owner());
