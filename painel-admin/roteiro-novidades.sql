-- ---------------------------------------------------------------------
-- roteiro-novidades.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Serve pro painel lembrar o que a marca fez num roteiro e você ainda
-- não viu (comentou, aprovou ou escolheu o gancho). Some quando você
-- abre o roteiro.
--
-- Só acrescenta duas colunas vazias. Nada que já existe é apagado ou
-- alterado, e quem não está logado não ganha acesso a nada.

alter table public.ugc_roteiros
  add column if not exists novidade_marca text
    check (novidade_marca is null or novidade_marca in ('comentario', 'aprovado', 'gancho')),
  add column if not exists novidade_marca_em timestamptz;
