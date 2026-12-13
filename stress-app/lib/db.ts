// ============================================================================
// Acceso a PostgreSQL con el driver nativo "pg".
// ----------------------------------------------------------------------------
// - getPool(): Pool compartido (máximo 20 conexiones por defecto).
// - query():    atajo tipado para el Pool.
// - withClient(): toma una conexión del Pool y garantiza release().
// - createDedicatedClient(): conexión independiente para los mecanismos de
//   estrés. Así el Query Flood no agota el Pool que usa el dashboard.
// ============================================================================

import {
  Client,
  Pool,
  type ClientConfig,
  type PoolClient,
  type QueryResult,
  type QueryResultRow,
} from 'pg';

const DEFAULT_DATABASE_URL =
  'postgres://stressuser:stresspass@postgres:5432/stressdb';

// En desarrollo Next.js recarga los módulos (HMR). Guardar el Pool en
// globalThis evita crear un Pool nuevo en cada recarga.
const globalForDb = globalThis as unknown as {
  __stressPool?: Pool;
};

export function connectionString(): string {
  return process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
}

export function getPool(): Pool {
  if (!globalForDb.__stressPool) {
    const configuredMax = Number(process.env.PG_POOL_MAX ?? 20);
    const poolMax =
      Number.isFinite(configuredMax) && configuredMax > 0
        ? Math.floor(configuredMax)
        : 20;

    const pool = new Pool({
      connectionString: connectionString(),
      max: poolMax,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      application_name: 'stress-app',
    });

    pool.on('error', (error) => {
      // Un cliente inactivo puede fallar (p. ej. si reinician postgres).
      // No se debe dejar que el error tumbe el proceso.
      console.error('[db] error en cliente inactivo del pool:', error.message);
    });

    globalForDb.__stressPool = pool;
  }

  return globalForDb.__stressPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, values);
}

export async function withClient<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

/**
 * Crea una conexión dedicada (fuera del Pool) para un worker de estrés.
 * query_timeout y statement_timeout evitan que una consulta quede colgada
 * para siempre si el usuario pulsa "Detener".
 */
export function createDedicatedClient(applicationName: string): Client {
  const config: ClientConfig = {
    connectionString: connectionString(),
    application_name: applicationName,
    connectionTimeoutMillis: 5_000,
    query_timeout: 30_000,
    statement_timeout: 30_000,
    keepAlive: true,
  };
  return new Client(config);
}
