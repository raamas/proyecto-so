// ============================================================================
// POST /api/stress/[mecanismo]/stop
// ----------------------------------------------------------------------------
// Aborta el AbortSignal del mecanismo. Los workers terminan su operación en
// curso y cierran sus conexiones. La respuesta es inmediata (no espera a que
// todos los workers mueran).
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';

import { StressError, engine } from '@/lib/engine';
import {
  MECHANISM_NAMES,
  isMechanismName,
} from '@/lib/mechanisms/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  _request: NextRequest,
  { params }: { params: { mecanismo: string } },
): Promise<NextResponse> {
  const name = params.mecanismo;

  if (!isMechanismName(name)) {
    return NextResponse.json(
      {
        ok: false,
        error: `Mecanismo desconocido: "${name}".`,
        disponibles: MECHANISM_NAMES,
      },
      { status: 404 },
    );
  }

  try {
    const state = engine.stop(name);
    return NextResponse.json({
      ok: true,
      message: state.active
        ? `Deteniendo "${state.label}"...`
        : `"${state.label}" no estaba activo.`,
      mechanism: state,
    });
  } catch (error) {
    const status = error instanceof StressError ? error.statusCode : 500;
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Error desconocido',
      },
      { status },
    );
  }
}
