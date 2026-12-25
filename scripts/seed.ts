/**
 * Seed: cria o usuário (se ainda não existir) e um plano vazio. Não há plano padrão: no
 * primeiro acesso, o app leva para as perguntas iniciais (/comecar).
 * Uso: npm run db:seed  (lê .env.local)
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getDb } from '../lib/db/client';
import { getOrCreatePlan } from '../lib/db/plan-repository';

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} não configurada no .env.local (veja .env.example)`);
  return value;
}

async function findUserId(admin: Pick<SupabaseClient, 'auth'>, email: string): Promise<string | null> {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email.toLowerCase());
    if (user) return user.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function main() {
  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  const secretKey = requireEnv('SUPABASE_SECRET_KEY');
  const email = requireEnv('SEED_USER_EMAIL');

  const admin = createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false } });

  let userId = await findUserId(admin, email);
  if (userId) {
    console.log(`Usuário ${email} já existe.`);
  } else {
    const password = requireEnv('SEED_USER_PASSWORD');
    if (password.length < 8) throw new Error('SEED_USER_PASSWORD precisa de pelo menos 8 caracteres');
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw error ?? new Error('Falha ao criar o usuário');
    userId = data.user.id;
    console.log(`Usuário ${email} criado.`);
  }

  const plan = await getOrCreatePlan(getDb(), userId);
  console.log(
    plan.onboardedAt
      ? 'Plano já configurado.'
      : 'Plano vazio criado. Entre no app e responda as perguntas iniciais para configurá-lo.',
  );
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error('Seed falhou:', error instanceof Error ? error.message : error);
    process.exit(1);
  });
