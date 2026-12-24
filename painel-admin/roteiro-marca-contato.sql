-- E-mail de contato da marca (aparece em Nova marca e já vem preenchido em Nova campanha).
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem problema.
alter table public.ugc_marca_paginas add column if not exists contato_email text;
