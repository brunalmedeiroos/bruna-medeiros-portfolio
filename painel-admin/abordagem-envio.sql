-- ---------------------------------------------------------------------
-- abordagem-envio.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- Serve pra aba Abordagem saber o que foi enviado e o que teve resposta.
--
--  1) as abordagens passam a aceitar o canal "plataforma"
--     (os três canais que já existiam continuam valendo);
--  2) quatro datas novas, todas vazias: enviada, respondida,
--     follow-up feito e encerrada sem resposta.
--
-- Nada que já existe é apagado ou alterado.

alter table public.ugc_contato_abordagens
  drop constraint if exists ugc_contato_abordagens_canal_check;

alter table public.ugc_contato_abordagens
  add constraint ugc_contato_abordagens_canal_check
    check (canal in ('email', 'whatsapp', 'instagram', 'plataforma'));

alter table public.ugc_contato_abordagens
  add column if not exists enviada_em timestamptz,
  add column if not exists respondida_em timestamptz,
  add column if not exists followup_em timestamptz,
  add column if not exists encerrada_em timestamptz;
