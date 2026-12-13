// ============================================================================
// Motor de estrés.
// ----------------------------------------------------------------------------
// Mantiene el estado de los cuatro mecanismos en memoria. Cada mecanismo
// tiene:
//   - un AbortController (para detenerlo)
//   - un StatsCollector (contadores y latencias)
//   - sus parámetros ya validados
//
// El estado vive en globalThis para sobrevivir a las recargas de Next.js en
// desarrollo. En producción (standalone) también funciona: las rutas API se
// ejecutan en el mismo proceso Node.
// ============================================================================

import { RUNNERS } from './mechanisms';
import { MECHANISMS, MECHANISM_NAMES, isMechanismName } from './mechanisms/catalog';
import { resolveParams } from './params';
import { StatsCollector } from './stats';
import type { MechanismName, MechanismState } from './types';

export class StressError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'StressError';
  }
}

interface RuntimeEntry {
  name: MechanismName;
  controller: AbortController;
  stats: StatsCollector;
  params: Record<string, number>;
  startedAt: Date;
  finishedAt: Date | null;
  running: boolean;
  lastError: string | null;
}

class StressEngine {
  private readonly entries = new Map<MechanismName, RuntimeEntry>();

  /**
   * Inicia un mecanismo si no estaba corriendo.
   * Lanza StressError(409) si ya está activo.
   */
  start(name: MechanismName, rawParams: unknown): MechanismState {
    if (!isMechanismName(name)) {
      throw new StressError(`Mecanismo desconocido: ${name}`, 404);
    }

    const existing = this.entries.get(name);
    if (existing?.running) {
      throw new StressError(
        `El mecanismo "${MECHANISMS[name].label}" ya está activo.`,
        409,
      );
    }

    const params = resolveParams(name, rawParams);

    const entry: RuntimeEntry = {
      name,
      controller: new AbortController(),
      stats: new StatsCollector(),
      params,
      startedAt: new Date(),
      finishedAt: null,
      running: true,
      lastError: null,
    };

    this.entries.set(name, entry);

    const runner = RUNNERS[name];

    // El mecanismo corre en segundo plano: no se hace await aquí.
    void runner({
      name,
      params,
      signal: entry.controller.signal,
      stats: entry.stats,
      log: (message) => console.log(`[${name}] ${message}`),
    })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        entry.lastError = message;
        console.error(`[${name}] terminó con error:`, message);
      })
      .finally(() => {
        entry.running = false;
        entry.finishedAt = new Date();
      });

    return this.snapshot(entry);
  }

  /** Detiene un mecanismo (idempotente: si no corre, no falla). */
  stop(name: MechanismName): MechanismState {
    const entry = this.entries.get(name);

    if (!entry) {
      return this.snapshot(undefined, name);
    }

    if (entry.running) {
      entry.controller.abort();
    }

    return this.snapshot(entry);
  }

  /** Detiene todos los mecanismos que estén activos. */
  stopAll(): MechanismState[] {
    for (const entry of this.entries.values()) {
      if (entry.running) entry.controller.abort();
    }
    return this.list();
  }

  /** Fotografía del estado de los cuatro mecanismos. */
  list(): MechanismState[] {
    return MECHANISM_NAMES.map((name) => this.snapshot(this.entries.get(name)));
  }

  isRunning(name: MechanismName): boolean {
    return this.entries.get(name)?.running ?? false;
  }

  private snapshot(
    entry?: RuntimeEntry,
    name?: MechanismName,
  ): MechanismState {
    if (!entry) {
      // Estado "en reposo": se devuelven los parámetros por defecto para que
      // el dashboard pueda pintar los formularios.
      const idleName = name ?? MECHANISM_NAMES[0];
      return {
        name: idleName,
        label: MECHANISMS[idleName].label,
        active: false,
        startedAt: null,
        finishedAt: null,
        elapsedMs: 0,
        params: resolveParams(idleName, {}),
        stats: new StatsCollector().snapshot(),
        lastError: null,
      };
    }

    const end = entry.finishedAt ?? new Date();
    const elapsedMs = Math.max(0, end.getTime() - entry.startedAt.getTime());

    return {
      name: entry.name,
      label: MECHANISMS[entry.name].label,
      active: entry.running,
      startedAt: entry.startedAt.toISOString(),
      finishedAt: entry.finishedAt ? entry.finishedAt.toISOString() : null,
      elapsedMs,
      params: entry.params,
      stats: entry.stats.snapshot(),
      lastError: entry.lastError,
    };
  }
}

const globalForEngine = globalThis as unknown as {
  __stressEngine?: StressEngine;
};

export const engine: StressEngine =
  globalForEngine.__stressEngine ?? new StressEngine();

if (!globalForEngine.__stressEngine) {
  globalForEngine.__stressEngine = engine;
}
