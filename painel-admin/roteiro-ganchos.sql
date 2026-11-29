-- ---------------------------------------------------------------------
-- roteiro-ganchos.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Etapa 2 do editor de roteiro: até 3 opções de gancho (abertura) para a
-- marca escolher. Só acrescenta duas colunas, não mexe em nada que existe.
--
--  ganchos          as 3 opções, nesta ordem (posição vazia fica como '')
--  gancho_escolhido qual a marca escolheu: 0, 1 ou 2 (vazio = ainda não
--                   escolheu). Quem grava isso é o link da marca, na etapa 4.

alter table public.ugc_roteiros
  add column if not exists ganchos text[] not null default '{}',
  add column if not exists gancho_escolhido int
    check (gancho_escolhido is null or gancho_escolhido between 0 and 2);
