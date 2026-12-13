// ============================================================================
// MECANISMO 1: HTTP Flood
// ----------------------------------------------------------------------------
// Lanza N workers que hacen fetch() en bucle contra el endpoint /api/heavy
// del propio servidor. Ese endpoint hace PBKDF2-SHA256, una operación
// intensiva en CPU que además se ejecuta en el threadpool de Node (no bloquea
// por completo el event loop, pero sí satura los núcleos disponibles).
//
// Recursos que se observan:
//   - CPU del contenedor stress-app (docker stats, htop)
//   - latencia del dashboard (las peticiones compiten por CPU/event loop)
// ============================================================================

import { isAborted, remainingMs, sleep, toErrorMessage } from './shared';
import type { MechanismRunner } from './shared';

/**
 * URL interna. Dentro del contenedor el puerto real de Next es 3000, aunque
 * desde el host se publique como 3001.
 */
function selfBaseUrl(): string {
  return (
    process.env.SELF_BASE_URL ??
    `http://127.0.0.1:${process.env.PORT ?? 3000}`
  );
}

export const runHttpFlood: MechanismRunner = async ({
  params,
  signal,
  stats,
}) => {
  const concurrency = params.concurrencia ?? 10;
  const durationMs = (params.duracionSegundos ?? 60) * 1000;
  const deadline = Date.now() + durationMs;
  const baseUrl = selfBaseUrl();

  const worker = async (workerId: number): Promise<void> => {
    stats.workerStarted();

    try {
      while (!isAborted(signal) && remainingMs(deadline) > 0) {
        const startedAt = performance.now();

        try {
          const response = await fetch(`${baseUrl}/api/heavy`, {
            method: 'GET',
            signal,
            headers: {
              'x-stress-worker': String(workerId),
              'cache-control': 'no-store',
            },
          });

          // Se consume el cuerpo para liberar la conexión HTTP.
          await response.arrayBuffer();

          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }

          stats.record(performance.now() - startedAt, true);
        } catch (error) {
          if (isAborted(signal)) break;
          stats.record(performance.now() - startedAt, false);
          // Pequeña pausa para no martillar en vacío si el servidor devuelve
          // errores rápidos (por ejemplo, si se alcanza el límite de sockets).
          await sleep(200, signal);
        }
      }
    } catch (error) {
      if (!isAborted(signal)) {
        console.error('[http-flood]', toErrorMessage(error));
      }
    } finally {
      stats.workerFinished();
    }
  };

  const workers = Array.from({ length: concurrency }, (_, index) =>
    worker(index),
  );

  // allSettled: un worker con error no debe cancelar a los demás.
  const results = await Promise.allSettled(workers);
  const rejected = results.find((result) => result.status === 'rejected');
  if (rejected && rejected.status === 'rejected' && !isAborted(signal)) {
    throw rejected.reason;
  }
};
