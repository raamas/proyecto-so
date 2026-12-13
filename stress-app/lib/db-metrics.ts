// ============================================================================
// Métricas de PostgreSQL obtenidas de pg_stat_activity y pg_locks.
// ----------------------------------------------------------------------------
// Se agrupan las conexiones por estado para que el dashboard muestre:
//   active, idle, idle in transaction, idle in transaction (aborted)
// También se cuentan los locks NO concedidos (granted = false), que son los
// que aparecen cuando el Lock Contention está activo.
// ============================================================================

import { query } from './db';
import type {
  ConnectionsByState,
  DbMetricsPayload,
  TopQuery,
} from './types';

type StateRow = {
  state: string | null;
  count: number;
};

type LockRow = {
  waiting: number;
};

type TopQueryRow = {
  pid: number;
  state: string;
  waitEventType: string | null;
  waitEvent: string | null;
  seconds: number | null;
  query: string;
};

export async function collectDbMetrics(): Promise<DbMetricsPayload> {
  const startedAt = performance.now();

  const [states, locks, topQueries] = await Promise.all([
    query<StateRow>(
      `SELECT state, count(*)::int AS count
         FROM pg_stat_activity
        WHERE datname = current_database()
        GROUP BY state`,
    ),
    query<LockRow>(
      `SELECT count(*)::int AS waiting
         FROM pg_locks
        WHERE NOT granted`,
    ),
    query<TopQueryRow>(
      `SELECT pid,
              state,
              wait_event_type AS "waitEventType",
              wait_event      AS "waitEvent",
              COALESCE(EXTRACT(EPOCH FROM (now() - query_start)), 0)::float8
                              AS seconds,
              LEFT(regexp_replace(query, '\\s+', ' ', 'g'), 300) AS query
         FROM pg_stat_activity
        WHERE datname = current_database()
          AND state = 'active'
          AND query_start IS NOT NULL
          AND pid <> pg_backend_pid()
        ORDER BY seconds DESC
        LIMIT 10`,
    ),
  ]);

  const byState: ConnectionsByState = {
    active: 0,
    idle: 0,
    idleInTransaction: 0,
    idleInTransactionAborted: 0,
    other: 0,
  };

  let totalConnections = 0;

  for (const row of states.rows) {
    totalConnections += row.count;
    switch (row.state) {
      case 'active':
        byState.active += row.count;
        break;
      case 'idle':
        byState.idle += row.count;
        break;
      case 'idle in transaction':
        byState.idleInTransaction += row.count;
        break;
      case 'idle in transaction (aborted)':
        byState.idleInTransactionAborted += row.count;
        break;
      default:
        byState.other += row.count;
        break;
    }
  }

  const top: TopQuery[] = topQueries.rows.map((row) => ({
    pid: row.pid,
    state: row.state,
    waitEventType: row.waitEventType,
    waitEvent: row.waitEvent,
    seconds: Math.round((row.seconds ?? 0) * 100) / 100,
    query: row.query,
  }));

  return {
    totalConnections,
    byState,
    waitingLocks: locks.rows[0]?.waiting ?? 0,
    topQueries: top,
    queryLatencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
  };
}
