'use client';

// ============================================================================
// Tabla con las 10 consultas activas más largas (pg_stat_activity).
// ============================================================================

import { formatMs } from '@/lib/format';
import type { TopQuery } from '@/lib/types';

interface Props {
  queries: TopQuery[];
}

export default function TopQueriesTable({ queries }: Props): JSX.Element {
  return (
    <div className="table-card">
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>PID</th>
              <th>Estado</th>
              <th>Espera</th>
              <th>Duración</th>
              <th>Consulta</th>
            </tr>
          </thead>
          <tbody>
            {queries.length === 0 ? (
              <tr>
                <td className="empty-row" colSpan={5}>
                  No hay consultas activas en este momento.
                </td>
              </tr>
            ) : (
              queries.map((query) => (
                <tr key={`${query.pid}-${query.query.slice(0, 16)}`}>
                  <td className="mono">{query.pid}</td>
                  <td>{query.state}</td>
                  <td>
                    {query.waitEventType ? (
                      <span className="wait-lock">
                        {query.waitEventType}
                        {query.waitEvent ? ` / ${query.waitEvent}` : ''}
                      </span>
                    ) : (
                      <span className="stat-detail">—</span>
                    )}
                  </td>
                  <td className="duration">
                    {formatMs(query.seconds * 1000)}
                  </td>
                  <td className="query-cell" title={query.query}>
                    {query.query}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
