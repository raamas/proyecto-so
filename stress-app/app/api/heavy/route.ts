// ============================================================================
// GET /api/heavy
// ----------------------------------------------------------------------------
// Endpoint intensivo en CPU usado por el HTTP Flood.
//
// Usa PBKDF2-SHA256: una función de derivación de claves diseñada para ser
// costosa. A diferencia de un bucle con crypto.createHash(), la versión
// asíncrona se ejecuta en el threadpool de libuv, así que consume CPU sin
// bloquear por completo el event loop (el dashboard sigue respondiendo, pero
// más lento).
//
// Parámetro opcional: ?iteraciones=150000 (10.000 - 600.000)
// ============================================================================

import { pbkdf2 } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ITERACIONES_POR_DEFECTO = 150_000;
const ITERACIONES_MIN = 10_000;
const ITERACIONES_MAX = 600_000;

/** Envuelve pbkdf2 en una promesa para poder usar await. */
function derivarClave(iteraciones: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    pbkdf2(
      'laboratorio-sistemas-operativos',
      'sal-fija-para-el-experimento',
      iteraciones,
      32,
      'sha256',
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const raw = Number(
    request.nextUrl.searchParams.get('iteraciones') ??
      ITERACIONES_POR_DEFECTO,
  );

  const iteraciones = Number.isFinite(raw)
    ? Math.min(
        ITERACIONES_MAX,
        Math.max(ITERACIONES_MIN, Math.round(raw)),
      )
    : ITERACIONES_POR_DEFECTO;

  const startedAt = performance.now();
  const key = await derivarClave(iteraciones);

  return NextResponse.json(
    {
      ok: true,
      endpoint: 'heavy',
      iteraciones,
      ms: Math.round((performance.now() - startedAt) * 10) / 10,
      // Solo se devuelve un byte para no enviar datos innecesarios.
      checksum: key[0],
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
