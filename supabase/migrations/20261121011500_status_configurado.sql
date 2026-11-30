-- status = situação de entrega (effective_status); configured_status = o liga/desliga escolhido (status)
alter table public.campaigns add column if not exists configured_status text;
alter table public.adsets add column if not exists configured_status text;
alter table public.ads add column if not exists configured_status text;
