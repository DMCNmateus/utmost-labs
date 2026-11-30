-- Etapa 3 · Schema inicial do UTMs Labs
-- Todas as tabelas com RLS ligada. Quem lê e escreve pelo painel é só o dono
-- (e-mail na tabela allowed_emails). Webhook e sincronização escrevem pelo
-- servidor com a chave secreta, que ignora a RLS e nunca vai pro navegador.

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------

create table public.allowed_emails (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.allowed_emails a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- ---------------------------------------------------------------------------
-- Configurações (uma linha só): fuso, moeda, impostos e a régua do Creative Hub
-- ---------------------------------------------------------------------------

create table public.settings (
  id smallint primary key default 1 check (id = 1),
  timezone text not null default 'America/Sao_Paulo',
  currency text not null default 'BRL' check (currency in ('BRL', 'USD')),
  ad_tax_pct numeric(6, 3) not null default 12.15,
  revenue_tax_pct numeric(6, 3) not null default 0,
  cost_per_sale numeric(12, 2) not null default 0,
  rules jsonb not null default '{
    "validated": {"salesOn": true, "minSales": 3, "metricOn": true, "metric": "roas", "minValue": 1.8},
    "champion":  {"salesOn": true, "minSales": 30, "metricOn": true, "metric": "roas", "minValue": 1.8},
    "minSpend": 0.01,
    "testDays": 7
  }'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Anúncios: conta → campanha → conjunto → anúncio, e o gasto por hora
-- ---------------------------------------------------------------------------

create table public.ad_accounts (
  id text primary key,                         -- ex.: act_123 (Meta) ou id do anunciante (TikTok)
  platform text not null check (platform in ('meta', 'tiktok')),
  name text not null,
  currency text not null,                      -- moeda da conta (BRL, USD...)
  timezone text not null,                      -- fuso da conta (o Meta entrega a hora nele)
  tracked boolean not null default false,      -- você marca na tela quais o painel acompanha
  account_status text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.campaigns (
  id text primary key,
  account_id text not null references public.ad_accounts (id) on delete cascade,
  name text not null,
  status text,
  objective text,
  daily_budget numeric(14, 2),
  lifetime_budget numeric(14, 2),
  created_time timestamptz,
  updated_at timestamptz not null default now()
);
create index campaigns_account_idx on public.campaigns (account_id);

create table public.adsets (
  id text primary key,
  campaign_id text not null references public.campaigns (id) on delete cascade,
  account_id text not null references public.ad_accounts (id) on delete cascade,
  name text not null,
  status text,
  daily_budget numeric(14, 2),
  lifetime_budget numeric(14, 2),
  updated_at timestamptz not null default now()
);
create index adsets_campaign_idx on public.adsets (campaign_id);
create index adsets_account_idx on public.adsets (account_id);

create table public.ads (
  id text primary key,
  adset_id text not null references public.adsets (id) on delete cascade,
  campaign_id text not null references public.campaigns (id) on delete cascade,
  account_id text not null references public.ad_accounts (id) on delete cascade,
  name text not null,
  status text,
  created_time timestamptz,
  updated_at timestamptz not null default now()
);
create index ads_adset_idx on public.ads (adset_id);
create index ads_campaign_idx on public.ads (campaign_id);
create index ads_account_idx on public.ads (account_id);

-- Gasto por anúncio e por hora. hour_start é o início da hora em UTC
-- (já convertido do fuso da conta), pra o painel recortar em qualquer fuso.
create table public.ad_spend_hourly (
  ad_id text not null references public.ads (id) on delete cascade,
  hour_start timestamptz not null,
  account_id text not null references public.ad_accounts (id) on delete cascade,
  spend numeric(14, 4) not null default 0,     -- na moeda da conta
  impressions integer,
  clicks integer,
  synced_at timestamptz not null default now(),
  primary key (ad_id, hour_start)
);
create index ad_spend_hourly_hour_idx on public.ad_spend_hourly (hour_start);
create index ad_spend_hourly_account_idx on public.ad_spend_hourly (account_id, hour_start);

-- ---------------------------------------------------------------------------
-- Cotação USD→BRL por dia (PTAX), guardada pra o histórico não mudar
-- ---------------------------------------------------------------------------

create table public.fx_rates (
  date date primary key,
  usd_brl numeric(12, 6) not null check (usd_brl > 0),
  source text not null default 'bcb_ptax',
  fetched_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Ofertas e produtos
-- ---------------------------------------------------------------------------

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code)),   -- ex.: ATLAS (início do nome do anúncio)
  name text not null,
  created_at timestamptz not null default now()
);

