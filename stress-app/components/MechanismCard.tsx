'use client';

// ============================================================================
// Tarjeta de un mecanismo: formulario de parámetros, estado y contadores.
// ============================================================================

import { useEffect, useState } from 'react';

import { formatElapsed, formatMs, formatNumber } from '@/lib/format';
import type {
  MechanismCatalogEntry,
  MechanismName,
  MechanismState,
} from '@/lib/types';

interface Props {
  entry: MechanismCatalogEntry;
  state?: MechanismState;
  busy: boolean;
  onStart: (name: MechanismName, params: Record<string, number>) => void;
  onStop: (name: MechanismName) => void;
}

function defaultValues(
  entry: MechanismCatalogEntry,
): Record<string, number> {
  return Object.fromEntries(
    entry.params.map((param) => [param.key, param.defaultValue]),
  );
}

export default function MechanismCard({
  entry,
  state,
  busy,
  onStart,
  onStop,
}: Props): JSX.Element {
  const [values, setValues] = useState<Record<string, number>>(() =>
    defaultValues(entry),
  );

  const active = state?.active ?? false;
  // Se compara como texto para no disparar el efecto en cada render.
  const stateParamsKey = state ? JSON.stringify(state.params) : '';

  useEffect(() => {
    if (active && state) {
      setValues({ ...state.params });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, stateParamsKey]);

  const stats = state?.stats;

  return (
    <article className={`mechanism-card${active ? ' active' : ''}`}>
      <div className="mechanism-head">
        <div>
          <h3>{entry.label}</h3>
          <p>{entry.shortDescription}</p>
        </div>
        <span className={`status${active ? ' on' : ''}`}>
          {active ? 'Activo' : 'Inactivo'}
        </span>
      </div>

      <p className="mechanism-desc">{entry.description}</p>

      <div className="tags">
        <span className="tag">
          <strong>Recurso:</strong> {entry.resource}
        </span>
        <span className="tag">
          <strong>Observar:</strong> {entry.tool}
        </span>
        {state?.startedAt ? (
          <span className="tag">
            <strong>Duración:</strong> {formatElapsed(state.elapsedMs)}
          </span>
        ) : null}
      </div>

      <div className="param-grid">
        {entry.params.map((param) => (
          <div className="field" key={param.key}>
            <label htmlFor={`${entry.name}-${param.key}`}>
              {param.label} ({param.unit})
            </label>
            <input
              id={`${entry.name}-${param.key}`}
              type="number"
              inputMode="numeric"
              min={param.min}
              max={param.max}
              step={param.step}
              value={values[param.key] ?? param.defaultValue}
              disabled={active || busy}
              onChange={(event) => {
                const next = Number(event.target.value);
                setValues((previous) => ({
                  ...previous,
                  [param.key]: Number.isFinite(next) ? next : param.defaultValue,
                }));
              }}
            />
          </div>
        ))}
      </div>

      <div className="card-actions">
        <button
          type="button"
          className="btn primary"
          disabled={active || busy}
          onClick={() => onStart(entry.name, values)}
        >
          Iniciar
        </button>
        <button
          type="button"
          className="btn danger"
          disabled={!active || busy}
          onClick={() => onStop(entry.name)}
        >
          Detener
        </button>
      </div>

      {stats ? (
        <div className="mini-stats">
          <div className="mini-stat">
            <span>Operaciones</span>
            <strong>{formatNumber(stats.operations)}</strong>
          </div>
          <div className="mini-stat">
            <span>Errores</span>
            <strong>{formatNumber(stats.errors)}</strong>
          </div>
          <div className="mini-stat">
            <span>Latencia prom.</span>
            <strong>{formatMs(stats.avgLatencyMs)}</strong>
          </div>
          <div className="mini-stat">
            <span>p95</span>
            <strong>{formatMs(stats.p95LatencyMs)}</strong>
          </div>
        </div>
      ) : null}

      {state?.lastError ? (
        <p className="card-error">
          Último error: {state.lastError}
        </p>
      ) : null}
    </article>
  );
}
