# Zuno

App pessoal (PWA) que diz para onde vai cada real e onde investir no mês. Quando o salário cai, você toca em **Recebi**: o app divide o dinheiro (gastos, reserva, carteira, metas) e mostra a divisão como checklist.

Não há plano pronto: no primeiro acesso, algumas perguntas (rendas, gastos, reserva, carteira e metas) montam o seu. Depois, tudo muda na tela **Plano**: valores, datas, ordem das metas, novos gastos.

> O app só sugere. Nunca move dinheiro nem guarda senha de banco.

Stack: Next.js 16 (App Router) · TypeScript strict · Tailwind 4 + shadcn/ui · Recharts · Supabase (Postgres + Auth) · Drizzle ORM · Zod · Vitest.

## Rodar localmente

Pré-requisitos: Node 24+, Docker Desktop aberto.

```bash
npm install
npx supabase start              # primeira vez baixa as imagens (alguns minutos)
cp .env.example .env.local      # preencha com os valores de `npx supabase status`
npm run db:migrate              # cria as tabelas
npm run db:seed                 # cria seu usuário (ALLOWED_EMAIL + SEED_USER_PASSWORD)
npm run dev -- --port 3100
```

Abra http://localhost:3100 e entre com o `ALLOWED_EMAIL` e a `SEED_USER_PASSWORD` do `.env.local`. O primeiro acesso abre as perguntas iniciais (`/comecar`).
Não há tela de cadastro: o app é de um usuário só, e o cadastro público fica desligado no Supabase.

No celular (mesma rede Wi-Fi), use o endereço "Network" que o `npm run dev` mostra. Para instalar como app, o PWA precisa de HTTPS: use o deploy na nuvem.

## Supabase na nuvem

1. Crie um projeto em supabase.com. Em **Authentication → Sign In / Providers**, desligue "Allow new users to sign up".
2. Preencha o `.env.local` (ou as variáveis da Vercel) com:
   - `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Project Settings → API Keys)
   - `SUPABASE_SECRET_KEY` (só para o seed)
   - `DATABASE_URL`: connection string do **pooler em modo transação** (porta 6543)
   - `ALLOWED_EMAIL` e `SEED_USER_PASSWORD`
3. `npm run db:migrate` e `npm run db:seed`.

## Testes

```bash
npm test          # motor de divisão, metas, financiamento, carteira, plano e formatação (sem banco)
npm run test:db   # fluxo completo no Postgres local (cria e apaga um usuário temporário)
npm run typecheck
npm run lint
```

## Estrutura

```
app/                 rotas: (app)/ painel e plano · (setup)/comecar · (auth)/login · manifest e ícones do PWA
components/          dashboard/, receive/ (Recebi), plan/ (editores), onboarding/ (perguntas), ui/ (shadcn)
lib/engine/          motor puro: allocate, projectGoal, simulateLoan, nextPortfolioSlot
lib/plan/            rascunho do plano (contrato Zod), formulário, prévia e sugestões
lib/db/              schema Drizzle, repositório do plano (savePlanDraft), saldos (ledger)
lib/income/          recordIncome: caminho único de entrada de dinheiro
lib/dashboard/       visão do dashboard (pura) + carregamento
lib/actions/         server actions
drizzle/             migrations SQL versionadas
supabase/            config do Supabase local
```

Mais detalhes (convenções, regras do plano, método) no [CLAUDE.md](CLAUDE.md).
