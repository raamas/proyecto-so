// ============================================================================
// Verificación rápida del esquema antes de arrancar mecanismos SQL.
// Evita que el usuario lance un Query Flood y reciba "relation does not exist".
// ============================================================================

import { query } from './db';

export const TABLAS_REQUERIDAS = [
  'customers',
  'products',
  'orders',
  'order_items',
  'stress_logs',
] as const;

export async function assertSchemaReady(): Promise<void> {
  const { rows } = await query<{ listas: number }>(
    `SELECT (
       to_regclass('public.customers')   IS NOT NULL AND
       to_regclass('public.products')    IS NOT NULL AND
       to_regclass('public.orders')      IS NOT NULL AND
       to_regclass('public.order_items') IS NOT NULL AND
       to_regclass('public.stress_logs') IS NOT NULL
     )::int AS listas`,
  );

  if (rows[0]?.listas !== 1) {
    throw new Error(
      'El esquema no está inicializado. Ejecuta POST /api/setup ' +
        '(o pulsa "Inicializar datos" en el dashboard) antes de usar este mecanismo.',
    );
  }
}
