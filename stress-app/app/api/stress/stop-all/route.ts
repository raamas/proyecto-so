// ============================================================================
// POST /api/stress/stop-all
// ----------------------------------------------------------------------------
// Botón de emergencia: aborta los cuatro mecanismos a la vez.
// ============================================================================

import { NextResponse } from 'next/server';

import { engine } from '@/lib/engine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(): Promise<NextResponse> {
  try {
    const mechanisms = engine.stopAll();
    return NextResponse.json({
      ok: true,
      message: 'Se solicitó la detención de todos los mecanismos.',
      mechanisms,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Error desconocido',
      },
      { status: 500 },
    );
  }
}