-- Produto é cadastrado sozinho na primeira venda; você marca o papel na tela.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  gateway text not null check (gateway in ('hotmart', 'cartpanda')),
  external_id text not null,                   -- id do produto/oferta no gateway
  offer_id uuid references public.offers (id) on delete set null,
  name text not null,
  role text check (role in ('main', 'bump', 'upsell1', 'upsell2', 'downsell')),
  price numeric(14, 2),
  currency text,
  created_at timestamptz not null default now(),
  unique (gateway, external_id)
);
create index products_offer_idx on public.products (offer_id);

-- ---------------------------------------------------------------------------
-- Webhook: evento bruto completo (pra reprocessar) e as vendas
-- ---------------------------------------------------------------------------

create table public.webhook_events (
  id bigint generated always as identity primary key,
  gateway text not null,
  event_type text not null,
  transaction_id text,
  dedupe_key text not null unique,             -- gateway:transação:evento, não conta duas vezes
  payload jsonb not null,
  headers jsonb,
  signature_ok boolean not null default false,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);
create index webhook_events_received_idx on public.webhook_events (received_at desc);
create index webhook_events_tx_idx on public.webhook_events (gateway, transaction_id);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  gateway text not null check (gateway in ('hotmart', 'cartpanda')),
  transaction_id text not null,
  order_id text,                               -- pedido no gateway (liga bump/upsell)
  parent_sale_id uuid references public.sales (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  status text not null check (status in ('approved', 'refunded', 'chargeback')),
  approved_at timestamptz not null,
  refunded_at timestamptz,
  gross numeric(14, 2) not null,               -- valor bruto pago pelo cliente
  net numeric(14, 2),                          -- líquido que você recebe
  fee numeric(14, 2),                          -- taxa do gateway
  currency text not null,
  buyer_email text,
  payment_method text,
  -- origem (rastreio)
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  tracking_raw text,                           -- src/sck/custom como chegou
  campaign_id text,
  adset_id text,
  ad_id text,                                  -- sem FK: a venda pode chegar antes da sincronização
  attribution text check (attribution in ('utm', 'parent', 'email_24h')),
  first_event_id bigint references public.webhook_events (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gateway, transaction_id)
);
create index sales_approved_idx on public.sales (approved_at);
create index sales_refunded_idx on public.sales (refunded_at) where refunded_at is not null;
create index sales_ad_idx on public.sales (ad_id);
create index sales_parent_idx on public.sales (parent_sale_id);
create index sales_product_idx on public.sales (product_id);
create index sales_email_idx on public.sales (buyer_email, approved_at);

-- Checkout iniciado (só quando o gateway manda esse evento)
create table public.checkout_events (
  id bigint generated always as identity primary key,
  gateway text not null,
  occurred_at timestamptz not null,
  product_id uuid references public.products (id) on delete set null,
  buyer_email text,
  webhook_event_id bigint references public.webhook_events (id) on delete set null
);
create index checkout_events_time_idx on public.checkout_events (occurred_at);
create index checkout_events_product_idx on public.checkout_events (product_id);

-- ---------------------------------------------------------------------------
-- Creative Hub: levas, criativos e a ligação anúncio → criativo
-- ---------------------------------------------------------------------------

