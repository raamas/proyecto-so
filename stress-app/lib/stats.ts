// ============================================================================
// Recolector de estadísticas por mecanismo.
// Guarda las últimas 2.000 latencias para calcular el percentil 95 sin
// almacenar un histórico infinito.
// ============================================================================

import type { MechanismStatsSnapshot } from './types';

const MAX_MUESTRAS = 2_000;

export class StatsCollector {
  private operations = 0;
  private errors = 0;
  private samples = 0;
  private activeWorkers = 0;
  private totalLatencyMs = 0;
  private maxLatencyMs = 0;
  private readonly latencies: number[] = [];

  /**
   * Registra una operación.
   * @param latencyMs latencia de la operación (una consulta, un lote, etc.)
   * @param ok false si la operación falló
   * @param units cuántas "operaciones" suma (p. ej. filas insertadas)
   */
  record(latencyMs: number, ok = true, units = 1): void {
    this.operations += Math.max(0, units);
    if (!ok) this.errors += 1;

    const value =
      Number.isFinite(latencyMs) && latencyMs >= 0 ? latencyMs : 0;

    this.samples += 1;
    this.totalLatencyMs += value;
    if (value > this.maxLatencyMs) this.maxLatencyMs = value;

    this.latencies.push(value);
    if (this.latencies.length > MAX_MUESTRAS) this.latencies.shift();
  }

  workerStarted(): void {
    this.activeWorkers += 1;
  }

  workerFinished(): void {
    this.activeWorkers = Math.max(0, this.activeWorkers - 1);
  }

  snapshot(): MechanismStatsSnapshot {
    const avg = this.samples > 0 ? this.totalLatencyMs / this.samples : 0;
    return {
      operations: this.operations,
      errors: this.errors,
      samples: this.samples,
      avgLatencyMs: round1(avg),
      p95LatencyMs: round1(this.percentile95()),
      maxLatencyMs: round1(this.maxLatencyMs),
      activeWorkers: this.activeWorkers,
    };
  }

  private percentile95(): number {
    if (this.latencies.length === 0) return 0;
    // Se ordena una copia para no alterar el orden de llegada.
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const index = Math.min(
      sorted.length - 1,
      Math.max(0, Math.ceil(0.95 * sorted.length) - 1),
    );
    return sorted[index];
  }
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
