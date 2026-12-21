import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL não configurada. Copie .env.example para .env.local e preencha.');
  }
  // prepare: false é exigido pelo pooler do Supabase em modo transação.
  const client = postgres(url, { prepare: false, max: 5 });
  return { client, db: drizzle(client, { schema, casing: 'snake_case' }) };
}

export type Db = ReturnType<typeof createDb>['db'];
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Conexão ou transação: as queries aceitam os dois. */
export type DbOrTx = Db | Tx;

type DbInstance = ReturnType<typeof createDb> & { schema: typeof schema };

const globalForDb = globalThis as unknown as { zuno?: DbInstance };

/**
 * Conexão única por processo (reaproveitada no hot reload do dev). Criada só no primeiro uso.
 * Se o hot reload trouxer um schema novo, recria: o Drizzle guarda os nomes das colunas em
 * cache, e a conexão antiga não enxergaria as colunas novas.
 */
export function getDb(): Db {
  let instance = globalForDb.zuno;
  if (instance?.schema !== schema) {
    if (instance) void instance.client.end({ timeout: 5 });
    instance = { ...createDb(), schema };
    globalForDb.zuno = instance;
  }
  return instance.db;
}

/** Fecha a conexão (scripts e testes). */
export async function closeDb(): Promise<void> {
  await globalForDb.zuno?.client.end();
  globalForDb.zuno = undefined;
}
