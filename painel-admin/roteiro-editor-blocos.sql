-- ---------------------------------------------------------------------
-- roteiro-editor-blocos.sql — Rode UMA VEZ no SQL Editor do Supabase
-- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
-- ---------------------------------------------------------------------
-- ANTES DE RODAR, faça backup: no Supabase, Table Editor, abra
-- "ugc_roteiros" e depois "ugc_roteiro_cenas", e use Export > CSV.
--
-- O que isso faz (nada é apagado nem convertido; os roteiros antigos
-- continuam exatamente como estão):
--  1) ugc_roteiros ganha: rascunho, tags do conceito, vários formatos e
--     a marca "usa blocos" (fica falsa até você clicar em "Passar para
--     blocos" e salvar).
--  2) ugc_roteiro_cenas ganha: enquadramento, b-roll e texto na tela.
--  3) Cria a função que salva os blocos SEM apagar e recriar as cenas
--     (cada cena mantém o mesmo código, que depois guarda as respostas
--     da marca).
--  4) Coloca os formatos do protótipo (9:16, 15s, 30s, 45s, 60s, Reels,
--     TikTok, Ads) na sua lista salva, sem repetir os que já existem.

alter table public.ugc_roteiros
  add column if not exists rascunho text,
  add column if not exists tags_conceito text,
  add column if not exists formatos text[] not null default '{}',
  add column if not exists modelo_blocos boolean not null default false;

alter table public.ugc_roteiro_cenas
  add column if not exists enquadramento text,
  add column if not exists broll text,
  add column if not exists texto_tela text;

create or replace function public.ugc_salvar_blocos(p_roteiro_id uuid, p_cenas jsonb)
returns void
language plpgsql
as $$
begin
  -- tira só as cenas que sumiram da lista
  delete from public.ugc_roteiro_cenas
  where roteiro_id = p_roteiro_id
    and id not in (
      select (c->>'id')::uuid from jsonb_array_elements(p_cenas) as c where c->>'id' is not null
    );

  -- as que já existem são atualizadas (mesmo id); as novas são criadas
  insert into public.ugc_roteiro_cenas
    (id, roteiro_id, ordem, funcao_cena, faixa_tempo, fala, descricao_cena, enquadramento, broll, texto_tela, referencias_imagens)
  select
    coalesce((c->>'id')::uuid, gen_random_uuid()),
    p_roteiro_id,
    (c->>'ordem')::int,
    c->>'funcao_cena',
    c->>'faixa_tempo',
    c->>'fala',
    c->>'descricao_cena',
    c->>'enquadramento',
    c->>'broll',
    c->>'texto_tela',
    coalesce(c->'referencias_imagens', '[]'::jsonb)
  from jsonb_array_elements(p_cenas) as c
  on conflict (id) do update set
    ordem = excluded.ordem,
    funcao_cena = excluded.funcao_cena,
    faixa_tempo = excluded.faixa_tempo,
    fala = excluded.fala,
    descricao_cena = excluded.descricao_cena,
    enquadramento = excluded.enquadramento,
    broll = excluded.broll,
    texto_tela = excluded.texto_tela,
    referencias_imagens = excluded.referencias_imagens
  where public.ugc_roteiro_cenas.roteiro_id = excluded.roteiro_id;
end;
$$;

do $$
begin
  if to_regclass('public.ugc_formatos_video') is not null then
    insert into public.ugc_formatos_video (nome)
    select v
    from unnest(array['9:16', '15s', '30s', '45s', '60s', 'Reels', 'TikTok', 'Ads']) as v
    where not exists (
      select 1 from public.ugc_formatos_video f where lower(f.nome) = lower(v)
    );
  end if;
end $$;
