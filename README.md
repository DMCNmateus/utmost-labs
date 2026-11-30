# UTMs Labs

Painel de tráfego pago que cruza **o gasto dos anúncios do Meta** com **as vendas reais do gateway** (Hotmart e CartPanda), no mesmo período e fuso.

- **Dashboard:** faturamento bruto e líquido, gasto, imposto Meta, lucro, ROAS, ROI, CPA, vendas por hora, upsells e o funil do clique até a venda.
- **Campanhas:** abas Campanha → Conjunto → Anúncio, como no Gerenciador, com colunas escolhidas por você, métricas personalizadas, totais e o botão de ligar/pausar no Meta (com confirmação e histórico).
- **Vendas:** cada venda com a origem (campanha, conjunto e anúncio), bump e upsell ligados à venda principal.
- **Rastreio:** um script (`/t.js`) que guarda as UTMs e o anúncio de origem e passa adiante até o checkout.
- **Creative Hub e Quizzes:** levas de criativos, assertividade, campeões e o funil de cada quiz.

Cada pessoa sobe a própria cópia, com o próprio banco: nenhum dado é compartilhado entre instalações.

**Feito com:** Next.js 16, React 19, Tailwind, Supabase (Postgres, login por link mágico, Vault e agendamento) e Vercel.

---

## O que você precisa

- Conta no [Supabase](https://supabase.com) (o plano grátis serve)
- Conta na [Vercel](https://vercel.com) (o plano grátis serve)
- Node.js 22 ou mais novo e o [Supabase CLI](https://supabase.com/docs/guides/cli)
- Acesso de administrador ao Business Manager do Meta
- Conta na Hotmart e/ou na CartPanda

## Instalação

### 1. Baixe o código

```bash
git clone https://github.com/DMCNmateus/utmost-labs.git
cd utmost-labs
npm install
cp .env.example .env.local
```

### 2. Crie o banco no Supabase

1. Crie um projeto novo no Supabase.
2. Em **Project Settings → API**, copie a URL, a chave *publishable* e a chave *secret* para o `.env.local`.
3. Ligue o projeto e rode as migrações (elas criam as tabelas, as regras de acesso e o agendamento):

```bash
npx supabase login
npx supabase link --project-ref SEU_PROJECT_REF
npx supabase db push
```

4. No **SQL Editor** do Supabase, libere o seu e-mail para entrar no painel:

```sql
insert into public.allowed_emails (email) values ('voce@exemplo.com');
```

Use o mesmo e-mail na variável `ALLOWED_EMAILS`.

### 3. Token do Meta

1. No Business Manager, vá em **Configurações do negócio → Usuários do sistema** e crie um usuário do sistema.
2. Dê acesso às contas de anúncio que o painel vai acompanhar.
3. Gere um token com a permissão `ads_read` e coloque em `META_ACCESS_TOKEN`.
4. *(Opcional)* Para ligar e pausar pelo painel, gere outro token com `ads_management` e coloque em `META_WRITE_TOKEN`.

### 4. Coloque no ar na Vercel

1. Importe o repositório na Vercel (ou rode `npx vercel` na pasta).
2. Em **Settings → Environment Variables**, cadastre as mesmas variáveis do `.env.local`.
3. Faça o deploy e anote o endereço, por exemplo `https://meu-painel.vercel.app`.

### 5. Ligue o login e a sincronização

1. No Supabase, em **Authentication → URL Configuration**:
   - **Site URL:** o endereço do painel
   - **Redirect URLs:** `https://meu-painel.vercel.app/auth/callback` e `https://meu-painel.vercel.app/auth/confirm`
2. No **SQL Editor**, grave o endereço do painel. O Supabase chama o painel a cada 15 minutos para puxar os dados do Meta:

```sql
select vault.create_secret('https://meu-painel.vercel.app', 'app_url');
```

### 6. Conecte os gateways

Entre no painel e abra **Conectar**. Lá estão as URLs prontas para copiar.

- **Hotmart:** em *Ferramentas → Webhook*, cadastre `https://meu-painel.vercel.app/api/webhooks/hotmart` (versão 2.0.0) com os eventos de compra. Copie o *hottok* da sua conta para `HOTMART_HOTTOK`.
- **CartPanda:** cadastre `https://meu-painel.vercel.app/api/webhooks/cartpanda?key=SUA_CHAVE`, usando a mesma chave de `CARTPANDA_WEBHOOK_KEY`.

Depois de mudar uma variável na Vercel, faça um novo deploy para ela valer.

### 7. Escolha as contas e instale o rastreio

1. Em **Conectar**, clique em sincronizar e marque as contas de anúncio que o painel deve acompanhar.
2. Coloque o script em todas as páginas do funil (antes de `</head>`):

```html
<script src="https://meu-painel.vercel.app/t.js" async></script>
```

3. Nos anúncios do Meta, use estes parâmetros de URL para o painel saber de qual anúncio veio cada venda:

```
utm_source=fb&utm_medium={{adset.id}}&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{placement}}
```

## Rodar no seu computador

```bash
npm run dev
```

Abra `http://localhost:3000`. Para ver o painel com dados inventados, sem configurar nada, coloque `DEV_AUTH_BYPASS=1` no `.env.local` e abra `http://localhost:3000/?exemplo=1`.

## Configurações que mudam o lucro

- **Fuso horário** e **moeda** (real ou dólar, pela cotação PTAX do dia): nos filtros, no topo de cada tela.
- **Impostos e custo por venda:** na tabela `settings` do Supabase. O padrão é 12,15% de imposto sobre o gasto com anúncios (o imposto do Meta no Brasil), 0% sobre o faturamento e nenhum custo por venda. Para mudar, no SQL Editor:

```sql
update public.settings
set ad_tax_pct = 12.15,      -- imposto sobre o gasto com anúncios (%)
    revenue_tax_pct = 0,     -- imposto sobre o faturamento (%)
    cost_per_sale = 0        -- custo fixo por venda, na moeda do painel
where id = 1;
```

## Licença

[MIT](LICENSE): use, modifique e distribua à vontade.
