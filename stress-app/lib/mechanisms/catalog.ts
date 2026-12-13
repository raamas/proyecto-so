// ============================================================================
// Catálogo de mecanismos: metadatos y parámetros.
// Es intencionalmente "puro" (sin imports de Node/pg) para que lo pueda
// importar tanto el servidor como el dashboard del navegador.
// ============================================================================

import type {
  MechanismCatalogEntry,
  MechanismName,
  MechanismParamSpec,
} from '../types';

/** Límites globales de seguridad. También se aplican por parámetro. */
export const SAFETY_LIMITS = {
  maxDurationSeconds: 600,
  maxConcurrency: 100,
  maxDbConnections: 50,
  maxInsertBatch: 10_000,
  maxHoldMs: 10_000,
  maxHeavyIterations: 600_000,
} as const;

function param(
  key: string,
  label: string,
  defaultValue: number,
  min: number,
  max: number,
  step: number,
  unit: string,
): MechanismParamSpec {
  return { key, label, defaultValue, min, max, step, unit };
}

export const MECHANISMS: Record<MechanismName, MechanismCatalogEntry> = {
  'http-flood': {
    name: 'http-flood',
    label: 'HTTP Flood',
    shortDescription:
      'Genera peticiones concurrentes contra un endpoint que consume CPU.',
    description:
      'Un generador interno lanza N peticiones concurrentes contra /api/heavy. ' +
      'Ese endpoint ejecuta PBKDF2-SHA256 (derivación de claves) para consumir ' +
      'CPU del proceso Next.js. Sirve para observar cómo un contenedor con ' +
      'límite de CPU empieza a encolar trabajo y cómo sube la latencia.',
    resource: 'CPU del contenedor stress-app y red local',
    tool: 'htop, docker stats, top -H -p <pid>',
    params: [
      param('concurrencia', 'Concurrencia', 10, 1, 100, 1, 'peticiones'),
      param('duracionSegundos', 'Duración', 60, 5, 600, 5, 'segundos'),
    ],
  },

  'query-flood': {
    name: 'query-flood',
    label: 'Query Flood',
    shortDescription:
      'Consultas concurrentes con JOINs, GROUP BY, ORDER BY y generate_series.',
    description:
      'Abre varias conexiones dedicadas a PostgreSQL y ejecuta en bucle una ' +
      'consulta analítica pesada sobre 500.000 pedidos y 1.000.000 de líneas. ' +
      'Cada consulta hace JOIN de cuatro tablas, agrega, ordena y usa ' +
      'generate_series para añadir trabajo de CPU al motor.',
    resource: 'CPU y RAM de PostgreSQL',
    tool: 'pg_stat_activity, htop, docker stats',
    params: [
      param('conexiones', 'Conexiones', 4, 1, 50, 1, 'conexiones'),
      param('duracionSegundos', 'Duración', 60, 5, 600, 5, 'segundos'),
    ],
  },

  'insert-flood': {
    name: 'insert-flood',
    label: 'Insert Flood',
    shortDescription:
      'Inserciones por lotes en una tabla de logs para generar WAL y disco.',
    description:
      'Cada worker ejecuta INSERT ... SELECT con generate_series para insertar ' +
      'miles de filas por operación. Al ser inserciones reales, PostgreSQL ' +
      'escribe en el WAL y eventualmente fuerza escrituras a disco. Es el ' +
      'mecanismo ideal para ver iostat, el tamaño del WAL y el uso de disco.',
    resource: 'Disco (WAL) y CPU de PostgreSQL',
    tool: 'iostat -xz 2, docker stats, pg_stat_activity',
    params: [
      param('lote', 'Tamaño del lote', 2000, 100, 10_000, 100, 'filas'),
      param('conexiones', 'Conexiones', 4, 1, 50, 1, 'conexiones'),
      param('duracionSegundos', 'Duración', 60, 5, 600, 5, 'segundos'),
    ],
  },

  'lock-contention': {
    name: 'lock-contention',
    label: 'Lock Contention',
    shortDescription:
      'Transacciones que retienen las mismas filas y provocan esperas.',
    description:
      'Cada transacción hace BEGIN, SELECT ... FOR UPDATE sobre una fila ' +
      'caliente, actualiza y duerme con pg_sleep antes del COMMIT. Las demás ' +
      'transacciones quedan esperando el lock: se ven filas con granted=false ' +
      'en pg_locks y wait_event_type = Lock en pg_stat_activity.',
    resource: 'Bloqueos y serialización de transacciones',
    tool: 'pg_locks, pg_stat_activity, dashboard',
    params: [
      param('transacciones', 'Transacciones concurrentes', 4, 1, 50, 1, 'txn'),
      param('retencionMs', 'Tiempo de retención', 1500, 100, 10_000, 100, 'ms'),
      param('duracionSegundos', 'Duración', 60, 5, 600, 5, 'segundos'),
    ],
  },
};

export const MECHANISM_NAMES = Object.keys(MECHANISMS) as MechanismName[];

/** Type guard usado por las rutas dinámicas /api/stress/[mecanismo]. */
export function isMechanismName(value: string): value is MechanismName {
  return Object.prototype.hasOwnProperty.call(MECHANISMS, value);
}
