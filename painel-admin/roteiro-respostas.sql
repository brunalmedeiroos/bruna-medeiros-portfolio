  -- ---------------------------------------------------------------------
  -- roteiro-respostas.sql — Rode UMA VEZ no SQL Editor do Supabase
  -- (projeto trfoymytrvdbslwizfqs). É seguro rodar de novo.
  -- ---------------------------------------------------------------------
  -- Etapa 4: a marca aprova, comenta e sugere texto em cada cena.
  -- Só acrescenta coisas; nada que já existe é apagado ou alterado.
  --
  --  1) cada cena ganha a situação: aprovada, ajuste ou vazio (aguardando);
  --  2) tabela nova com os comentários e sugestões da marca;
  --  3) função que acerta o status do roteiro e o checklist da campanha:
  --       algum pedido de ajuste   -> "Ajustes pedidos"
  --       todas as cenas aprovadas -> "Aprovado" + "Roteiro criado" e
  --                                   "Roteiro aprovado" na campanha
  --       voltou a ficar pendente  -> "Enviado" e desmarca "Roteiro aprovado"
  --     ("Entregue" nunca é mudado.)
  --
  -- Segurança: quem não está logado NÃO ganha acesso nenhum a estas tabelas.
  -- A marca só responde pela função do link, que confere o código secreto.
  
  alter table public.ugc_roteiro_cenas
    add column if not exists status_marca text
      check (status_marca is null or status_marca in ('aprovada', 'ajuste'));
  
  create table if not exists public.ugc_roteiro_respostas (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    roteiro_id uuid not null references public.ugc_roteiros(id) on delete cascade,
    cena_id uuid not null references public.ugc_roteiro_cenas(id) on delete cascade,
    tipo text not null check (tipo in ('comentario', 'sugestao')),
    texto text not null check (char_length(texto) <= 2000),
    autor text,
    resolvida_em timestamptz
  );
  
  create index if not exists ugc_roteiro_respostas_roteiro_idx
    on public.ugc_roteiro_respostas (roteiro_id, created_at);
  
  alter table public.ugc_roteiro_respostas enable row level security;
  
  drop policy if exists "Painel: leitura de respostas de roteiro" on public.ugc_roteiro_respostas;
  drop policy if exists "Painel: atualização de respostas de roteiro" on public.ugc_roteiro_respostas;
  drop policy if exists "Painel: exclusão de respostas de roteiro" on public.ugc_roteiro_respostas;
  
  create policy "Painel: leitura de respostas de roteiro"
    on public.ugc_roteiro_respostas for select to authenticated using (public.is_owner());
  create policy "Painel: atualização de respostas de roteiro"
    on public.ugc_roteiro_respostas for update to authenticated using (public.is_owner()) with check (public.is_owner());
  create policy "Painel: exclusão de respostas de roteiro"
    on public.ugc_roteiro_respostas for delete to authenticated using (public.is_owner());
  
  create or replace function public.ugc_recalcular_status_roteiro(p_roteiro_id uuid)
  returns text
  language plpgsql
  as $$
  declare
    v_atual text;
    v_novo text;
    v_trabalho uuid;
    v_total int;
    v_aprovadas int;
    v_ajustes int;
  begin
    select status, trabalho_id into v_atual, v_trabalho
    from public.ugc_roteiros where id = p_roteiro_id;
    if not found then
      return null;
    end if;
  
    select count(*),
           count(*) filter (where status_marca = 'aprovada'),
           count(*) filter (where status_marca = 'ajuste')
      into v_total, v_aprovadas, v_ajustes
    from public.ugc_roteiro_cenas where roteiro_id = p_roteiro_id;
  
    v_novo := v_atual;
    if v_atual <> 'Entregue' then
      if v_ajustes > 0 then
        v_novo := 'Ajustes pedidos';
      elsif v_total > 0 and v_aprovadas = v_total then
        v_novo := 'Aprovado';
      elsif v_atual in ('Aprovado', 'Ajustes pedidos') then
        v_novo := 'Enviado';
      end if;
    end if;
  
    if v_novo <> v_atual then
      update public.ugc_roteiros set status = v_novo where id = p_roteiro_id;
      if v_trabalho is not null then
        if v_novo = 'Aprovado' then
          update public.ugc_trabalhos set roteiro_criado = true, roteiro_aprovado = true where id = v_trabalho;
        elsif v_atual = 'Aprovado' then
          update public.ugc_trabalhos set roteiro_aprovado = false where id = v_trabalho;
        end if;
      end if;
    end if;
  
    return v_novo;
  end;
  $$;
  
  revoke execute on function public.ugc_recalcular_status_roteiro(uuid) from public, anon;
  grant execute on function public.ugc_recalcular_status_roteiro(uuid) to authenticated, service_role;
