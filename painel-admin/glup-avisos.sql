-- Avisos do GLUP no celular (skincare, remédio e água).
-- Rode uma vez no SQL Editor do Supabase, colando o arquivo inteiro. Pode rodar de novo sem problema.
-- Não apaga nada do painel: só cria três tabelas novas, só do GLUP, e um "relógio" próprio.
--
-- 1) glup_push_assinaturas: um registro por aparelho que ativou os avisos do GLUP.
-- 2) glup_config: uma linha só, com os horários dos avisos (o GLUP edita pelas Configurações).
-- 3) glup_envios: anota o que já foi enviado no dia, pra nunca mandar o mesmo aviso duas vezes.
-- 4) Um agendamento (pg_cron) chama a função glup-push a cada minuto. Ele usa o mesmo segredo
--    do agendador do painel (instagram_automacao_cron_secret), que já existe no seu projeto.

create table if not exists public.glup_push_assinaturas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aparelho text
);

create table if not exists public.glup_config (
  id int primary key default 1 check (id = 1),
  config jsonb not null,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.glup_envios (
  chave text primary key,          -- ex.: 2026-12-21|skin-manha
  enviado_em timestamptz not null default now()
);

alter table public.glup_push_assinaturas enable row level security;
alter table public.glup_config enable row level security;
alter table public.glup_envios enable row level security;

-- Só a dona da conta (is_owner) lê e escreve. A função de envio usa a chave de serviço e não depende destas regras.
drop policy if exists "GLUP: assinaturas só da dona" on public.glup_push_assinaturas;
create policy "GLUP: assinaturas só da dona"
  on public.glup_push_assinaturas for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "GLUP: configuração só da dona" on public.glup_config;
create policy "GLUP: configuração só da dona"
  on public.glup_config for all to authenticated using (public.is_owner()) with check (public.is_owner());

grant select, insert, update, delete on public.glup_push_assinaturas to authenticated;
grant select, insert, update, delete on public.glup_push_assinaturas to service_role;
grant select, insert, update on public.glup_config to authenticated;
grant select, insert, update, delete on public.glup_config to service_role;
grant select, insert, update, delete on public.glup_envios to service_role;

-- Horários que você pediu. Dá pra mudar depois dentro do GLUP (Ajustes > Avisos).
insert into public.glup_config (id, config) values (1, '{
  "skinManha": { "on": true, "hora": "08:00" },
  "skinNoite": { "on": true, "hora": "19:30" },
  "remedio":   { "on": true, "hora": "12:00" },
  "agua":      { "on": true, "qtd": 5, "inicio": "09:00", "fim": "21:00" }
}'::jsonb)
on conflict (id) do nothing;

-- O relógio: a cada minuto pergunta à função glup-push se tem aviso do GLUP na hora.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'glup-push-periodico') then
    perform cron.unschedule('glup-push-periodico');
  end if;
end $$;

select cron.schedule(
  'glup-push-periodico',
  '* * * * *', -- a cada 1 minuto
  $$
  select net.http_post(
    url := 'https://trfoymytrvdbslwizfqs.supabase.co/functions/v1/glup-push',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'instagram_automacao_cron_secret'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);
