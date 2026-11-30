-- A venda também é ligada ao quiz pelo link do checkout: o quiz acrescenta "qz-<visitante>"
-- no fim do utm_term (ex.: "Instagram_Stories|qz-AbC123..."), que a Cartpanda devolve no webhook.
-- Assim funciona mesmo em quiz que não pede e-mail. O e-mail continua valendo quando existe.

create index sales_utm_term_idx on public.sales (utm_term) where utm_term like '%qz-%';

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
  join public.sales s on (
    (s.utm_term like '%qz-%' and right(s.utm_term, char_length(v.visitor) + 3) = 'qz-' || v.visitor)
    or (v.email_hash is not null and s.buyer_email is not null and private.email_hash(s.buyer_email) = v.email_hash)
  )
  where s.status = 'approved'
    and s.parent_sale_id is null
    and s.approved_at >= v.first_seen - interval '1 hour'
    and s.approved_at < v.first_seen + interval '30 days'
  group by v.quiz, v.visitor;
$$;
revoke execute on function public.quiz_vendas(text, timestamptz, timestamptz, text, text) from public, anon;
grant execute on function public.quiz_vendas(text, timestamptz, timestamptz, text, text) to authenticated;
