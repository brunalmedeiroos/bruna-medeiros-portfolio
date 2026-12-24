-- Passa o roteiro do Sushi Go para "roteiros para marca" (tira a palavra "portfólio" da categoria).
-- 1) Rode primeiro só este SELECT para conferir quais roteiros serão mexidos:
select id, marca, produto, categoria from public.ugc_roteiros where marca ilike '%sushi%go%';

-- 2) Se for só o roteiro do Sushi Go, rode este UPDATE:
update public.ugc_roteiros
set categoria = null
where marca ilike '%sushi%go%'
  and categoria ilike '%portf%';
