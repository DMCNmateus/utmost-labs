-- Tabela de taxas por gateway, usada quando o gateway não manda a taxa no evento
-- e pra descontar a taxa de checkout que é cobrada fora do repasse.
alter table public.settings
  add column if not exists gateway_fees jsonb not null default '{
    "cartpanda": {
      "checkout_pct": 2.5,
      "card_br_pct": 4.99,
      "card_intl_pct": 9.9,
      "intl_fixed_brl": 1.5,
      "boleto_fixed_brl": 3.5,
      "pix_pct": 0.99
    }
  }'::jsonb;
