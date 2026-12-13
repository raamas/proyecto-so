// ============================================================================
// MECANISMO 2: Query Flood
// ----------------------------------------------------------------------------
// Abre N conexiones dedicadas (no usa el Pool del dashboard) y ejecuta en
// bucle una consulta analítica pesada:
//   - JOIN de orders, customers, order_items y products
//   - GROUP BY por ciudad y categoría
//   - agregaciones (sum, avg, count)
//   - ORDER BY sobre las agregaciones
//   - generate_series para añadir trabajo de CPU
//
// Recursos que se observan:
//   - CPU de PostgreSQL (htop dentro del contenedor o docker stats)
//   - conexiones activas en pg_stat_activity
//   - consultas largas en el dashboard
// ============================================================================

import type { Client } from 'pg';
import { createDedicatedClient } from '../db';
import { isAborted, remainingMs, sleep, toErrorMessage } from './shared';
import type { MechanismRunner } from './shared';

/**
 * Consulta deliberadamente costosa. Se mantiene por debajo de 30 s para que
 * statement_timeout no la corte con la configuración por defecto.
 * Los índices de orders(customer_id, created_at) y order_items(order_id)
 * permiten el join, pero la agregación sigue consumiendo CPU.
 */
export const HEAVY_QUERY = `
WITH base AS (
  SELECT
    o.id            AS order_id,
    o.total         AS order_total,
    o.created_at    AS order_created_at,
    c.city          AS city,
    oi.quantity     AS quantity,
    p.category      AS category,
    p.price         AS unit_price
  FROM orders o
  JOIN customers c   ON c.id = o.customer_id
  JOIN order_items oi ON oi.order_id = o.id
  JOIN products p    ON p.id = oi.product_id
  WHERE o.created_at >= now() - interval '730 days'
)
SELECT
  b.city,
  b.category,
  count(*)::bigint                    AS lineas,
  sum(b.order_total)::numeric(14,2)   AS ventas,
  avg(b.unit_price * b.quantity)::numeric(14,2) AS ticket_promedio,
  max(b.order_created_at)             AS ultimo_pedido,
  (
    SELECT count(*)
      FROM generate_series(1, 5000) g
     WHERE g % (1 + length(b.city)) = 0
  ) AS ruido_cpu
FROM base b
GROUP BY b.city, b.category
ORDER BY ventas DESC, lineas DESC
LIMIT 25
`;

export const runQueryFlood: MechanismRunner = async ({
  params,
  signal,
  stats,
}) => {
  const connections = params.conexiones ?? 4;
  const durationMs = (params.duracionSegundos ?? 60) * 1000;
  const deadline = Date.now() + durationMs;

  // ------------------------- Conectar los clientes ------------------------
  const clients: Client[] = [];

  try {
    const results = await Promise.allSettled(
      Array.from({ length: connections }, async (_, index) => {
        const client = createDedicatedClient(
          `stress-query-flood-${index + 1}`,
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

    if (connectionError && connectionError.status === 'rejected') {
      console.warn(
        '[query-flood] algunas conexiones fallaron:',
        toErrorMessage(connectionError.reason),
      );
    }

    // --------------------------- Bucle de carga ---------------------------
    const worker = async (client: Client): Promise<void> => {
      stats.workerStarted();
      try {
        while (!isAborted(signal) && remainingMs(deadline) > 0) {
          const startedAt = performance.now();
          try {
            await client.query(HEAVY_QUERY);
            stats.record(performance.now() - startedAt, true);
          } catch (error) {
            if (isAborted(signal)) break;
            stats.record(performance.now() - startedAt, false);
            console.error('[query-flood]', toErrorMessage(error));
            // Si la consulta falla rápido, se evita un bucle infinito de error.
            await sleep(250, signal);
          }
        }
      } finally {
        stats.workerFinished();
      }
    };

    await Promise.allSettled(clients.map((client) => worker(client)));
  } finally {
    // Cerrar SIEMPRE las conexiones, incluso si el usuario detuvo el flujo.
    await Promise.allSettled(clients.map((client) => client.end()));
  }
};
