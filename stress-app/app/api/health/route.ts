// ============================================================================
// GET /api/health
// ----------------------------------------------------------------------------
// Comprueba que la app responde y que PostgreSQL es alcanzable.
// Útil para Docker healthchecks y para el checklist del laboratorio.
// ============================================================================

import { NextResponse } from 'next/server';

import { query } from '@/lib/db';
import { engine } from '@/lib/engine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type VersionRow = {
  version: string;
  database: string;
};

export async function GET(): Promise<NextResponse> {
  const startedAt = performance.now();

  try {
    const { rows } = await query<VersionRow>(
      'SELECT version() AS version, current_database() AS database',
    );

    const mechanisms = engine.list();

    const body = {
      status: 'ok',
      service: 'stress-app',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: {
        ok: true,
        name: rows[0]?.database ?? null,
        version: rows[0]?.version ?? null,
        latencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
      },
      mechanisms: {
        active: mechanisms.filter((mechanism) => mechanism.active).map(
          (mechanism) => mechanism.name,
        ),
        total: mechanisms.length,
      },
    };

    return NextResponse.json(body, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: 'error',
        service: 'stress-app',
        timestamp: new Date().toISOString(),
        database: {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        },
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
