// ============================================================================
// Utilidades compartidas por los cuatro mecanismos.
// ============================================================================

import type { StatsCollector } from '../stats';
import type { MechanismName } from '../types';

/**
 * Contexto que recibe cada mecanismo.
 * - signal: se aborta cuando el usuario pulsa "Detener".
 * - stats:  contadores y latencias que luego expone /api/metrics.
 */
export interface RunnerContext {
  name: MechanismName;
  params: Record<string, number>;
  signal: AbortSignal;
  stats: StatsCollector;
  log: (message: string) => void;
}

export type MechanismRunner = (ctx: RunnerContext) => Promise<void>;

/**
 * sleep() cancelable: si el AbortSignal se dispara, la promesa se resuelve
 * inmediatamente para que el bucle termine sin esperar.
 */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const finish = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };

    const timer = setTimeout(finish, Math.max(0, ms));
    signal.addEventListener('abort', finish, { once: true });
  });
}

export function toErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function remainingMs(deadline: number): number {
  return deadline - Date.now();
}

export function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}
