-- ---------------------------------------------------------------------
-- roteiro-marca-e-pdf.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- 1) Dados da marca (tela "Nova marca"): Instagram e nicho.
-- 2) Roteiro pronto em PDF: o arquivo que a marca mandou, guardado no
--    roteiro (endereço e nome do arquivo).
--
-- Só acrescenta colunas; nada que já existe é apagado ou alterado.

alter table public.ugc_marca_paginas
  add column if not exists instagram text,
  add column if not exists nicho text;

alter table public.ugc_roteiros
  add column if not exists roteiro_pdf_url text,
  add column if not exists roteiro_pdf_nome text;
