// ============================================================================
// Métricas del contenedor leídas de cgroups v2.
// ----------------------------------------------------------------------------
// Docker monta estos archivos dentro del contenedor:
//   /sys/fs/cgroup/cpu.stat      -> usage_usec (tiempo de CPU acumulado)
//   /sys/fs/cgroup/cpu.max       -> "<cuota> <periodo>" (o "max")
//   /sys/fs/cgroup/memory.current-> bytes usados
//   /sys/fs/cgroup/memory.max    -> límite en bytes (o "max")
//   /sys/fs/cgroup/memory.stat   -> inactive_file (caché reclamable)
//
// cpuPercent se calcula como docker stats: 100 % = un núcleo ocupado al 100 %.
// Por eso puede superar 100 si el contenedor usa varios núcleos y no tiene
// límite de CPU.
// ============================================================================

import { readFile } from 'node:fs/promises';
import os from 'node:os';

import type { SystemMetricsPayload } from './types';

interface CpuSample {
  usageUsec: number;
  wallMs: number;
}

interface ProcSample {
  userUsec: number;
  systemUsec: number;
  wallMs: number;
}

const globalForMetrics = globalThis as unknown as {
  __stressCpuSample?: CpuSample;
  __stressProcSample?: ProcSample;
};

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

/** Convierte "200000 100000" en 2.0 núcleos; "max" en null. */
function parseCpuQuota(raw: string | null): number | null {
  if (!raw) return null;
  const [quota, period] = raw.trim().split(/\s+/);
  if (!quota || quota === 'max') return null;
  const q = Number(quota);
  const p = Number(period);
  if (!Number.isFinite(q) || !Number.isFinite(p) || q <= 0 || p <= 0) {
    return null;
  }
  return q / p;
}

/** Extrae un campo numérico de un archivo tipo "clave valor" por línea. */
function parseKeyValue(raw: string | null, key: string): number | null {
  if (!raw) return null;
  for (const line of raw.split('\n')) {
    const [name, value] = line.trim().split(/\s+/);
    if (name === key) {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export async function collectSystemMetrics(): Promise<SystemMetricsPayload> {
  const [cpuStat, cpuMaxRaw, memCurrentRaw, memMaxRaw, memStat] =
    await Promise.all([
      readOptional('/sys/fs/cgroup/cpu.stat'),
      readOptional('/sys/fs/cgroup/cpu.max'),
      readOptional('/sys/fs/cgroup/memory.current'),
      readOptional('/sys/fs/cgroup/memory.max'),
      readOptional('/sys/fs/cgroup/memory.stat'),
    ]);

  const wallMs = Date.now();
  const usageUsec = parseKeyValue(cpuStat, 'usage_usec');
  const quotaCores = parseCpuQuota(cpuMaxRaw);
  const cgroupAvailable = usageUsec !== null;

  let cpuPercent = 0;
  let source: SystemMetricsPayload['source'] = 'process';

  if (cgroupAvailable) {
    source = 'cgroup-v2';
    const previous = globalForMetrics.__stressCpuSample;
    if (previous) {
      const deltaUsec = Math.max(0, usageUsec - previous.usageUsec);
      const deltaWallMs = Math.max(1, wallMs - previous.wallMs);
      // usec -> ms y luego porcentaje respecto a un núcleo.
      cpuPercent = (deltaUsec / 1000 / deltaWallMs) * 100;
    }
    globalForMetrics.__stressCpuSample = { usageUsec, wallMs };
  } else {
    // Respaldo para desarrollo en macOS/Windows: mide el proceso Node.
    const usage = process.cpuUsage();
    const previous = globalForMetrics.__stressProcSample;
    if (previous) {
      const deltaUser = Math.max(0, usage.user - previous.userUsec);
      const deltaSystem = Math.max(0, usage.system - previous.systemUsec);
      const deltaWallMs = Math.max(1, wallMs - previous.wallMs);
      cpuPercent = ((deltaUser + deltaSystem) / 1000 / deltaWallMs) * 100;
    }
    globalForMetrics.__stressProcSample = {
      userUsec: usage.user,
      systemUsec: usage.system,
      wallMs,
    };
  }

  // ------------------------------ RAM -------------------------------------
  let ramUsedBytes: number;
  let ramLimitBytes: number;

  const memCurrent = memCurrentRaw !== null ? Number(memCurrentRaw) : NaN;
  const memMax =
    memMaxRaw !== null && memMaxRaw.trim() !== 'max'
      ? Number(memMaxRaw)
      : NaN;

  if (Number.isFinite(memCurrent)) {
    // docker stats descuenta la caché de archivos inactiva. Hacemos lo mismo
    // para acercarnos al uso "real" de memoria del contenedor.
    const inactiveFile = parseKeyValue(memStat, 'inactive_file') ?? 0;
    ramUsedBytes = Math.max(0, memCurrent - inactiveFile);
    ramLimitBytes = Number.isFinite(memMax) && memMax > 0 ? memMax : os.totalmem();
  } else {
    ramLimitBytes = os.totalmem();
    ramUsedBytes = Math.max(0, ramLimitBytes - os.freemem());
  }

  return {
    cpuPercent: round(cpuPercent),
    cpuQuotaCores: quotaCores !== null ? round(quotaCores, 2) : null,
    ramPercent: round((ramUsedBytes / ramLimitBytes) * 100),
    ramUsedMb: round(ramUsedBytes / (1024 * 1024)),
    ramLimitMb: round(ramLimitBytes / (1024 * 1024)),
    loadAvg: os.loadavg().map((value) => round(value, 2)),
    hostCpus: os.cpus().length,
    source,
    uptimeSeconds: round(process.uptime()),
  };
}
