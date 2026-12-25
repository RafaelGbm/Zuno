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
npm run db:seed                 # opcional: cria um usuário já confirmado (SEED_USER_EMAIL + SEED_USER_PASSWORD)
npm run dev -- --port 3100
```

Abra http://localhost:3100 e crie uma conta em "Criar conta" (o e-mail de confirmação cai no Mailpit: http://127.0.0.1:54324), ou entre com o `SEED_USER_EMAIL` e a `SEED_USER_PASSWORD` do `.env.local`. O primeiro acesso abre as perguntas iniciais (`/comecar`).
Qualquer pessoa cria conta em /cadastro e confirma pelo e-mail. Cada conta tem o próprio plano; uma conta nunca enxerga os dados de outra.

No celular (mesma rede Wi-Fi), use o endereço "Network" que o `npm run dev` mostra. Para instalar como app, o PWA precisa de HTTPS: use o deploy na nuvem.

## Supabase na nuvem

1. Crie um projeto em supabase.com. Em **Authentication**:
   - **Sign In / Providers**: deixe "Allow new users to sign up" e "Confirm email" ligados.
   - **URL Configuration**: Site URL = endereço do app (ex.: `https://zuno.vercel.app`) e, em Redirect URLs, `https://zuno.vercel.app/**`.
   - **Emails**: cole os modelos de `supabase/templates/` (confirmação e redefinição de senha), com os mesmos assuntos do `supabase/config.jsonc`.
   - **SMTP**: o envio grátis do Supabase só entrega para membros do seu time no Supabase. Para outras pessoas receberem os e-mails, configure um SMTP próprio (ex.: Resend com um domínio seu).
2. Preencha o `.env.local` (ou as variáveis da Vercel) com:
   - `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Project Settings → API Keys)
   - `SUPABASE_SECRET_KEY` (excluir conta e seed)
   - `DATABASE_URL`: connection string do **pooler em modo transação** (porta 6543)
   - `SEED_USER_EMAIL` e `SEED_USER_PASSWORD` (opcionais)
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
