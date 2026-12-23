-- ---------------------------------------------------------------------
-- roteiro-marca-kit.sql — Rode UMA VEZ no SQL Editor do Supabase.
-- É seguro rodar de novo. Só acrescenta colunas.
-- ---------------------------------------------------------------------
-- Marca: identidade visual (PDF), referências (links) e motions (PNG).
alter table public.ugc_marca_paginas
  add column if not exists identidade_pdf_url text,
  add column if not exists identidade_pdf_nome text,
  add column if not exists referencias jsonb not null default '[]'::jsonb,
  add column if not exists motions jsonb not null default '[]'::jsonb;

-- Roteiro: textos em inglês (conceito e direção de cena), para a marca gringa.
alter table public.ugc_roteiros
  add column if not exists textos_en jsonb;
