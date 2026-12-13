// ============================================================================
// Tipos compartidos entre servidor y cliente.
// Este archivo NO importa nada de Node ni de React: puede usarse en el
// dashboard (navegador) y en las rutas API sin problema.
// ============================================================================

/** Identificadores internos de los cuatro mecanismos. */
export type MechanismName =
  | 'http-flood'
  | 'query-flood'
  | 'insert-flood'
  | 'lock-contention';

/** Descriptor de un parámetro configurable desde el dashboard. */
export interface MechanismParamSpec {
  key: string;
  label: string;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  unit: string;
}

/** Metadatos que el dashboard usa para dibujar cada tarjeta. */
export interface MechanismCatalogEntry {
  name: MechanismName;
  label: string;
  shortDescription: string;
  description: string;
  /** Recurso que se pretende saturar. */
  resource: string;
  /** Herramienta recomendada para observarlo. */
  tool: string;
  params: MechanismParamSpec[];
}

/** Contadores y latencias de un mecanismo. */
export interface MechanismStatsSnapshot {
  operations: number;
  errors: number;
  samples: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  maxLatencyMs: number;
  activeWorkers: number;
}

/** Estado público de un mecanismo (lo consume el dashboard). */
export interface MechanismState {
  name: MechanismName;
  label: string;
  active: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  elapsedMs: number;
  params: Record<string, number>;
  stats: MechanismStatsSnapshot;
  lastError: string | null;
}

/** Una fila de pg_stat_activity. */
export interface TopQuery {
  pid: number;
  state: string;
  waitEventType: string | null;
  waitEvent: string | null;
  seconds: number;
  query: string;
}

/** Conexiones de PostgreSQL agrupadas por estado. */
export interface ConnectionsByState {
  active: number;
  idle: number;
  idleInTransaction: number;
  idleInTransactionAborted: number;
  other: number;
}

/** Datos que produce lib/db-metrics.ts. */
export interface DbMetricsPayload {
  totalConnections: number;
  byState: ConnectionsByState;
  waitingLocks: number;
  topQueries: TopQuery[];
  queryLatencyMs: number;
}

/** Estado del Pool de pg (no del servidor PostgreSQL). */
export interface PoolStats {
  total: number;
  idle: number;
  waiting: number;
}

/** CPU/RAM del contenedor leídos de cgroups (o del proceso como respaldo). */
export interface SystemMetricsPayload {
  /** 100 % equivale a un núcleo completamente ocupado (igual que docker stats). */
  cpuPercent: number;
  /** Cuota de CPU del cgroup en "núcleos". null si no hay límite. */
  cpuQuotaCores: number | null;
  ramPercent: number;
  ramUsedMb: number;
  ramLimitMb: number;
  loadAvg: number[];
  hostCpus: number;
  source: 'cgroup-v2' | 'process';
  uptimeSeconds: number;
}

/** Respuesta completa de GET /api/metrics. */
export interface MetricsPayload {
  timestamp: string;
  latencyMs: number;
  app: SystemMetricsPayload;
  db: DbMetricsPayload & { pool: PoolStats };
  mechanisms: MechanismState[];
}
