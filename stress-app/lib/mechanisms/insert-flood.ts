// ============================================================================
// MECANISMO 3: Insert Flood
// ----------------------------------------------------------------------------
// Cada worker ejecuta un INSERT ... SELECT con generate_series. Inserta miles
// de filas en stress_logs en una sola sentencia. Eso genera:
//   - muchos registros WAL (write-ahead log)
//   - trabajo de CPU en PostgreSQL (parseo, TOAST, índices)
//   - escrituras a disco cuando el WAL se sincroniza (synchronous_commit=on)
//
// Recursos que se observan:
//   - iostat -xz 2  (disco)
//   - docker stats  (CPU del contenedor postgres)
//   - SELECT pg_current_wal_lsn(); para ver avanzar el WAL
// ============================================================================

import type { Client } from 'pg';
import { createDedicatedClient } from '../db';
import { isAborted, remainingMs, sleep, toErrorMessage } from './shared';
import type { MechanismRunner } from './shared';

const INSERT_SQL = `
INSERT INTO stress_logs (source, payload)
SELECT
  $1::text,
  jsonb_build_object(
    'worker',   $2::int,
    'batch',    $3::bigint,
    'n',        g,
    'hash',     md5(g::text || '-' || $3::text)
  )
FROM generate_series(1, $4::int) AS g
`;

export const runInsertFlood: MechanismRunner = async ({
  params,
  signal,
  stats,
}) => {
  const batchSize = params.lote ?? 2000;
  const connections = params.conexiones ?? 4;
  const durationMs = (params.duracionSegundos ?? 60) * 1000;
  const deadline = Date.now() + durationMs;

  const clients: Client[] = [];

  try {
    const results = await Promise.allSettled(
      Array.from({ length: connections }, async (_, index) => {
        const client = createDedicatedClient(
          `stress-insert-flood-${index + 1}`,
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
      let batch = 0;

      try {
        while (!isAborted(signal) && remainingMs(deadline) > 0) {
          batch += 1;
          const startedAt = performance.now();

          try {
            const result = await client.query(INSERT_SQL, [
              'insert-flood',
              workerId,
              batch,
              batchSize,
            ]);

            const rows = result.rowCount ?? batchSize;
            // Se suman las filas insertadas como "operaciones", pero la
            // latencia registrada corresponde al lote completo.
            stats.record(performance.now() - startedAt, true, rows);
          } catch (error) {
            if (isAborted(signal)) break;
            stats.record(performance.now() - startedAt, false);
            console.error('[insert-flood]', toErrorMessage(error));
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
