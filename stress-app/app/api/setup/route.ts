// ============================================================================
// POST /api/setup  -> crea tablas y carga los datos semilla
// GET  /api/setup  -> consulta cuántas filas hay (sin modificar nada)
// ----------------------------------------------------------------------------
// Body opcional del POST: { "force": true }
//   force=true  -> TRUNCATE y vuelve a generar 50k/5k/500k/1M.
//   force=false -> si ya está cargado, responde de inmediato.
//
// La carga puede tardar entre 30 s y 2 min. Es normal que la petición HTTP
// permanezca abierta durante ese tiempo.
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';

import { initializeDatabase, readCounts } from '@/lib/setup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// En despliegues serverless amplía el tiempo máximo. En Docker no afecta.
export const maxDuration = 300;

export async function POST(request: NextRequest): Promise<NextResponse> {
  let force = false;

  try {
    const body: unknown = await request.json();
    if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
      force = (body as Record<string, unknown>).force === true;
    }
  } catch {
    // Sin body: force = false.
  }

  try {
    const result = await initializeDatabase(force);
    return NextResponse.json({ ok: true, ...result });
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

export async function GET(): Promise<NextResponse> {
  try {
    const counts = await readCounts();
    const initialized =
      counts.customers > 0 &&
      counts.products > 0 &&
      counts.orders > 0 &&
      counts.orderItems > 0;

    return NextResponse.json(
      { ok: true, initialized, counts },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    // Las tablas aún no existen: no es un error, simplemente no está listo.
    return NextResponse.json(
      { ok: true, initialized: false, counts: null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
