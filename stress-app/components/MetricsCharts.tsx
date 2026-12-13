'use client';

// ============================================================================
// Gráficas de línea con Recharts.
// Se guardan las últimas 60 muestras (el dashboard muestrea cada 1,5 s).
// ============================================================================

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface ChartSample {
  time: string;
  cpu: number;
  ram: number;
  active: number;
  idle: number;
  idleTx: number;
  waiting: number;
  latency: number;
}

interface Props {
  data: ChartSample[];
}

const tooltipStyle = {
  backgroundColor: '#0b1424',
  border: '1px solid #22324f',
  borderRadius: 10,
  fontSize: 12,
  color: '#e8eefc',
} as const;

function EmptyChart(): JSX.Element {
  return <div className="empty">Esperando muestras del servidor...</div>;
}

export default function MetricsCharts({ data }: Props): JSX.Element {
  const hasData = data.length > 0;

  return (
    <div className="charts-grid">
      <div className="chart-card">
        <h3>CPU y RAM del contenedor (%)</h3>
        {!hasData ? (
          <EmptyChart />
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={data} margin={{ top: 5, right: 12, bottom: 0, left: -14 }}>
              <CartesianGrid stroke="#1d2b46" strokeDasharray="3 3" />
              <XAxis
                dataKey="time"
                tick={{ fill: '#8194b6', fontSize: 10 }}
                minTickGap={28}
                stroke="#22324f"
              />
              <YAxis
                tick={{ fill: '#8194b6', fontSize: 10 }}
                stroke="#22324f"
                domain={[0, 'auto']}
              />
              <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#91a3c4' }} />
              <Legend wrapperStyle={{ fontSize: 11, color: '#91a3c4' }} />
              <Line
                type="monotone"
                dataKey="cpu"
                name="CPU %"
                stroke="#38bdf8"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="ram"
                name="RAM %"
                stroke="#a78bfa"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="chart-card">
        <h3>Conexiones de PostgreSQL</h3>
        {!hasData ? (
          <EmptyChart />
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={data} margin={{ top: 5, right: 12, bottom: 0, left: -14 }}>
              <CartesianGrid stroke="#1d2b46" strokeDasharray="3 3" />
              <XAxis
                dataKey="time"
                tick={{ fill: '#8194b6', fontSize: 10 }}
                minTickGap={28}
                stroke="#22324f"
              />
              <YAxis
                tick={{ fill: '#8194b6', fontSize: 10 }}
                stroke="#22324f"
                allowDecimals={false}
              />
              <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#91a3c4' }} />
              <Legend wrapperStyle={{ fontSize: 11, color: '#91a3c4' }} />
              <Line
                type="monotone"
                dataKey="active"
                name="Activas"
                stroke="#34d399"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="idle"
                name="Idle"
                stroke="#93a3c4"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="idleTx"
                name="Idle in tx"
                stroke="#fbbf24"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="waiting"
                name="Esperando lock"
                stroke="#fb7185"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="chart-card">
        <h3>Latencia del dashboard (ms)</h3>
        {!hasData ? (
          <EmptyChart />
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={data} margin={{ top: 5, right: 12, bottom: 0, left: -14 }}>
              <CartesianGrid stroke="#1d2b46" strokeDasharray="3 3" />
              <XAxis
                dataKey="time"
                tick={{ fill: '#8194b6', fontSize: 10 }}
                minTickGap={28}
                stroke="#22324f"
              />
              <YAxis
                tick={{ fill: '#8194b6', fontSize: 10 }}
                stroke="#22324f"
                domain={[0, 'auto']}
              />
              <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#91a3c4' }} />
              <Line
                type="monotone"
                dataKey="latency"
                name="Latencia"
                stroke="#f472b6"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
