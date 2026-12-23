-- Onde o vídeo vai rodar: anúncio da marca ou perfil (orgânico).
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem problema.
alter table public.ugc_roteiros add column if not exists destino text;
