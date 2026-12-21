-- ---------------------------------------------------------------------
-- roteiro-etapa3.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Etapa 3 da página de aprovação:
--
--  1) marca_envio_gancho: o texto do gancho que a marca tinha escolhido
--     na hora em que apertou "Confirmar aprovação" ou "Enviar revisão"
--     (fica guardado mesmo se você reescrever os ganchos depois);
--  2) gancho_extra_em: quando a marca pediu um gancho extra para teste A/B
--     (serviço à parte). Fica vazio quando não há pedido.
--
-- Só acrescenta duas colunas; nada que já existe é apagado ou alterado.
-- Faça um backup antes, como sempre.

alter table public.ugc_roteiros
  add column if not exists marca_envio_gancho text,
  add column if not exists gancho_extra_em timestamptz;
