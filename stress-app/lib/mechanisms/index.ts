// ============================================================================
// Registro de implementaciones por nombre de mecanismo.
// El motor (lib/engine.ts) usa este objeto para saber qué función ejecutar.
// ============================================================================

import type { MechanismName } from '../types';
import { runHttpFlood } from './http-flood';
import { runInsertFlood } from './insert-flood';
import { runLockContention } from './lock-contention';
import { runQueryFlood } from './query-flood';
import type { MechanismRunner } from './shared';

export const RUNNERS: Record<MechanismName, MechanismRunner> = {
  'http-flood': runHttpFlood,
  'query-flood': runQueryFlood,
  'insert-flood': runInsertFlood,
  'lock-contention': runLockContention,
};