create table public.levas (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers (id) on delete cascade,
  code text not null check (code ~ '^L[0-9]{2,3}$'),   -- ex.: L08
  name text not null,
  created_on date not null default current_date,
  manual_finished boolean not null default false,
  created_at timestamptz not null default now(),
  unique (offer_id, code)
);

-- Copywriters e editores: as iniciais do nome do anúncio viram o nome completo
create table public.people (
  initials text primary key check (initials = upper(initials)),
  name text not null,
  role text check (role in ('copywriter', 'editor', 'ambos'))
);

create table public.creatives (
  code text primary key,                       -- ex.: ATLAS.L08.G2.C1.F1
  offer_id uuid not null references public.offers (id) on delete cascade,
  leva_id uuid references public.levas (id) on delete set null,
  hook text,
  copy text,
  format text,
  copywriter text references public.people (initials) on update cascade on delete set null,
  editor text references public.people (initials) on update cascade on delete set null,
  video_url text,
  notes text,
  created_at timestamptz not null default now()
);
create index creatives_offer_idx on public.creatives (offer_id);
create index creatives_leva_idx on public.creatives (leva_id);
create index creatives_copywriter_idx on public.creatives (copywriter);
create index creatives_editor_idx on public.creatives (editor);

create table public.ad_creatives (
  ad_id text primary key references public.ads (id) on delete cascade,
  creative_code text not null references public.creatives (code) on update cascade on delete cascade,
  source text not null default 'name' check (source in ('name', 'manual'))
);
create index ad_creatives_creative_idx on public.ad_creatives (creative_code);

-- ---------------------------------------------------------------------------
-- Registro das sincronizações (pra mostrar "última sincronização")
-- ---------------------------------------------------------------------------

create table public.sync_runs (
  id bigint generated always as identity primary key,
  source text not null,                        -- meta, tiktok, fx
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  message text
);
create index sync_runs_source_idx on public.sync_runs (source, started_at desc);

-- ---------------------------------------------------------------------------
-- RLS em todas as tabelas: só o dono, logado, lê e escreve pelo painel
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'allowed_emails', 'settings', 'ad_accounts', 'campaigns', 'adsets', 'ads',
    'ad_spend_hourly', 'fx_rates', 'offers', 'products', 'webhook_events', 'sales',
    'checkout_events', 'levas', 'people', 'creatives', 'ad_creatives', 'sync_runs'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- leitura pra tudo; escrita só no que você edita pela tela
create policy owner_read on public.allowed_emails for select to authenticated using ((select public.is_owner()));

create policy owner_read on public.settings for select to authenticated using ((select public.is_owner()));
create policy owner_update on public.settings for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));

create policy owner_read on public.ad_accounts for select to authenticated using ((select public.is_owner()));
create policy owner_update on public.ad_accounts for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));

create policy owner_read on public.campaigns for select to authenticated using ((select public.is_owner()));
create policy owner_read on public.adsets for select to authenticated using ((select public.is_owner()));
create policy owner_read on public.ads for select to authenticated using ((select public.is_owner()));
create policy owner_read on public.ad_spend_hourly for select to authenticated using ((select public.is_owner()));
create policy owner_read on public.fx_rates for select to authenticated using ((select public.is_owner()));
create policy owner_read on public.webhook_events for select to authenticated using ((select public.is_owner()));
create policy owner_read on public.sales for select to authenticated using ((select public.is_owner()));
create policy owner_read on public.checkout_events for select to authenticated using ((select public.is_owner()));
create policy owner_read on public.sync_runs for select to authenticated using ((select public.is_owner()));

create policy owner_all on public.offers for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.products for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.levas for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.people for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.creatives for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.ad_creatives for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));

-- a linha única de configurações já nasce criada
insert into public.settings (id) values (1) on conflict do nothing;
