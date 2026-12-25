# Zuno

App pessoal (PWA) que aplica um plano financeiro. Quando o salário cai, o usuário toca em **"Recebi"**. O app divide o dinheiro (gastos, reserva, carteira e metas, do plano que a pessoa montou), mostra a divisão como checklist e dá as **"Dicas do mês"** sobre onde investir cada parte, seguindo o método do Thiago Nigro (Primo Rico). Pode virar produto no futuro: código limpo, tipado e testado.

> O app **só sugere**. Nunca move dinheiro e nunca guarda senha de banco.

## Stack

- Next.js 16 (App Router) + TypeScript `strict` (com `noUncheckedIndexedAccess`)
- Tailwind CSS 4 + shadcn/ui (base Radix), Recharts 3 (gráficos), lucide-react (ícones)
- Supabase (Postgres + Auth), Drizzle ORM com migrations versionadas em `drizzle/`
- Zod (validação), Vitest (testes)
- PWA instalável (manifest nativo do Next + service worker próprio em `public/sw.js`)
- Moeda BRL e datas pt-BR (`Intl.NumberFormat`, `date-fns` com locale `ptBR`)
- Gerenciador de pacotes: npm

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev -- --port 3100` | Servidor de desenvolvimento (a porta 3000 costuma estar ocupada nesta máquina) |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm run lint` | ESLint |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm test` / `npm run test:watch` | Vitest (motor e formatação; não precisa de banco) |
| `npm run test:db` | Integração contra o Supabase local (lê `.env.local`; cria e apaga um usuário temporário) |
| `npm run db:generate -- --name <nome>` | Gera migration a partir de `lib/db/schema.ts` |
| `npm run db:migrate` | Aplica as migrations no `DATABASE_URL` |
| `npm run db:seed` | Cria o usuário do `SEED_USER_EMAIL`, já confirmado (se não existir), e um plano vazio |
| `npm run db:studio` | Drizzle Studio |
| `npx supabase start` / `stop` / `status` | Supabase local (precisa do Docker Desktop aberto). Studio em http://127.0.0.1:54323 |

## Next.js 16: armadilhas

Esta versão difere do que costuma estar nos exemplos. Na dúvida, leia `node_modules/next/dist/docs/` (ver AGENTS.md).

- `middleware.ts` virou **`proxy.ts`** (função `proxy`).
- `error.tsx` recebe **`retry()`** (não `reset`).
- **`cacheComponents` está ligado**: quem lê cookies ou banco precisa estar sob `<Suspense>` (o `loading.tsx` faz isso nas páginas). Por isso `app/(app)/layout.tsx` não lê sessão: a autenticação fica no proxy e em cada página/action (`getCurrentPlan` → `requireUser`).
- **Partial Prefetching está ligado**: os cookies podem resolver numa pré-renderização em tempo de execução, e ler a hora (`new Date()`, `Date.now()`) depois deles dá erro. Por isso `createSupabaseServerClient` faz `await io()` logo depois de `cookies()`; leitura de hora em página vem sempre depois da sessão.
- No dev, `getDb()` recria a conexão quando o schema muda no hot reload (o Drizzle guarda as colunas de cada tabela em cache; a conexão antiga não enxergaria colunas novas).
- Recharts 3: `Cell` está depreciado; passe `fill` nos dados.
- Supabase CLI 3: config em `supabase/config.jsonc`; chaves novas (`sb_publishable_...` / `sb_secret_...`).
- Shell: não use crases dentro de `node -e "..."` no bash (vira substituição de comando). Para editar Markdown, use as ferramentas de arquivo.

## Estrutura

- `app/`: rotas (App Router). `(app)/` telas logadas (painel e `/plano`), `(setup)/comecar` (perguntas iniciais), `(auth)/` (login, cadastro, esqueci-senha, nova-senha), `auth/callback` (Google) e `auth/confirm` (links de e-mail), `manifest.ts`, ícones e `offline/`. Server Components por padrão; `"use client"` só onde há interação.
- `components/ui/`: shadcn/ui (+ `meter.tsx`, `money-input.tsx`). `components/<área>/`: componentes de domínio. `components/plan/` tem os editores de cada parte do plano, usados pelas perguntas iniciais (`components/onboarding/`) e pela tela Plano.
- `lib/engine/`: **motor de divisão e de dicas. Funções puras, sem I/O.**
- `lib/market/`: dados de mercado (BCB SGS, brapi.dev) com cache diário em `market_snapshots` (Fase 2).
- `lib/db/`: schema Drizzle, cliente, repositório do plano (`savePlanDraft` é o caminho único de escrita do plano), `ledger.ts` (saldos) e `mappers.ts` (banco → motor e banco → rascunho, puro).
- `lib/plan/`: o plano como rascunho. `draft.ts` (`PlanDraft` + `planDraftSchema`, o contrato Zod único), `form.ts` (texto digitado ⇄ rascunho), `preview.ts` (prévia com o motor), `suggestions.ts` (sugestões do método), `assistant.ts` (interface do futuro assistente de IA) e `example-plan.ts` (só para testes).
- `lib/income/`: entrada de dinheiro. `recordIncome` é o caminho único (Recebi hoje; WhatsApp/Open Finance depois); `sources.ts` tem a interface plugável de canal.
- `lib/dashboard/`: `view.ts` monta a tela a partir dos dados (puro, testável); `load.ts` busca no banco.
- `lib/actions/`: server actions (Recebi, marcar feito, desfazer entrada, plano, login).
- `drizzle/`: migrations SQL versionadas. Nunca edite uma migration já aplicada: gere outra.

## Convenções

- **Dinheiro sempre em centavos inteiros** (`Cents`, `bigint` no banco). Nunca use float para dinheiro. Formate só na borda (`formatBRL`).
- **Taxas como fração decimal**: `0.0197` = 1,97% a.m. Conversão anual→mensal: `(1 + a) ** (1/12) - 1`.
- **Motor puro**: nada de `Date.now()`, `fetch` ou banco dentro de `lib/engine/`. Datas e mês de referência entram por parâmetro. Toda regra nova chega com teste.
- **Cálculo e escolha do investimento são sempre do motor.** A IA (API do Claude) só reescreve o texto das dicas. Se ela falhar, mostra o texto do motor.
- Arredondamento: gasto em % arredonda para o centavo; a soma da divisão é **sempre igual** ao valor da entrada (a meta da vez absorve a diferença).
- Identificadores em inglês, textos de interface e comentários em pt-BR. Glossário: gasto = `expense`, renda cadastrada = `income_source`, reserva = `emergency_fund`, carteira = `portfolio`, meta = `goal`, entrada (renda) = `income`, divisão = `allocation`, financiamento = `loan`, amortização = `amortization`.
- Entradas de formulário e server actions validadas com Zod.
- Saldos são **derivados** das transferências (`allocations`): "committed" = pendente + feito (usado pelo motor, para não dividir o mesmo dinheiro duas vezes); "done" = só feito (o que a tela mostra como juntado).
- **Não existe plano padrão.** Cada pessoa monta o seu nas perguntas iniciais (`/comecar`; quem não respondeu é levado para lá por `getConfiguredPlan`) e muda tudo em `/plano`. Toda escrita do plano passa por `savePlanDraft(PlanDraft)`, que valida de novo e grava numa transação.
- Rendas, gastos e metas removidos são **arquivados** (`archived_at`), nunca apagados: o histórico guarda o nome da época em `allocations.label`. Meta com dinheiro do app e não concluída não pode ser removida, nem mudar de tipo.
- Mês de referência: a partir de `plans.month_turn_day` (padrão 25; as perguntas iniciais calculam pelo dia do salário), a entrada conta para o mês seguinte. O formulário deixa trocar.
- TypeScript sem `any`. Prefira tipos de união discriminada a flags booleanas.
- Segredos só em `.env.local`. Toda variável nova vai documentada no `.env.example`.
- **Pergunte antes de adicionar dependências** fora da stack acima.
- WhatsApp só pela **Cloud API oficial da Meta**. Nada de bibliotecas não oficiais (risco de banimento do número).
- Git: commits, merges e PRs **sem coautoria nem atribuição** (sem `Co-authored-by`, sem "Generated with Claude Code"). Commit e push só quando o usuário pedir.

## Fluxo de trabalho

O projeto é feito em fases (1: motor + Recebi + dashboard; 1.5: plano editável e perguntas iniciais; 2: dicas do mês; 3: acompanhamento; 4: WhatsApp). Implemente **uma fase por vez**. Ordem dentro da fase: motor com testes → banco → interface. Ao fim de cada fase, resuma o que foi criado, como rodar e como testar, e **pare** até o usuário pedir a próxima.

## Regras do plano (motor de divisão)

Os valores são de cada pessoa (perguntas iniciais e tela Plano). As regras:

1. **Cascata por prioridade com cotas mensais.** Cada entrada de salário passa pelas regras em ordem: gastos (na ordem da lista) → reserva → carteira → metas (o restante). Cotas fixas já preenchidas no mês por outra entrada não recebem de novo.
2. **Gastos**: valor fixo por mês (cota mensal, só no salário) ou **% de cada entrada**, que vale também para renda extra. O dízimo é um gasto comum (ex.: 10%); nem todo plano tem.
3. **Renda extra**: primeiro os gastos em %, e o restante vai todo para a meta da vez.
4. **Metas uma de cada vez, em ordem.** A sobra de uma meta concluída passa para a próxima no mesmo mês. Sem metas restantes, o restante vai para a carteira.
5. **Reserva de emergência**: meta opcionalmente maior depois que o financiamento começa (com parcela todo mês). Sugestão: 6 meses de gastos. Com a reserva cheia, a cota dela vai para a meta da vez.
6. **Carteira de longo prazo**: 4 partes de 25% (sugestão editável: Caixa: Tesouro Selic; FIIs: XFIX11; Ações: BOVA11; Exterior: IVVB11). O aporte do mês vai inteiro para a parte mais abaixo dos 25%. Em empate, vale o rodízio Caixa → FIIs → Ações → Exterior. Se o lote mínimo custar mais que o disponível, acumula para o mês seguinte na mesma parte. **Opção "Dividir entre as 4"** (`plans.portfolio_mode = split`; padrão é o método, `rebalance`): cada parte recebe a sua % do aporte todo mês e vira um item próprio no checklist ("Carteira · Caixa"...). Cada parte guarda o que juntou (`carryBySlot`); a que não paga um lote fica juntando até dar.
7. **Financiamento** (meta de quitação, um por plano): com o financiamento ativo, a parte das metas paga parcela + custos do que foi financiado, e o restante vai para amortização com **redução de prazo**. Antes de ativo, a meta guarda dinheiro para amortizar.
8. Promoção ou aumento só entram quando o usuário cadastrar.
9. **Assistente de IA (futuro)**: implementa `PlanAssistant` (`lib/plan/assistant.ts`) e só **propõe** um `PlanDraft`. A proposta passa por `planDraftSchema` → `previewPlan` (a pessoa vê antes) → `savePlanDraft` quando ela confirma. Nunca grava direto. Hoje `getPlanAssistant()` devolve `null`.

## Método Primo Rico (base das "Dicas do mês")

Três pilares do livro *Do Mil ao Milhão*: **gastar bem, investir melhor e ganhar mais**. Regras, aplicadas em ordem:

1. **Reserva primeiro**: enquanto a reserva não bate a meta, ela tem prioridade. Lugar dela: Tesouro Selic ou CDB com liquidez diária ≥ 100% do CDI, em banco coberto pelo FGC.
2. **Dinheiro com data não vai para a bolsa**: metas com prazo ficam em renda fixa. Liquidez diária se o prazo for menor que 9 meses. LCI/LCA (isentas de IR) só se o vencimento cair antes da data da meta.
3. **Dívida cara antes de investir**: financiamento ativo com taxa maior que o rendimento líquido da renda fixa → amortizar (redução de prazo) em vez de investir a sobra.
4. **Carteira em 4 partes iguais**: aporte na parte mais abaixo dos 25% (rebalancear pelo aporte, sem vender). Aportes pequenos seguem o rodízio.
5. **Caixa para oportunidades**: parte de renda variável que caiu mais de 10% em 30 dias recebe o aporte do mês, **desde que a reserva esteja completa**.
6. **Longo prazo e disciplina**: nunca sugerir vender por queda, day trade, cripto especulativa ou ativos fora do plano. Aporte todo mês, no mesmo dia.
7. **Gastar bem e ganhar mais**: lazer estourado no mês anterior gera um aviso sem julgamento. Renda extra: lembrar que ela acelera a meta da vez.

Toda dica traz: destino, produto sugerido, valor, regra aplicada (tag) e um porquê de uma frase. Rodapé fixo: *"Sugestões automáticas baseadas no seu plano. Não é recomendação de investimento."*

## Design

Dark e clean, mobile-first (uma coluna em 375px; grid de 2 a 3 colunas no desktop).

- Fundo `#0B0B0F`, cards `#15151C` com borda `#25252E` e raio 16px
- Texto principal `#EDEDF2`, secundário `#8B8B99`
- Destaque único verde-água `#2DD4BF` para progresso e valores positivos. Vermelho só para alertas.
- Partes da carteira: rampa ordinal de um só tom (`--chart-1..4` em `globals.css`), validada com o script da skill de dataviz. Barras de progresso usam o componente `Meter` (trilho no mesmo tom).
- Fonte Inter. Números com `tabular-nums`.
- Todo bloco de dados tem estado vazio, carregando (skeleton) e erro, com mensagem clara.
