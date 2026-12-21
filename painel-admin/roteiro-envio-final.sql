-- ---------------------------------------------------------------------
-- roteiro-envio-final.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Botão final da página da marca ("Confirmar aprovação" / "Enviar revisão"):
--
--  1) a marca pode deixar um comentário geral junto do envio: ele fica salvo
--     na tabela de respostas SEM cena (por isso a coluna cena_id passa a
--     aceitar vazio);
--  2) o roteiro guarda quando e por quem foi feito o último envio, e se foi
--     aprovação ou pedido de ajustes.
--
-- Só acrescenta coisas e afrouxa uma regra; nada que já existe é apagado.
-- Faça um backup antes, como sempre.

alter table public.ugc_roteiro_respostas
  alter column cena_id drop not null;

alter table public.ugc_roteiros
  add column if not exists marca_envio_em timestamptz,
  add column if not exists marca_envio_tipo text
    check (marca_envio_tipo is null or marca_envio_tipo in ('aprovado', 'ajustes')),
  add column if not exists marca_envio_autor text;
