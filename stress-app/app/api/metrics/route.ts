// ============================================================================
// GET /api/metrics
// ----------------------------------------------------------------------------
// Devuelve en una sola respuesta:
//   - CPU/RAM del contenedor (cgroups)
//   - conexiones de PostgreSQL por estado + locks en espera
//   - las 10 consultas activas más largas
//   - estado y estadísticas de los cuatro mecanismos
//   - latencia total de esta propia recolección
//
// El dashboard lo consulta cada 1,5 s.
// ============================================================================

import { NextResponse } from 'next/server';

import { getPool } from '@/lib/db';
import { collectDbMetrics } from '@/lib/db-metrics';
import { engine } from '@/lib/engine';
import { collectSystemMetrics } from '@/lib/system-metrics';
import type { MetricsPayload } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const startedAt = performance.now();

  try {
    const [system, db] = await Promise.all([
      collectSystemMetrics(),
      collectDbMetrics(),
    ]);

    const pool = getPool();

    const payload: MetricsPayload = {
      timestamp: new Date().toISOString(),
      latencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
      app: system,
      db: {
        ...db,
        pool: {
          total: pool.totalCount,
          idle: pool.idleCount,
          waiting: pool.waitingCount,
        },
      },
      mechanisms: engine.list(),
    };

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Error desconocido',
        timestamp: new Date().toISOString(),
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
