-- Criativo de cada anúncio (pra mostrar a miniatura e abrir a pré-visualização do Meta).
-- A miniatura do Meta é um endereço temporário: é renovada a cada sincronização.
alter table public.ads
  add column if not exists creative_id text,
  add column if not exists thumbnail_url text,
  add column if not exists image_url text,
  add column if not exists video_id text,
  add column if not exists creative_title text,
  add column if not exists creative_body text,
  add column if not exists story_id text;
