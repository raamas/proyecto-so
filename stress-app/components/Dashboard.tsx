'use client';

// ============================================================================
// Dashboard principal.
// ----------------------------------------------------------------------------
// Consulta /api/metrics cada 1,5 s y guarda las últimas 60 muestras para las
// gráficas. Cada tarjeta de mecanismo puede iniciarse/detenerse de forma
// independiente; "Detener todo" aborta los cuatro a la vez.
// ============================================================================

import { useCallback, useEffect, useState } from 'react';

import { formatMs, formatNumber } from '@/lib/format';
import { MECHANISMS, MECHANISM_NAMES } from '@/lib/mechanisms/catalog';
import type { MechanismName, MetricsPayload } from '@/lib/types';

import MechanismCard from './MechanismCard';
import MetricsCharts, { type ChartSample } from './MetricsCharts';
import TopQueriesTable from './TopQueriesTable';

interface StatCardProps {
  label: string;
  value: string;
  detail: string;
  alert?: boolean;
}

function StatCard({
  label,
  value,
  detail,
  alert = false,
}: StatCardProps): JSX.Element {
  return (
    <div className={`stat-card${alert ? ' alert' : ''}`}>
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
      <p className="stat-detail">{detail}</p>
    </div>
  );
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function Dashboard(): JSX.Element {
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);
  const [history, setHistory] = useState<ChartSample[]>([]);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // ------------------------------ Métricas --------------------------------
  const loadMetrics = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch('/api/metrics', { cache: 'no-store' });
      const data = (await response.json()) as MetricsPayload & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error ?? `HTTP ${response.status}`);
      }

      setMetrics(data);
      setMetricsError(null);

      const sample: ChartSample = {
        time: new Date(data.timestamp).toLocaleTimeString('es-CO', {
          hour12: false,
        }),
        cpu: data.app.cpuPercent,
        ram: data.app.ramPercent,
        active: data.db.byState.active,
        idle: data.db.byState.idle,
        idleTx: data.db.byState.idleInTransaction,
        waiting: data.db.waitingLocks,
        latency: data.latencyMs,
      };

      setHistory((previous) => [...previous, sample].slice(-60));
    } catch (error) {
      setMetricsError(
        `No se pudieron leer las métricas: ${errorMessage(error)}`,
      );
    }
  }, []);

  useEffect(() => {
    void loadMetrics();
    const interval = setInterval(() => {
      void loadMetrics();
    }, 1500);

    return () => clearInterval(interval);
  }, [loadMetrics]);

  // El aviso de éxito desaparece solo a los 6 segundos.
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timeout);
  }, [notice]);

  // ------------------------------ Acciones --------------------------------
  const startMechanism = useCallback(
    async (
      name: MechanismName,
      params: Record<string, number>,
    ): Promise<void> => {
      setBusy(name);
      setActionError(null);
      setNotice(null);

      try {
        const response = await fetch(`/api/stress/${name}/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        const data = await readJson(response);

        if (!response.ok) {
          throw new Error(
            typeof data.error === 'string'
              ? data.error
              : `HTTP ${response.status}`,
          );
        }

        setNotice(
          typeof data.message === 'string'
            ? data.message
            : 'Mecanismo iniciado.',
        );
        await loadMetrics();
      } catch (error) {
        setActionError(errorMessage(error));
      } finally {
        setBusy(null);
      }
    },
    [loadMetrics],
  );

  const stopMechanism = useCallback(
    async (name: MechanismName): Promise<void> => {
      setBusy(name);
      setActionError(null);

      try {
        const response = await fetch(`/api/stress/${name}/stop`, {
          method: 'POST',
        });
        const data = await readJson(response);

        if (!response.ok) {
          throw new Error(
            typeof data.error === 'string'
              ? data.error
              : `HTTP ${response.status}`,
          );
        }

        setNotice(
          typeof data.message === 'string'
            ? data.message
            : 'Mecanismo detenido.',
        );
        await loadMetrics();
      } catch (error) {
        setActionError(errorMessage(error));
      } finally {
        setBusy(null);
      }
    },
    [loadMetrics],
  );

  const stopAll = useCallback(async (): Promise<void> => {
    setBusy('all');
    setActionError(null);

    try {
      const response = await fetch('/api/stress/stop-all', {
        method: 'POST',
      });
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : `HTTP ${response.status}`,
        );
      }

      setNotice('Todos los mecanismos fueron detenidos.');
      await loadMetrics();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }, [loadMetrics]);

  const initializeData = useCallback(async (): Promise<void> => {
    setBusy('setup');
    setActionError(null);
    setNotice(null);

    try {
      const response = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : `HTTP ${response.status}`,
        );
      }

      const counts = data.counts as
        | {
            customers?: number;
            products?: number;
            orders?: number;
            orderItems?: number;
          }
        | undefined;

      const resumen = counts
        ? ` Clientes: ${formatNumber(counts.customers ?? 0)} · ` +
          `productos: ${formatNumber(counts.products ?? 0)} · ` +
          `pedidos: ${formatNumber(counts.orders ?? 0)} · ` +
          `líneas: ${formatNumber(counts.orderItems ?? 0)}.`
        : '';

      setNotice(
        `${
          typeof data.message === 'string'
            ? data.message
            : 'Datos inicializados.'
        }${resumen}`,
      );
      await loadMetrics();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }, [loadMetrics]);

  // ------------------------------ Derivados -------------------------------
  const app = metrics?.app;
  const db = metrics?.db;
  const activeMechanisms =
    metrics?.mechanisms.filter((mechanism) => mechanism.active).length ?? 0;

  const stateByName = new Map(
    (metrics?.mechanisms ?? []).map((mechanism) => [
      mechanism.name,
      mechanism,
    ]),
  );

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Laboratorio de Sistemas Operativos</p>
          <h1>Servidor de Aplicaciones Bajo Estrés</h1>
          <p className="subtitle">
            Un dashboard para saturar CPU, RAM, disco y bloqueos de PostgreSQL
            desde cuatro contenedores Docker. Inicia un mecanismo, observa el
            recurso con <code>docker stats</code>, <code>htop</code>,{' '}
            <code>iostat</code> o <code>pg_stat_activity</code>, y detenlo
            cuando termines.
          </p>
        </div>

        <div className="top-actions">
          <span className={`live${metrics ? ' on' : ''}`}>
            <span className="dot" />
            {metrics
              ? `${activeMechanisms} activo(s) · ${new Date(
                  metrics.timestamp,
                ).toLocaleTimeString('es-CO', { hour12: false })}`
              : 'Conectando...'}
          </span>

          <button
            type="button"
            className="btn ghost"
            onClick={initializeData}
            disabled={busy !== null || activeMechanisms > 0}
            title={
              activeMechanisms > 0
                ? 'Detén los mecanismos antes de recargar los datos'
                : 'Crea las tablas y carga los datos semilla'
            }
          >
            {busy === 'setup' ? 'Cargando datos...' : 'Inicializar datos'}
          </button>

          <button
            type="button"
            className="btn danger big"
            onClick={stopAll}
            disabled={busy !== null || activeMechanisms === 0}
          >
            {busy === 'all' ? 'Deteniendo...' : 'Detener todo'}
          </button>
        </div>
      </header>

      {metricsError ? (
        <div className="banner error">{metricsError}</div>
      ) : null}

      {actionError ? (
        <div className="banner error">{actionError}</div>
      ) : null}

      {notice ? <div className="banner ok">{notice}</div> : null}

      {busy === 'setup' ? (
        <div className="banner">
          Cargando 50.000 clientes, 5.000 productos, 500.000 pedidos y
          1.000.000 de líneas. Puede tardar entre 30 segundos y 2 minutos.
          No cierres esta pestaña.
        </div>
      ) : null}

      {/* ----------------------- Indicadores generales --------------------- */}
      <section>
        <div className="section-head">
          <h2>Recursos del sistema</h2>
          <p>
            CPU/RAM leídas de cgroups v2 · PostgreSQL vía pg_stat_activity
          </p>
        </div>

        <div className="stats-grid">
          <StatCard
            label="CPU contenedor"
            value={app ? `${app.cpuPercent.toFixed(1)} %` : '—'}
            detail={
              app
                ? app.cpuQuotaCores !== null
                  ? `Límite: ${app.cpuQuotaCores} CPU · ${app.source}`
                  : `Sin límite de CPU · ${app.source}`
                : 'Esperando datos'
            }
          />
          <StatCard
            label="RAM contenedor"
            value={app ? `${app.ramPercent.toFixed(1)} %` : '—'}
            detail={
              app
                ? `${formatNumber(app.ramUsedMb)} / ${formatNumber(
                    app.ramLimitMb,
                  )} MB`
                : 'Esperando datos'
            }
          />
          <StatCard
            label="Conexiones activas"
            value={db ? formatNumber(db.byState.active) : '—'}
            detail={
              db
                ? `${formatNumber(db.totalConnections)} totales · pool ${db.pool.total}`
                : 'Esperando datos'
            }
          />
          <StatCard
            label="Esperando locks"
            value={db ? formatNumber(db.waitingLocks) : '—'}
            detail={
              db
                ? `${formatNumber(
                    db.byState.idleInTransaction,
                  )} idle in tx · ${formatNumber(
                    db.byState.idleInTransactionAborted,
                  )} abortadas`
                : 'Esperando datos'
            }
            alert={(db?.waitingLocks ?? 0) > 0}
          />
          <StatCard
            label="Latencia dashboard"
            value={metrics ? formatMs(metrics.latencyMs) : '—'}
            detail={
              db ? `Consulta SQL: ${formatMs(db.queryLatencyMs)}` : 'Esperando datos'
            }
          />
        </div>
      </section>

      {/* ----------------------------- Gráficas ---------------------------- */}
      <section>
        <div className="section-head">
          <h2>Últimas 60 muestras</h2>
          <p>Actualización automática cada 1,5 s</p>
        </div>
        <MetricsCharts data={history} />
      </section>

      {/* ---------------------------- Mecanismos --------------------------- */}
      <section>
        <div className="section-head">
          <h2>Mecanismos de estrés</h2>
          <p>Inicia y detén cada generador de forma independiente</p>
        </div>

        <div className="mechanisms-grid">
          {MECHANISM_NAMES.map((name) => (
            <MechanismCard
              key={name}
              entry={MECHANISMS[name]}
              state={stateByName.get(name)}
              busy={busy !== null}
              onStart={startMechanism}
              onStop={stopMechanism}
            />
          ))}
        </div>
      </section>

      {/* --------------------------- Consultas ----------------------------- */}
      <section>
        <div className="section-head">
          <h2>Consultas activas más largas</h2>
          <p>Top 10 de pg_stat_activity (excluye la propia consulta)</p>
        </div>
        <TopQueriesTable queries={db?.topQueries ?? []} />
      </section>

      <footer className="footer">
        <span>
          Si las tablas no existen, pulsa &quot;Inicializar datos&quot; antes de
          usar los mecanismos SQL.
        </span>
        <span>
          Comandos útiles: <code>docker stats</code> ·{' '}
          <code>htop</code> · <code>iostat -xz 2</code> ·{' '}
          <code>pg_stat_activity</code>
        </span>
      </footer>
    </main>
  );
}
