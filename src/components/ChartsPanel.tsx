import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, BarChart2, Play, ShieldAlert } from 'lucide-react';
import { SensitivityResult, SimulationResult, StressAxis } from '../types/quant';
import { formatPct, formatUsd, formatUsdCompact } from '../utils/format';

const SERIES_COLORS = [
  '#10B981', // emerald
  '#38BDF8', // sky
  '#F59E0B', // amber
  '#A78BFA', // violet
  '#FB7185', // rose
  '#2DD4BF', // teal
  '#FACC15', // yellow
];

interface ChartsPanelProps {
  results: SimulationResult[];
  selectedRowId: string | null;
  onSelectRow: (id: string) => void;
  sensitivityResult: SensitivityResult | null;
  isRunningStress: boolean;
  stressAxis: StressAxis;
  onChangeStressAxis: (axis: StressAxis) => void;
  onRunStressTest: (axis: StressAxis) => void;
}

export const ChartsPanel: React.FC<ChartsPanelProps> = ({
  results,
  selectedRowId,
  onSelectRow,
  sensitivityResult,
  isRunningStress,
  stressAxis,
  onChangeStressAxis,
  onRunStressTest,
}) => {
  const [chartTab, setChartTab] = useState<'fan' | 'hist' | 'stress'>('fan');
  const [overlayIds, setOverlayIds] = useState<string[]>([]);

  // Initialize Fan Chart overlay with top 2-3 results whenever result set changes
  useEffect(() => {
    if (results.length === 0) {
      setOverlayIds([]);
      return;
    }
    setOverlayIds((prev) => {
      const valid = prev.filter((id) => results.some((r) => r.id === id));
      if (valid.length > 0) return valid;
      const top = [...results]
        .sort((a, b) => b.annualNetMedian - a.annualNetMedian)
        .slice(0, Math.min(3, results.length))
        .map((r) => r.id);
      return top;
    });
  }, [results]);

  const toggleOverlay = (id: string) => {
    setOverlayIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id].slice(-5); // up to 5 overlaid cleanly
    });
  };

  // Build unified Fan Chart dataset across overlaid results
  const fanChartData = useMemo(() => {
    const active = results.filter((r) => overlayIds.includes(r.id));
    if (active.length === 0) return [];
    const basePoints = active[0].fanChart;
    return basePoints.map((pt, idx) => {
      const row: Record<string, number | string | [number, number]> = {
        day: pt.day,
        monthLabel: pt.monthLabel,
      };
      active.forEach((res) => {
        const p = res.fanChart[idx];
        if (!p) return;
        row[`${res.id}__p50`] = Math.round(p.p50);
        row[`${res.id}__p10`] = Math.round(p.p10);
        row[`${res.id}__p90`] = Math.round(p.p90);
        row[`${res.id}__band`] = [Math.round(p.p10), Math.round(p.p90)];
      });
      return row;
    });
  }, [results, overlayIds]);

  const activeOverlays = useMemo(
    () => results.filter((r) => overlayIds.includes(r.id)),
    [results, overlayIds]
  );

  const activeHistResult = useMemo(() => {
    if (results.length === 0) return null;
    return results.find((r) => r.id === selectedRowId) ?? results[0];
  }, [results, selectedRowId]);

  // Closest histogram bin labels for $0 and Median ReferenceLine
  const histMarkers = useMemo(() => {
    if (!activeHistResult || activeHistResult.histogram.length === 0) {
      return { zeroLabel: undefined, medianLabel: undefined };
    }
    const bins = activeHistResult.histogram;
    const findClosestLabel = (target: number) => {
      let best = bins[0];
      let bestDist = Math.abs(bins[0].binCenter - target);
      for (const b of bins) {
        const d = Math.abs(b.binCenter - target);
        if (d < bestDist) {
          best = b;
          bestDist = d;
        }
      }
      return best.label;
    };
    return {
      zeroLabel: findClosestLabel(0),
      medianLabel: findClosestLabel(activeHistResult.annualNetMedian),
    };
  }, [activeHistResult]);

  // Stress test Recharts datasets
  const stressEvData = useMemo(() => {
    if (!sensitivityResult) return [];
    return sensitivityResult.points.map((pt) => {
      const row: Record<string, string | number> = { stepLabel: pt.stepLabel };
      for (const f of sensitivityResult.firms) {
        row[f.id] = Math.round(pt.firmMetrics[f.id]?.annualNetMean ?? 0);
      }
      return row;
    });
  }, [sensitivityResult]);

  const stressRiskData = useMemo(() => {
    if (!sensitivityResult) return [];
    return sensitivityResult.points.map((pt) => {
      const row: Record<string, string | number> = { stepLabel: pt.stepLabel };
      for (const f of sensitivityResult.firms) {
        row[f.id] = Number((pt.firmMetrics[f.id]?.negativeYearRiskPct ?? 0).toFixed(1));
      }
      return row;
    });
  }, [sensitivityResult]);

  if (results.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 sm:p-5">
      {/* Chart Selector Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChartTab('fan')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              chartTab === 'fan'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-[#0B0F17] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            Curva de Flujo de Caja (Fan Chart P10–P90)
          </button>
          <button
            type="button"
            onClick={() => setChartTab('hist')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              chartTab === 'hist'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-[#0B0F17] text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart2 className="h-3.5 w-3.5" />
            Histograma de Retorno Anual
          </button>
          <button
            type="button"
            onClick={() => setChartTab('stress')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              chartTab === 'stress'
                ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                : 'bg-[#0B0F17] text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Análisis de Sensibilidad (Stress Test)
          </button>
        </div>

        {chartTab === 'stress' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-700 bg-[#0B0F17] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onChangeStressAxis('winrate')}
                className={`rounded px-2.5 py-1 font-medium ${
                  stressAxis === 'winrate'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Win Rate (-1% a -8%)
              </button>
              <button
                type="button"
                onClick={() => onChangeStressAxis('friction')}
                className={`rounded px-2.5 py-1 font-medium ${
                  stressAxis === 'friction'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Aumento de Costos
              </button>
            </div>
            <button
              type="button"
              disabled={isRunningStress}
              onClick={() => onRunStressTest(stressAxis)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current" />
              {isRunningStress ? 'Calculando...' : 'Correr Stress Test'}
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: FAN CHART */}
      {chartTab === 'fan' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-400">
              Superponé 2 o más prop firms para comparar velocidad de cobro (Mediana) y profundidad
              de rachas (Banda P10–P90) en 12 meses.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {results.map((r, idx) => {
                const active = overlayIds.includes(r.id);
                const color = SERIES_COLORS[idx % SERIES_COLORS.length];
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleOverlay(r.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all ${
                      active
                        ? 'border-slate-600 bg-[#0B0F17] text-slate-100'
                        : 'border-slate-800 bg-transparent text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: active ? color : '#475569' }}
                    />
                    <span>
                      {r.firmLabel}
                      {r.parallelAccounts > 1 ? ` x${r.parallelAccounts}` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-[370px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={fanChartData}
                margin={{ top: 12, right: 18, left: 6, bottom: 4 }}
              >
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="monthLabel"
                  ticks={['Inicio', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12']}
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={{ stroke: '#334155' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatUsdCompact(Number(v))}
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <ReferenceLine y={0} stroke="#64748B" strokeDasharray="4 4" strokeWidth={1.2} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const rawRow = payload[0].payload as Record<string, number>;
                    return (
                      <div className="rounded-lg border border-slate-700 bg-[#0B0F17]/95 p-3 shadow-2xl">
                        <div className="mb-2 border-b border-slate-800 pb-1 font-mono text-xs font-semibold text-slate-200">
                          Horizonte: {label} (Día {rawRow.day})
                        </div>
                        <div className="space-y-2">
                          {activeOverlays.map((res) => {
                            const origIdx = results.findIndex((x) => x.id === res.id);
                            const color = SERIES_COLORS[origIdx % SERIES_COLORS.length];
                            const p50 = rawRow[`${res.id}__p50`];
                            const p10 = rawRow[`${res.id}__p10`];
                            const p90 = rawRow[`${res.id}__p90`];
                            return (
                              <div key={res.id} className="font-mono text-[11px] tabular-nums">
                                <div className="flex items-center gap-1.5 font-sans font-semibold text-slate-200">
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: color }}
                                  />
                                  {res.firmLabel}
                                  {res.parallelAccounts > 1 ? ` (x${res.parallelAccounts})` : ''}
                                </div>
                                <div className="pl-3.5 text-slate-300">
                                  Mediana:{' '}
                                  <strong className="text-emerald-300">
                                    {formatUsd(p50, true)}
                                  </strong>{' '}
                                  <span className="text-slate-500">
                                    | P10: {formatUsd(p10, true)} · P90: {formatUsd(p90, true)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }}
                />
                {activeOverlays.map((res) => {
                  const origIdx = results.findIndex((x) => x.id === res.id);
                  const color = SERIES_COLORS[origIdx % SERIES_COLORS.length];
                  return (
                    <React.Fragment key={res.id}>
                      <Area
                        type="monotone"
                        dataKey={`${res.id}__band`}
                        fill={color}
                        fillOpacity={activeOverlays.length > 2 ? 0.09 : 0.14}
                        stroke="none"
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey={`${res.id}__p50`}
                        name={`${res.firmLabel} (Mediana)`}
                        stroke={color}
                        strokeWidth={2.4}
                        dot={false}
                        activeDot={{ r: 4, fill: color, stroke: '#0B0F17', strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    </React.Fragment>
                  );
                })}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* TAB 2: HISTOGRAM */}
      {chartTab === 'hist' && activeHistResult && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-200">
                Distribución del Resultado Anual Neto · {activeHistResult.firmLabel}
                {activeHistResult.parallelAccounts > 1
                  ? ` (x${activeHistResult.parallelAccounts})`
                  : ''}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                P10: <span className="text-amber-300">{formatUsd(activeHistResult.annualNetP10, true)}</span>{' '}
                · Mediana:{' '}
                <span className="text-emerald-400 font-semibold">
                  {formatUsd(activeHistResult.annualNetMedian, true)}
                </span>{' '}
                · Media: <span className="text-cyan-300">{formatUsd(activeHistResult.annualNetMean, true)}</span>{' '}
                · P90: <span className="text-emerald-300">{formatUsd(activeHistResult.annualNetP90, true)}</span>
              </div>
            </div>

            <select
              value={activeHistResult.id}
              onChange={(e) => onSelectRow(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs text-slate-100"
            >
              {results.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.firmLabel}
                  {r.parallelAccounts > 1 ? ` (x${r.parallelAccounts})` : ''} · {r.strategyTag}
                </option>
              ))}
            </select>
          </div>

          <div className="h-[360px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activeHistResult.histogram}
                margin={{ top: 18, right: 18, left: 6, bottom: 16 }}
              >
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                  axisLine={{ stroke: '#334155' }}
                  interval="preserveStartEnd"
                  minTickGap={22}
                />
                <YAxis
                  tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const bin = payload[0].payload as SimulationResult['histogram'][number];
                    return (
                      <div className="rounded-lg border border-slate-700 bg-[#0B0F17]/95 p-2.5 font-mono text-xs shadow-2xl">
                        <div className="font-semibold text-slate-200">
                          {formatUsd(bin.binStart, true)} a {formatUsd(bin.binEnd, true)}
                        </div>
                        <div className="mt-1 text-emerald-300">
                          Frecuencia: {formatPct(bin.pct, 2)} ({bin.count} caminos)
                        </div>
                      </div>
                    );
                  }}
                />
                {histMarkers.zeroLabel && (
                  <ReferenceLine
                    x={histMarkers.zeroLabel}
                    stroke="#F43F5E"
                    strokeDasharray="4 4"
                    strokeWidth={1.8}
                    label={{
                      value: '$0',
                      position: 'top',
                      fill: '#FDA4AF',
                      fontSize: 11,
                      fontFamily: 'JetBrains Mono',
                    }}
                  />
                )}
                {histMarkers.medianLabel && (
                  <ReferenceLine
                    x={histMarkers.medianLabel}
                    stroke="#10B981"
                    strokeWidth={2}
                    label={{
                      value: `Mediana ${formatUsdCompact(activeHistResult.annualNetMedian, true)}`,
                      position: 'top',
                      fill: '#6EE7B7',
                      fontSize: 11,
                      fontFamily: 'JetBrains Mono',
                    }}
                  />
                )}
                <Bar dataKey="pct" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {activeHistResult.histogram.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.binCenter >= 0 ? '#10B981' : '#F43F5E'}
                      fillOpacity={0.78}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* TAB 3: SENSITIVITY STRESS TEST */}
      {chartTab === 'stress' && (
        <div>
          {!sensitivityResult ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 bg-[#0B0F17] py-12 text-center">
              <ShieldAlert className="mb-2 h-8 w-8 text-amber-400/80" />
              <p className="text-sm font-medium text-slate-200">
                Stress Test de Degradación de Edge y Costos
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                Evaluá qué tan rápido cae el EV/Año y sube el Riesgo de Año Negativo si tu Win Rate
                real baja entre -1% y -8% o si suben comisiones y slippage.
              </p>
              <button
                type="button"
                disabled={isRunningStress}
                onClick={() => onRunStressTest(stressAxis)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {isRunningStress ? 'Calculando en Web Worker...' : 'Ejecutar Análisis de Sensibilidad'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* EV / Year Curve */}
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
                <h4 className="mb-2 text-xs font-semibold text-slate-200">
                  Caída del EV / Año ($) ante{' '}
                  {sensitivityResult.axis === 'winrate'
                    ? 'Degradación de Win Rate'
                    : 'Aumento de Fricción'}
                </h4>
                <div className="h-[310px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={stressEvData}
                      margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="stepLabel"
                        tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      />
                      <YAxis
                        tickFormatter={(v) => formatUsdCompact(Number(v))}
                        tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                        width={60}
                      />
                      <ReferenceLine y={0} stroke="#F43F5E" strokeDasharray="4 4" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0B0F17',
                          borderColor: '#334155',
                          fontSize: 11,
                          fontFamily: 'JetBrains Mono',
                        }}
                        formatter={(val) => formatUsd(Number(val), true)}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {sensitivityResult.firms.map((f, idx) => (
                        <Line
                          key={f.id}
                          type="monotone"
                          dataKey={f.id}
                          name={f.label}
                          stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          isAnimationActive={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Risk of Negative Year Curve */}
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
                <h4 className="mb-2 text-xs font-semibold text-slate-200">
                  Suba del Riesgo de Año Negativo (%) ante Estrés
                </h4>
                <div className="h-[310px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={stressRiskData}
                      margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="stepLabel"
                        tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                        width={46}
                      />
                      <ReferenceLine y={50} stroke="#F59E0B" strokeDasharray="4 4" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0B0F17',
                          borderColor: '#334155',
                          fontSize: 11,
                          fontFamily: 'JetBrains Mono',
                        }}
                        formatter={(val) => `${Number(val).toFixed(1)}%`}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {sensitivityResult.firms.map((f, idx) => (
                        <Line
                          key={f.id}
                          type="monotone"
                          dataKey={f.id}
                          name={f.label}
                          stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          isAnimationActive={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
