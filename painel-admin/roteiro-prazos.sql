-- Prazos do roteiro: data do briefing e prazo do roteiro (o do vídeo vem do trabalho vinculado ou da aprovação).
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem problema.
alter table public.ugc_roteiros add column if not exists data_briefing date;
alter table public.ugc_roteiros add column if not exists prazo_roteiro date;
