// ============================================================================
// MECANISMO 4: Lock Contention
// ----------------------------------------------------------------------------
// Varias transacciones compiten por las mismas filas de products.
//
//   BEGIN;
//   SELECT id FROM products WHERE id = $1 FOR UPDATE;  -- lock exclusivo
//   UPDATE products SET stock = stock + 1 WHERE id = $1;
//   SELECT pg_sleep(retencion);                        -- retiene el lock
//   COMMIT;                                            -- libera el lock
//
// Mientras una transacción duerme con el lock tomado, las demás quedan en
// espera. Eso produce:
//   - pg_locks con granted = false
//   - pg_stat_activity con wait_event_type = 'Lock'
//   - conexiones "idle in transaction" (la que ya hizo COMMIT y espera turno
//     también aparece según el momento exacto del muestreo)
// ============================================================================

import type { Client } from 'pg';
import { createDedicatedClient, query } from '../db';
import { isAborted, remainingMs, sleep, toErrorMessage } from './shared';
import type { MechanismRunner } from './shared';

/** Filas "calientes" que todos los workers intentan bloquear. */
const HOT_ROWS = 3;

export const runLockContention: MechanismRunner = async ({
  params,
  signal,
  stats,
}) => {
  const transactions = params.transacciones ?? 4;
  const holdMs = params.retencionMs ?? 1500;
  const durationMs = (params.duracionSegundos ?? 60) * 1000;
  const deadline = Date.now() + durationMs;

  // Preflight: si no se ejecutó /api/setup no existen las filas objetivo.
  const preflight = await query<{ total: number }>(
    'SELECT count(*)::int AS total FROM products WHERE id BETWEEN 1 AND 3',
  );

  if ((preflight.rows[0]?.total ?? 0) < HOT_ROWS) {
    throw new Error(
      'No existen las filas 1..3 de products. Ejecuta POST /api/setup antes ' +
        'de iniciar Lock Contention.',
    );
  }

  const clients: Client[] = [];

  try {
    const results = await Promise.allSettled(
      Array.from({ length: transactions }, async (_, index) => {
        const client = createDedicatedClient(
          `stress-lock-contention-${index + 1}`,
        );
        await client.connect();
        return client;
      }),
    );

    const connectionError = results.find(
      (result) => result.status === 'rejected',
    );

    for (const result of results) {
      if (result.status === 'fulfilled') clients.push(result.value);
    }

    if (clients.length === 0) {
      const detail =
        connectionError?.status === 'rejected'
          ? toErrorMessage(connectionError.reason)
          : 'sin detalle';
      throw new Error(`No se pudo conectar a PostgreSQL: ${detail}`);
    }

    const worker = async (client: Client, workerId: number): Promise<void> => {
      stats.workerStarted();
      const targetRow = 1 + (workerId % HOT_ROWS);

      try {
        while (!isAborted(signal) && remainingMs(deadline) > 0) {
          const startedAt = performance.now();

          try {
            await client.query('BEGIN');

            // Bloquea la fila. Si otro worker la tiene, esta consulta espera.
            await client.query(
              'SELECT id FROM products WHERE id = $1 FOR UPDATE',
              [targetRow],
            );

            await client.query(
              'UPDATE products SET stock = stock + 1 WHERE id = $1',
              [targetRow],
            );

            // El lock se retiene durante la pausa (dentro de la transacción).
            await client.query('SELECT pg_sleep($1::float8)', [
              holdMs / 1000,
            ]);

            await client.query('COMMIT');
            stats.record(performance.now() - startedAt, true);
          } catch (error) {
            // La transacción pudo quedar abierta: se intenta revertir.
            try {
              await client.query('ROLLBACK');
            } catch {
              // Si el cliente ya no responde, se ignora.
            }

            if (isAborted(signal)) break;

            stats.record(performance.now() - startedAt, false);
            console.error('[lock-contention]', toErrorMessage(error));
            await sleep(250, signal);
          }
        }
      } finally {
        stats.workerFinished();
      }
    };

    await Promise.allSettled(
      clients.map((client, index) => worker(client, index + 1)),
    );
  } finally {
    await Promise.allSettled(clients.map((client) => client.end()));
  }
};
