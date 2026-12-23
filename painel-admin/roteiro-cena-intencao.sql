-- ---------------------------------------------------------------------
-- roteiro-cena-intencao.sql — Rode UMA VEZ no SQL Editor do Supabase.
-- É seguro rodar de novo. Acrescenta uma coluna e atualiza a função que
-- salva as cenas para guardar a intenção (cúmplice, séria, animada...).
-- ---------------------------------------------------------------------
alter table public.ugc_roteiro_cenas
  add column if not exists intencao text;

create or replace function public.ugc_salvar_blocos(p_roteiro_id uuid, p_cenas jsonb)
returns void
language plpgsql
as $$
begin
  delete from public.ugc_roteiro_cenas
  where roteiro_id = p_roteiro_id
    and id not in (
      select (c->>'id')::uuid from jsonb_array_elements(p_cenas) as c where c->>'id' is not null
    );

  insert into public.ugc_roteiro_cenas
    (id, roteiro_id, ordem, funcao_cena, faixa_tempo, fala, intencao, descricao_cena, enquadramento, broll, texto_tela, referencias_imagens)
  select
    coalesce((c->>'id')::uuid, gen_random_uuid()),
    p_roteiro_id,
    (c->>'ordem')::int,
    c->>'funcao_cena',
    c->>'faixa_tempo',
    c->>'fala',
    c->>'intencao',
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
    intencao = excluded.intencao,
    descricao_cena = excluded.descricao_cena,
    enquadramento = excluded.enquadramento,
    broll = excluded.broll,
    texto_tela = excluded.texto_tela,
    referencias_imagens = excluded.referencias_imagens
  where public.ugc_roteiro_cenas.roteiro_id = excluded.roteiro_id;
end;
$$;
