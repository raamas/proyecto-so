// ============================================================================
// POST /api/stress/[mecanismo]/start
// ----------------------------------------------------------------------------
// Body opcional: { "parametro": valor, ... }. Los valores se validan y se
// acotan en lib/params.ts. La ejecución arranca en segundo plano: la respuesta
// vuelve inmediatamente.
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';

import { StressError, engine } from '@/lib/engine';
import {
  MECHANISM_NAMES,
  isMechanismName,
} from '@/lib/mechanisms/catalog';
import { assertSchemaReady } from '@/lib/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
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
    // Los mecanismos SQL necesitan las tablas creadas. HTTP Flood no.
    if (name !== 'http-flood') {
      try {
        await assertSchemaReady();
      } catch (error) {
        throw new StressError(
          error instanceof Error ? error.message : String(error),
          409,
        );
      }
    }

    let body: unknown = {};
    try {
      body = await request.json();
    } catch {
      // Sin body se usan los valores por defecto del catálogo.
    }

    const state = engine.start(name, body);

    return NextResponse.json({
      ok: true,
      message: `Mecanismo "${state.label}" iniciado.`,
      mechanism: state,
    });
  } catch (error) {
    const status = error instanceof StressError ? error.statusCode : 500;
    const message =
      error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
