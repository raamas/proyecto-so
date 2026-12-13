// ============================================================================
// Validación y "clamping" de parámetros.
// Nunca se confía en lo que llega del navegador: todo valor se convierte a
// número, se acota entre mínimo y máximo y se redondea.
// ============================================================================

import { MECHANISMS } from './mechanisms/catalog';
import type { MechanismName } from './types';

export function resolveParams(
  name: MechanismName,
  raw: unknown,
): Record<string, number> {
  const entry = MECHANISMS[name];
  const input =
    raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const result: Record<string, number> = {};

  for (const spec of entry.params) {
    const candidate = Number(input[spec.key] ?? spec.defaultValue);
    const finite = Number.isFinite(candidate) ? candidate : spec.defaultValue;
    const clamped = Math.min(spec.max, Math.max(spec.min, finite));
    // Todos los parámetros del laboratorio son enteros (segundos, ms, filas).
    result[spec.key] = Math.round(clamped);
  }

  return result;
}
