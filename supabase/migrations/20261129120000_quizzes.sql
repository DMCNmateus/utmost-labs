-- Quizzes: cada tela vista, cada resposta e os eventos (lead, checkout) de quem faz um quiz.
-- O quiz não precisa ser cadastrado: o primeiro aviso de um quiz novo já cria ele aqui.
-- Escrita só pelo servidor (/api/quiz-events, com a chave secreta, pela função quiz_ingest).
-- Leitura só pelo dono, logado, pelas funções de resumo (que respeitam a RLS).

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

-- Uma linha por pessoa em cada quiz (o id é aleatório, gerado no navegador)
create table public.quiz_visitors (
  quiz text not null check (quiz ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  visitor text not null check (visitor ~ '^[A-Za-z0-9]{8,40}$'),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  host text,                                   -- domínio onde o quiz está publicado
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  campaign_id text check (campaign_id ~ '^\d{5,}$'),
  adset_id text check (adset_id ~ '^\d{5,}$'),
  ad_id text check (ad_id ~ '^\d{5,}$'),
  email_hash text check (email_hash ~ '^[0-9a-f]{64}$'), -- sha256 do e-mail do lead, pra achar a venda
  primary key (quiz, visitor)
);
create index quiz_visitors_email_idx on public.quiz_visitors (email_hash) where email_hash is not null;
create index quiz_visitors_ad_idx on public.quiz_visitors (quiz, ad_id);

-- etapa: tela vista · resposta: o que a pessoa escolheu · evento: lead, checkout, vídeo...
create table public.quiz_events (
  id bigint generated always as identity primary key,
  quiz text not null,
  visitor text not null,
  kind text not null check (kind in ('etapa', 'resposta', 'evento')),
  name text not null check (name ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
  ordem integer,                               -- posição da tela no quiz (ordena o funil)
  value text check (char_length(value) <= 300),
  occurred_at timestamptz not null default now(),
  unique (quiz, visitor, kind, name),          -- cada pessoa conta uma vez por etapa
  foreign key (quiz, visitor) references public.quiz_visitors (quiz, visitor) on delete cascade
);
create index quiz_events_time_idx on public.quiz_events (quiz, occurred_at);

alter table public.quiz_visitors enable row level security;
alter table public.quiz_events enable row level security;
revoke all on public.quiz_visitors from anon;
revoke all on public.quiz_events from anon;
create policy owner_read on public.quiz_visitors for select to authenticated using ((select private.is_owner()));
create policy owner_read on public.quiz_events for select to authenticated using ((select private.is_owner()));

-- ---------------------------------------------------------------------------
-- E-mail → hash (o mesmo cálculo do servidor: sem espaços, minúsculo, sha256)
-- ---------------------------------------------------------------------------

create or replace function private.email_hash(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when t is null or btrim(t) = '' then null
    else encode(sha256(convert_to(lower(btrim(t)), 'UTF8')), 'hex') end;
$$;
revoke execute on function private.email_hash(text) from public, anon;
grant execute on function private.email_hash(text) to authenticated, service_role;

create index sales_email_hash_idx on public.sales (private.email_hash(buyer_email)) where buyer_email is not null;

-- ---------------------------------------------------------------------------
-- Entrada: um lote de avisos de uma pessoa (chamada só pelo servidor)
-- ---------------------------------------------------------------------------

create or replace function public.quiz_ingest(p jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  q text := p ->> 'quiz';
  v text := p ->> 'visitor';
  e jsonb;
  n integer := 0;
  ord integer;
begin
  if q is null or q !~ '^[a-z0-9][a-z0-9-]{0,59}$' then raise exception 'quiz inválido'; end if;
  if v is null or v !~ '^[A-Za-z0-9]{8,40}$' then raise exception 'visitante inválido'; end if;

  insert into public.quiz_visitors as qv (
    quiz, visitor, host, utm_source, utm_medium, utm_campaign, utm_content, campaign_id, adset_id, ad_id, email_hash
  ) values (
    q, v,
    left(nullif(p ->> 'host', ''), 120),
    left(nullif(p ->> 'utm_source', ''), 200),
    left(nullif(p ->> 'utm_medium', ''), 200),
    left(nullif(p ->> 'utm_campaign', ''), 200),
    left(nullif(p ->> 'utm_content', ''), 200),
    case when p ->> 'campaign_id' ~ '^\d{5,30}$' then p ->> 'campaign_id' end,
    case when p ->> 'adset_id' ~ '^\d{5,30}$' then p ->> 'adset_id' end,
    case when p ->> 'ad_id' ~ '^\d{5,30}$' then p ->> 'ad_id' end,
    case when p ->> 'email_hash' ~ '^[0-9a-f]{64}$' then p ->> 'email_hash' end
  )
  on conflict (quiz, visitor) do update set
    last_seen = now(),
    host = coalesce(excluded.host, qv.host),
    email_hash = coalesce(excluded.email_hash, qv.email_hash),
    -- origem: o último clique num anúncio vale; aviso sem anúncio não apaga a origem que já existe
    utm_source = case when excluded.ad_id is not null or qv.ad_id is null then coalesce(excluded.utm_source, qv.utm_source) else qv.utm_source end,
    utm_medium = case when excluded.ad_id is not null or qv.ad_id is null then coalesce(excluded.utm_medium, qv.utm_medium) else qv.utm_medium end,
    utm_campaign = case when excluded.ad_id is not null or qv.ad_id is null then coalesce(excluded.utm_campaign, qv.utm_campaign) else qv.utm_campaign end,
    utm_content = case when excluded.ad_id is not null or qv.ad_id is null then coalesce(excluded.utm_content, qv.utm_content) else qv.utm_content end,
    campaign_id = case when excluded.ad_id is not null then excluded.campaign_id else coalesce(qv.campaign_id, excluded.campaign_id) end,
    adset_id = case when excluded.ad_id is not null then excluded.adset_id else coalesce(qv.adset_id, excluded.adset_id) end,
    ad_id = coalesce(excluded.ad_id, qv.ad_id);

  for e in select x from jsonb_array_elements(case when jsonb_typeof(p -> 'events') = 'array' then p -> 'events' else '[]'::jsonb end) as t(x) limit 40
  loop
    if jsonb_typeof(e) <> 'object'
      or coalesce(e ->> 'kind', '') not in ('etapa', 'resposta', 'evento')
      or coalesce(e ->> 'name', '') !~ '^[a-z0-9][a-z0-9_-]{0,59}$' then
      continue;
    end if;
    ord := case when jsonb_typeof(e -> 'ordem') = 'number' then least(greatest(floor((e ->> 'ordem')::numeric), 0), 100000)::integer end;
    insert into public.quiz_events as qe (quiz, visitor, kind, name, ordem, value)
    values (q, v, e ->> 'kind', e ->> 'name', ord, left(nullif(e ->> 'value', ''), 300))
    on conflict (quiz, visitor, kind, name) do update set
      -- a resposta pode mudar (a pessoa volta e troca); etapa e evento contam a primeira vez
      value = case when qe.kind = 'resposta' then excluded.value else qe.value end,
      ordem = coalesce(qe.ordem, excluded.ordem);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.quiz_ingest(jsonb) from public, anon, authenticated;
grant execute on function public.quiz_ingest(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Leitura pelo painel (security invoker: a RLS de dono vale aqui dentro)
-- ---------------------------------------------------------------------------

-- Pessoas que passaram pelo quiz no período, com filtro opcional de origem.
-- p_nivel: campanha | conjunto | anuncio | sem (sem anúncio). p_quiz nulo: todos os quizzes.
create or replace function public.quiz_visitas(
  p_quiz text, p_start timestamptz, p_end timestamptz, p_nivel text default null, p_id text default null
)
returns setof public.quiz_visitors
language sql
stable
set search_path = ''
as $$
  select v.* from public.quiz_visitors v
  where (p_quiz is null or v.quiz = p_quiz)
    and (
      p_nivel is null
      or (p_nivel = 'sem' and v.ad_id is null)
      or (p_nivel = 'campanha' and v.campaign_id = p_id)
      or (p_nivel = 'conjunto' and v.adset_id = p_id)
      or (p_nivel = 'anuncio' and v.ad_id = p_id)
    )
    and exists (
      select 1 from public.quiz_events e
      where e.quiz = v.quiz and e.visitor = v.visitor and e.occurred_at >= p_start and e.occurred_at < p_end
    );
$$;

-- Vendas principais (sem bump/upsell) de quem fez o quiz: mesmo e-mail do lead, até 30 dias depois.
create or replace function public.quiz_vendas(
  p_quiz text, p_start timestamptz, p_end timestamptz, p_nivel text default null, p_id text default null
)
returns table (quiz text, visitor text, vendas bigint, bruto numeric, moeda text)
language sql
stable
set search_path = ''
as $$
  select v.quiz, v.visitor, count(distinct s.id), sum(s.gross), max(s.currency)
  from public.quiz_visitas(p_quiz, p_start, p_end, p_nivel, p_id) v
  join public.sales s on private.email_hash(s.buyer_email) = v.email_hash
  where v.email_hash is not null
    and s.buyer_email is not null
    and s.status = 'approved'
    and s.parent_sale_id is null
    and s.approved_at >= v.first_seen - interval '1 hour'
    and s.approved_at < v.first_seen + interval '30 days'
  group by v.quiz, v.visitor;
$$;

-- Cartões da aba: um por quiz
create or replace function public.quiz_resumo(p_start timestamptz, p_end timestamptz)
returns table (quiz text, host text, visitas bigint, leads bigint, checkouts bigint, vendas bigint, ultimo timestamptz)
language sql
stable
set search_path = ''
as $$
  with vis as (select * from public.quiz_visitas(null, p_start, p_end)),
  ev as (
    select e.quiz, e.visitor, bool_or(e.name = 'lead') as lead, bool_or(e.name = 'checkout') as ck
    from public.quiz_events e
    join vis on vis.quiz = e.quiz and vis.visitor = e.visitor
    where e.kind = 'evento' and e.name in ('lead', 'checkout')
    group by e.quiz, e.visitor
  ),
  vd as (select * from public.quiz_vendas(null, p_start, p_end))
  select vis.quiz, max(vis.host), count(*),
    count(*) filter (where ev.lead), count(*) filter (where ev.ck),
    coalesce(sum(vd.vendas), 0)::bigint, max(vis.last_seen)
  from vis
  left join ev on ev.quiz = vis.quiz and ev.visitor = vis.visitor
  left join vd on vd.quiz = vis.quiz and vd.visitor = vis.visitor
  group by vis.quiz
  order by count(*) desc;
$$;

-- Funil de um quiz: pessoas em cada etapa e em cada evento, mais as vendas no fim
create or replace function public.quiz_funil(
  p_quiz text, p_start timestamptz, p_end timestamptz, p_nivel text default null, p_id text default null
)
returns table (kind text, name text, ordem integer, pessoas bigint)
language sql
stable
set search_path = ''
as $$
  with vis as (select * from public.quiz_visitas(p_quiz, p_start, p_end, p_nivel, p_id))
  select e.kind, e.name, min(e.ordem), count(distinct e.visitor)
  from public.quiz_events e
  join vis on vis.visitor = e.visitor
  where e.quiz = p_quiz and e.kind in ('etapa', 'evento')
  group by e.kind, e.name
  union all
  select 'venda', 'compra', null, coalesce(sum(vendas), 0)::bigint
  from public.quiz_vendas(p_quiz, p_start, p_end, p_nivel, p_id);
$$;

-- O que as pessoas responderam (resposta com várias opções vem separada por vírgula)
create or replace function public.quiz_respostas(
  p_quiz text, p_start timestamptz, p_end timestamptz, p_nivel text default null, p_id text default null
)
returns table (name text, value text, pessoas bigint)
language sql
stable
set search_path = ''
as $$
  with vis as (select * from public.quiz_visitas(p_quiz, p_start, p_end, p_nivel, p_id))
  select e.name, btrim(x.val), count(distinct e.visitor)
  from public.quiz_events e
  join vis on vis.visitor = e.visitor
  cross join lateral unnest(string_to_array(e.value, ',')) as x(val)
  where e.quiz = p_quiz and e.kind = 'resposta' and btrim(x.val) <> ''
  group by e.name, btrim(x.val)
  order by e.name, 3 desc;
$$;

-- Quiz por campanha, conjunto ou anúncio
create or replace function public.quiz_por_origem(p_quiz text, p_start timestamptz, p_end timestamptz, p_nivel text)
returns table (id text, visitas bigint, leads bigint, checkouts bigint, vendas bigint)
language sql
stable
set search_path = ''
as $$
  with vis as (select * from public.quiz_visitas(p_quiz, p_start, p_end)),
  ev as (
    select e.visitor, bool_or(e.name = 'lead') as lead, bool_or(e.name = 'checkout') as ck
    from public.quiz_events e
    join vis on vis.visitor = e.visitor
    where e.quiz = p_quiz and e.kind = 'evento' and e.name in ('lead', 'checkout')
    group by e.visitor
  ),
  vd as (select * from public.quiz_vendas(p_quiz, p_start, p_end))
  select
    case p_nivel when 'campanha' then vis.campaign_id when 'conjunto' then vis.adset_id else vis.ad_id end,
    count(*), count(*) filter (where ev.lead), count(*) filter (where ev.ck), coalesce(sum(vd.vendas), 0)::bigint
  from vis
  left join ev on ev.visitor = vis.visitor
  left join vd on vd.visitor = vis.visitor
  group by 1
  order by 2 desc;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.quiz_visitas(text, timestamptz, timestamptz, text, text)',
    'public.quiz_vendas(text, timestamptz, timestamptz, text, text)',
    'public.quiz_resumo(timestamptz, timestamptz)',
    'public.quiz_funil(text, timestamptz, timestamptz, text, text)',
    'public.quiz_respostas(text, timestamptz, timestamptz, text, text)',
    'public.quiz_por_origem(text, timestamptz, timestamptz, text)'
  ]
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
