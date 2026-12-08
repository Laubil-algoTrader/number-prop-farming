import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  FileUp,
  Layers,
  Plus,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  computeDailyCorrelationMatrix,
  computeDatasetQuickStats,
  computeStrategySummary,
  parseHistoricalCsv,
} from '../engine/strategy';
import { buildSampleHistoricalDatasets } from '../engine/presets';
import {
  DiscreteOutcome,
  HistoricalStrategyDataset,
  StrategyConfig,
} from '../types/quant';
import { formatPct, formatR, getSemanticValueClass } from '../utils/format';
import { MetricTooltip } from './MetricTooltip';

interface StrategyModuleProps {
  strategy: StrategyConfig;
  onChange: (next: StrategyConfig) => void;
  onRunSimulation: () => void;
}

export const StrategyModule: React.FC<StrategyModuleProps> = ({
  strategy,
  onChange,
  onRunSimulation,
}) => {
  const [pasteName, setPasteName] = useState('Mi Estrategia CSV');
  const [pasteUsdPerR, setPasteUsdPerR] = useState(400);
  const [pasteText, setPasteText] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const referenceRisk =
    strategy.evalRiskUnit === 'usd' ? strategy.evalRiskValue : 50000 * (strategy.evalRiskValue / 100);

  const summary = useMemo(
    () => computeStrategySummary(strategy, referenceRisk),
    [strategy, referenceRisk]
  );

  const corrData = useMemo(
    () => computeDailyCorrelationMatrix(strategy.historicalDatasets),
    [strategy.historicalDatasets]
  );

  const patch = (partial: Partial<StrategyConfig>) => onChange({ ...strategy, ...partial });

  const updateDiscreteRow = (idx: number, field: keyof DiscreteOutcome, val: string | number) => {
    const next = strategy.discreteOutcomes.map((row, i) =>
      i === idx ? { ...row, [field]: val } : row
    );
    patch({ discreteOutcomes: next });
  };

  const addDiscreteRow = () => {
    patch({
      discreteOutcomes: [
        ...strategy.discreteOutcomes,
        {
          id: `out-${Date.now()}`,
          label: 'Escenario extra',
          probPct: 10,
          rValue: 0.5,
        },
      ],
    });
  };

  const removeDiscreteRow = (idx: number) => {
    if (strategy.discreteOutcomes.length <= 2) return;
    patch({
      discreteOutcomes: strategy.discreteOutcomes.filter((_, i) => i !== idx),
    });
  };

  const normalizeDiscreteProbs = () => {
    const total = strategy.discreteOutcomes.reduce((a, b) => a + Math.max(0, b.probPct), 0);
    if (total <= 0) return;
    patch({
      discreteOutcomes: strategy.discreteOutcomes.map((o) => ({
        ...o,
        probPct: Number(((Math.max(0, o.probPct) / total) * 100).toFixed(1)),
      })),
    });
  };

  const handleImportCsvContent = (name: string, text: string, usdPerR: number) => {
    const parsed = parseHistoricalCsv(text, usdPerR);
    if (parsed.trades.length === 0) {
      setImportFeedback(parsed.warnings.join(' '));
      return;
    }
    const newDs: HistoricalStrategyDataset = {
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || `Estrategia ${strategy.historicalDatasets.length + 1}`,
      enabled: true,
      sourceUnit: parsed.detectedUnit,
      usdPerR,
      trades: parsed.trades,
    };
    patch({
      historicalDatasets: [...strategy.historicalDatasets, newDs],
    });
    setImportFeedback(
      `Importada "${newDs.name}": ${parsed.trades.length} operaciones (${parsed.detectedUnit === 'usd' ? 'USD → R' : 'R directo'}). ${parsed.warnings.join(' ')}`
    );
    setPasteText('');
  };

  const handleFileUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const cleanName = file.name.replace(/\.(csv|tsv|txt)$/i, '');
          handleImportCsvContent(cleanName, reader.result, pasteUsdPerR);
        }
      };
      reader.readAsText(file);
    });
  };

  const discreteSum = strategy.discreteOutcomes.reduce((a, b) => a + (Number(b.probPct) || 0), 0);

  return (
    <div className="space-y-5">
      {/* Live Quant Edge Summary Banner */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Resumen Cuantitativo en Vivo de la Estrategia
            </h2>
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
              {strategy.mode === 'parametric' ? 'Modo Paramétrico' : 'Histórico · Block Bootstrap'}
            </span>
          </div>

          {/* Mode switcher */}
          <div className="flex items-center rounded-lg border border-slate-700/80 bg-[#0B0F17] p-0.5">
            <button
              type="button"
              onClick={() => patch({ mode: 'parametric' })}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                strategy.mode === 'parametric'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Modo 1: Paramétrico
            </button>
            <button
              type="button"
              onClick={() => patch({ mode: 'historical' })}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                strategy.mode === 'historical'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              Modo 2: Histórico CSV &amp; Combinador
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-slate-800/80 bg-[#0B0F17] p-3">
            <div className="flex items-center text-[11px] text-slate-400">
              Expectancy Bruto
              <MetricTooltip metricKey="expectancyR" />
            </div>
            <div
              className={`mt-1 font-mono text-lg font-bold ${getSemanticValueClass(
                summary.grossExpectancyR
              )}`}
            >
              {formatR(summary.grossExpectancyR, 3)}
            </div>
            <div className="font-mono text-[10px] text-slate-500">antes de fricción/haircut</div>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-[#0B0F17] p-3">
            <div className="flex items-center text-[11px] text-slate-400">
              Expectancy Neto
              <MetricTooltip metricKey="expectancyR" />
            </div>
            <div
              className={`mt-1 font-mono text-lg font-bold ${getSemanticValueClass(
                summary.netExpectancyR
              )}`}
            >
              {formatR(summary.netExpectancyR, 3)}
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              ref. riesgo ${Math.round(referenceRisk)}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-[#0B0F17] p-3">
            <div className="flex items-center text-[11px] text-slate-400">
              Profit Factor (Neto)
              <MetricTooltip metricKey="profitFactor" />
            </div>
            <div
              className={`mt-1 font-mono text-lg font-bold ${
                summary.netProfitFactor >= 1.25
                  ? 'text-emerald-400'
                  : summary.netProfitFactor >= 1
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
            >
              {summary.netProfitFactor.toFixed(2)}
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              Bruto: {summary.grossProfitFactor.toFixed(2)}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-[#0B0F17] p-3">
            <div className="flex items-center text-[11px] text-slate-400">
              Kelly Teórico
              <MetricTooltip metricKey="kelly" />
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-cyan-300">
              {formatPct(summary.theoreticalKellyPct, 1)}
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              Half-Kelly: {formatPct(summary.halfKellyPct, 1)}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-[#0B0F17] p-3">
            <div className="text-[11px] text-slate-400">WR Efectivo / R:R</div>
            <div className="mt-1 font-mono text-lg font-bold text-slate-100">
              {formatPct(summary.effectiveWinRatePct, 1)}
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              +{summary.avgWinR.toFixed(2)}R / -{summary.avgLossR.toFixed(2)}R
            </div>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-[#0B0F17] p-3">
            <div className="text-[11px] text-slate-400">Actividad / Muestra</div>
            <div className="mt-1 font-mono text-lg font-bold text-slate-100">
              {summary.avgTradesPerDay.toFixed(1)}
              <span className="ml-1 text-xs font-normal text-slate-400">tr/día</span>
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              {strategy.mode === 'historical'
                ? `${summary.sampleSize ?? 0} trades · ${summary.tradingDaysCount ?? 0} días`
                : `Máx ${strategy.maxTradesPerDay}/día (${strategy.tradeFreqMode === 'poisson' ? 'Poisson' : 'Fijo'})`}
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-column configuration area */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Core Return Source (Parametric OR Historical) */}
        <div className="space-y-5 xl:col-span-7">
          {strategy.mode === 'parametric' ? (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  Parámetros de Retorno y Distribución
                </h3>
                <div className="flex rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5 text-[11px]">
                  {(
                    [
                      ['simple', 'Binomial'],
                      ['normal', 'Con Dispersión (σ)'],
                      ['discrete', 'Discreta (3–4+)'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => patch({ distributionMode: val })}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        strategy.distributionMode === val
                          ? 'bg-slate-800 text-emerald-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {strategy.distributionMode !== 'discrete' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 flex justify-between text-xs text-slate-300">
                        <span>Win Rate (%)</span>
                        <span className="font-mono font-semibold text-emerald-400">
                          {strategy.winRatePct.toFixed(1)}%
                        </span>
                      </label>
                      <input
                        type="range"
                        min={15}
                        max={85}
                        step={0.5}
                        value={strategy.winRatePct}
                        onChange={(e) => patch({ winRatePct: Number(e.target.value) })}
                        className="w-full"
                      />
                      <input
                        type="number"
                        min={1}
                        max={99}
                        step={0.5}
                        value={strategy.winRatePct}
                        onChange={(e) =>
                          patch({
                            winRatePct: Math.max(1, Math.min(99, Number(e.target.value) || 1)),
                          })
                        }
                        className="mt-1.5 w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 flex justify-between text-xs text-slate-300">
                        <span>Ganancia Promedio (R)</span>
                        <span className="font-mono font-semibold text-emerald-400">
                          +{strategy.avgWinR.toFixed(2)}R
                        </span>
                      </label>
                      <input
                        type="range"
                        min={0.4}
                        max={5}
                        step={0.05}
                        value={strategy.avgWinR}
                        onChange={(e) => patch({ avgWinR: Number(e.target.value) })}
                        className="w-full"
                      />
                      <input
                        type="number"
                        min={0.1}
                        max={20}
                        step={0.05}
                        value={strategy.avgWinR}
                        onChange={(e) =>
                          patch({ avgWinR: Math.max(0.1, Number(e.target.value) || 0.1) })
                        }
                        className="mt-1.5 w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 flex justify-between text-xs text-slate-300">
                        <span>Pérdida Promedio (R)</span>
                        <span className="font-mono font-semibold text-rose-400">
                          -{strategy.avgLossR.toFixed(2)}R
                        </span>
                      </label>
                      <input
                        type="range"
                        min={0.5}
                        max={2}
                        step={0.05}
                        value={strategy.avgLossR}
                        onChange={(e) => patch({ avgLossR: Number(e.target.value) })}
                        className="w-full"
                      />
                      <input
                        type="number"
                        min={0.1}
                        max={10}
                        step={0.05}
                        value={strategy.avgLossR}
                        onChange={(e) =>
                          patch({ avgLossR: Math.max(0.1, Number(e.target.value) || 1) })
                        }
                        className="mt-1.5 w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                      />
                    </div>
                  </div>

                  {strategy.distributionMode === 'normal' && (
                    <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs text-slate-300">
                          Desviación Estándar R Ganador (σ+)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={3}
                          step={0.05}
                          value={strategy.winRStd}
                          onChange={(e) =>
                            patch({ winRStd: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                        />
                        <p className="mt-1 text-[10px] text-slate-500">
                          Captura TPs parciales, runners y variabilidad de salidas ganadoras.
                        </p>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-slate-300">
                          Desviación Estándar R Perdedor (σ-)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={2}
                          step={0.02}
                          value={strategy.lossRStd}
                          onChange={(e) =>
                            patch({ lossRStd: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                        />
                        <p className="mt-1 text-[10px] text-slate-500">
                          Modela cortes tempranos y deslizamiento negativo de stop-loss.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>
                      Configurá resultados discretos (TP completo, BE, SL, Slippage extremo).
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-xs font-semibold ${
                          Math.abs(discreteSum - 100) < 0.2 ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        Suma: {discreteSum.toFixed(1)}%
                      </span>
                      {Math.abs(discreteSum - 100) >= 0.2 && (
                        <button
                          type="button"
                          onClick={normalizeDiscreteProbs}
                          className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-amber-500/20"
                        >
                          Normalizar a 100%
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {strategy.discreteOutcomes.map((row, idx) => (
                      <div
                        key={row.id}
                        className="grid grid-cols-12 items-center gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] p-2"
                      >
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) => updateDiscreteRow(idx, 'label', e.target.value)}
                          className="col-span-5 rounded border border-slate-700 bg-[#111827] px-2 py-1 text-xs text-slate-100"
                          placeholder="Etiqueta"
                        />
                        <div className="col-span-3 flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            value={row.probPct}
                            onChange={(e) =>
                              updateDiscreteRow(idx, 'probPct', Number(e.target.value) || 0)
                            }
                            className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                          />
                          <span className="text-[11px] text-slate-400">%</span>
                        </div>
                        <div className="col-span-3 flex items-center gap-1">
                          <input
                            type="number"
                            step={0.1}
                            value={row.rValue}
                            onChange={(e) =>
                              updateDiscreteRow(idx, 'rValue', Number(e.target.value) || 0)
                            }
                            className={`w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs ${
                              row.rValue > 0
                                ? 'text-emerald-400'
                                : row.rValue < 0
                                  ? 'text-rose-400'
                                  : 'text-slate-300'
                            }`}
                          />
                          <span className="text-[11px] text-slate-400">R</span>
                        </div>
                        <div className="col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeDiscreteRow(idx)}
                            disabled={strategy.discreteOutcomes.length <= 2}
                            className="rounded p-1 text-slate-500 hover:text-rose-400 disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={addDiscreteRow}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar resultado discreto
                  </button>
                </div>
              )}

              {/* Trade frequency & Circuit breaker */}
              <div className="mt-5 border-t border-slate-800 pt-4">
                <h4 className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Frecuencia Operativa y Freno Diario (Circuit Breaker)
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">Distribución / día</label>
                    <select
                      value={strategy.tradeFreqMode}
                      onChange={(e) =>
                        patch({ tradeFreqMode: e.target.value as 'fixed' | 'poisson' })
                      }
                      className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="poisson">Poisson (realista)</option>
                      <option value="fixed">Fija exacta</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">Trades prom. / día</label>
                    <input
                      type="number"
                      min={0.2}
                      max={20}
                      step={0.1}
                      value={strategy.avgTradesPerDay}
                      onChange={(e) =>
                        patch({ avgTradesPerDay: Math.max(0.2, Number(e.target.value) || 1) })
                      }
                      className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">Máximo trades / día</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      step={1}
                      value={strategy.maxTradesPerDay}
                      onChange={(e) =>
                        patch({ maxTradesPerDay: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-300">
                      Cortar tras X pérdidas/día
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={1}
                      value={strategy.dailyConsecutiveLossLimit}
                      onChange={(e) =>
                        patch({
                          dailyConsecutiveLossLimit: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                    />
                    <span className="text-[10px] text-slate-500">0 = desactivado</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* MODE 2: Historical CSV + Strategy Combiner */
            <div className="space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                    <Layers className="h-4 w-4 text-emerald-400" />
                    Histórico Real (CSV) + Combinador de Estrategias
                  </h3>
                  <p className="text-xs text-slate-400">
                    Respetá el calendario real de fechas y usá Block Bootstrap para capturar rachas
                    y correlación diaria.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => patch({ historicalDatasets: buildSampleHistoricalDatasets() })}
                  className="rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300"
                >
                  Cargar ejemplos (NQ + ES)
                </button>
              </div>

              {/* Bootstrap & Comparison controls */}
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 flex items-center text-xs text-slate-300">
                    Modo de Comparación del Combinador
                  </label>
                  <select
                    value={strategy.historicalCompareMode}
                    onChange={(e) =>
                      patch({
                        historicalCompareMode: e.target.value as 'combined_only' | 'compare_all',
                      })
                    }
                    className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="compare_all">
                      Comparar Estrategia A sola, B sola y Combinadas (&quot;Juntas&quot;)
                    </option>
                    <option value="combined_only">Solo cartera combinada activa</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 flex items-center text-xs text-slate-300">
                    Tamaño de Bloque (Block Bootstrap)
                    <MetricTooltip metricKey="blockBootstrap" />
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={1}
                      value={strategy.blockBootstrapDays}
                      onChange={(e) => patch({ blockBootstrapDays: Number(e.target.value) })}
                      className="flex-1"
                    />
                    <span className="w-20 text-right font-mono text-xs text-emerald-400">
                      {strategy.blockBootstrapDays === 1
                        ? '1 día'
                        : strategy.blockBootstrapDays === 5
                          ? '5 días (1 sem)'
                          : `${strategy.blockBootstrapDays} días`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Loaded Strategies List */}
              <div className="space-y-2">
                {strategy.historicalDatasets.map((ds) => {
                  const st = computeDatasetQuickStats(ds);
                  return (
                    <div
                      key={ds.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 transition-colors ${
                        ds.enabled
                          ? 'border-emerald-500/35 bg-emerald-500/5'
                          : 'border-slate-800 bg-[#0B0F17] opacity-65'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={ds.enabled}
                          onChange={(e) =>
                            patch({
                              historicalDatasets: strategy.historicalDatasets.map((item) =>
                                item.id === ds.id ? { ...item, enabled: e.target.checked } : item
                              ),
                            })
                          }
                          className="h-4 w-4 accent-emerald-500"
                        />
                        <div>
                          <div className="text-xs font-semibold text-slate-100">{ds.name}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {st.tradesCount} trades · {st.daysCount} días ({st.dateRange})
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                        <div>
                          <span className="text-[10px] text-slate-500">WR </span>
                          <span className="text-slate-200">{st.winRatePct.toFixed(1)}%</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500">Exp </span>
                          <span className={getSemanticValueClass(st.expectancyR)}>
                            {formatR(st.expectancyR, 2)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500">PF </span>
                          <span className="text-slate-200">{st.profitFactor.toFixed(2)}</span>
                        </div>
                        {ds.sourceUnit === 'usd' && (
                          <label className="flex items-center gap-1 rounded border border-slate-700 bg-[#111827] px-1.5 py-0.5 text-[10px] text-slate-300">
                            1R=$
                            <input
                              type="number"
                              min={10}
                              step={50}
                              value={ds.usdPerR}
                              onChange={(e) =>
                                patch({
                                  historicalDatasets: strategy.historicalDatasets.map((item) =>
                                    item.id === ds.id
                                      ? { ...item, usdPerR: Math.max(10, Number(e.target.value) || 100) }
                                      : item
                                  ),
                                })
                              }
                              className="w-12 bg-transparent font-mono text-emerald-300 focus:outline-none"
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            patch({
                              historicalDatasets: strategy.historicalDatasets.filter(
                                (item) => item.id !== ds.id
                              ),
                            })
                          }
                          className="rounded p-1 text-slate-500 hover:text-rose-400"
                          title="Eliminar histórico"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Daily Correlation Matrix (when >=2 datasets) */}
              {corrData.names.length >= 2 && (
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      Matriz de Correlación Diaria (Calendario Compartido: {corrData.sharedDays}{' '}
                      días)
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Baja correlación = mejor diversificación de drawdown
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full font-mono text-[11px]">
                      <thead>
                        <tr className="text-slate-400">
                          <th className="py-1 pr-2 text-left font-normal">Sistema</th>
                          {corrData.names.map((n, idx) => (
                            <th key={idx} className="px-2 py-1 text-center font-normal">
                              S{idx + 1}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {corrData.names.map((n, i) => (
                          <tr key={i} className="border-t border-slate-800/70">
                            <td className="max-w-[180px] truncate py-1.5 pr-2 text-slate-300">
                              S{i + 1}: {n}
                            </td>
                            {corrData.matrix[i].map((val, j) => (
                              <td
                                key={j}
                                className={`px-2 py-1.5 text-center font-semibold ${
                                  i === j
                                    ? 'text-slate-500'
                                    : Math.abs(val) < 0.25
                                      ? 'text-emerald-400'
                                      : Math.abs(val) < 0.55
                                        ? 'text-amber-300'
                                        : 'text-rose-400'
                                }`}
                              >
                                {val.toFixed(2)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Upload / Paste CSV Box */}
              <div className="rounded-lg border border-dashed border-slate-700 bg-[#0B0F17] p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Subir archivo CSV o Pegar Histórico
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => csvInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      Subir CSV(s)
                    </button>
                    <input
                      ref={csvInputRef}
                      type="file"
                      multiple
                      accept=".csv,.tsv,.txt"
                      className="hidden"
                      onChange={(e) => {
                        handleFileUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={pasteName}
                    onChange={(e) => setPasteName(e.target.value)}
                    placeholder="Nombre de la estrategia"
                    className="sm:col-span-2 rounded border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100"
                  />
                  <label className="flex items-center gap-1.5 rounded border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-400">
                    <span>1R si USD:</span>
                    <input
                      type="number"
                      min={10}
                      step={50}
                      value={pasteUsdPerR}
                      onChange={(e) => setPasteUsdPerR(Math.max(10, Number(e.target.value) || 400))}
                      className="w-full bg-transparent font-mono text-slate-100 focus:outline-none"
                    />
                  </label>
                </div>

                <textarea
                  rows={3}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`fecha,pnl_r\n2025-02-03,1.8\n2025-02-03,-1.0\n2025-02-04,2.1`}
                  className="w-full rounded-md border border-slate-700 bg-[#111827] p-2 font-mono text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none"
                />

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-500">
                    Columnas aceptadas: <code>fecha</code> + <code>pnl_r</code> o{' '}
                    <code>pnl_usd</code> (separado por coma, punto y coma o tab).
                  </span>
                  <button
                    type="button"
                    disabled={!pasteText.trim()}
                    onClick={() => handleImportCsvContent(pasteName, pasteText, pasteUsdPerR)}
                    className="rounded-md bg-slate-800 px-3 py-1 text-xs font-medium text-emerald-300 hover:bg-slate-700 disabled:opacity-40"
                  >
                    Agregar desde texto
                  </button>
                </div>

                {importFeedback && (
                  <div className="mt-2 rounded border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-cyan-300">
                    {importFeedback}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Differentiated Risk + Friction & Reality Check */}
        <div className="space-y-5 xl:col-span-5">
          {/* Differentiated Risk */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="mb-1 text-sm font-semibold text-slate-100">
              Riesgo Diferenciado por Etapa
            </h3>
            <p className="mb-4 text-xs text-slate-400">
              Separar el riesgo en evaluación vs. cuenta fondeada es la palanca matemática más
              fuerte en prop firms.
            </p>

            <div className="space-y-4">
              {/* Eval Risk */}
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">
                    Riesgo por trade en Evaluación
                  </span>
                  <div className="flex rounded border border-slate-700 text-[10px]">
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          evalRiskUnit: 'pct',
                          evalRiskValue: strategy.evalRiskUnit === 'usd' ? 1.0 : strategy.evalRiskValue,
                        })
                      }
                      className={`px-2 py-0.5 ${
                        strategy.evalRiskUnit === 'pct'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400'
                      }`}
                    >
                      % Cuenta
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          evalRiskUnit: 'usd',
                          evalRiskValue: strategy.evalRiskUnit === 'pct' ? 500 : strategy.evalRiskValue,
                        })
                      }
                      className={`px-2 py-0.5 ${
                        strategy.evalRiskUnit === 'usd'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400'
                      }`}
                    >
                      USD fijos
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={strategy.evalRiskUnit === 'pct' ? 0.2 : 50}
                    max={strategy.evalRiskUnit === 'pct' ? 4.0 : 2500}
                    step={strategy.evalRiskUnit === 'pct' ? 0.05 : 25}
                    value={strategy.evalRiskValue}
                    onChange={(e) => patch({ evalRiskValue: Number(e.target.value) })}
                    className="flex-1"
                  />
                  <input
                    type="number"
                    min={0.05}
                    step={strategy.evalRiskUnit === 'pct' ? 0.05 : 25}
                    value={strategy.evalRiskValue}
                    onChange={(e) =>
                      patch({ evalRiskValue: Math.max(0.05, Number(e.target.value) || 0.1) })
                    }
                    className="w-24 rounded border border-slate-700 bg-[#111827] px-2 py-1 text-right font-mono text-xs text-emerald-300"
                  />
                </div>
              </div>

              {/* Funded Risk */}
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">
                    Riesgo por trade en Fondeada
                  </span>
                  <div className="flex rounded border border-slate-700 text-[10px]">
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          fundedRiskUnit: 'pct',
                          fundedRiskValue:
                            strategy.fundedRiskUnit === 'usd' ? 0.5 : strategy.fundedRiskValue,
                          fundedPostBufferRiskValue:
                            strategy.fundedRiskUnit === 'usd'
                              ? 0.35
                              : strategy.fundedPostBufferRiskValue,
                        })
                      }
                      className={`px-2 py-0.5 ${
                        strategy.fundedRiskUnit === 'pct'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400'
                      }`}
                    >
                      % Cuenta
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          fundedRiskUnit: 'usd',
                          fundedRiskValue:
                            strategy.fundedRiskUnit === 'pct' ? 250 : strategy.fundedRiskValue,
                          fundedPostBufferRiskValue:
                            strategy.fundedRiskUnit === 'pct'
                              ? 175
                              : strategy.fundedPostBufferRiskValue,
                        })
                      }
                      className={`px-2 py-0.5 ${
                        strategy.fundedRiskUnit === 'usd'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400'
                      }`}
                    >
                      USD fijos
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={strategy.fundedRiskUnit === 'pct' ? 0.1 : 25}
                    max={strategy.fundedRiskUnit === 'pct' ? 2.5 : 1500}
                    step={strategy.fundedRiskUnit === 'pct' ? 0.05 : 25}
                    value={strategy.fundedRiskValue}
                    onChange={(e) => patch({ fundedRiskValue: Number(e.target.value) })}
                    className="flex-1"
                  />
                  <input
                    type="number"
                    min={0.05}
                    step={strategy.fundedRiskUnit === 'pct' ? 0.05 : 25}
                    value={strategy.fundedRiskValue}
                    onChange={(e) =>
                      patch({ fundedRiskValue: Math.max(0.05, Number(e.target.value) || 0.1) })
                    }
                    className="w-24 rounded border border-slate-700 bg-[#111827] px-2 py-1 text-right font-mono text-xs text-cyan-300"
                  />
                </div>

                {/* Reduce risk after buffer / trailing lock */}
                <div className="mt-3 border-t border-slate-800/80 pt-3">
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-300">
                    <span>Reducir riesgo tras congelar trailing / completar buffer</span>
                    <input
                      type="checkbox"
                      checked={strategy.reduceRiskAfterBuffer}
                      onChange={(e) => patch({ reduceRiskAfterBuffer: e.target.checked })}
                      className="h-4 w-4 accent-emerald-500"
                    />
                  </label>
                  {strategy.reduceRiskAfterBuffer && (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        Nuevo riesgo post-buffer ({strategy.fundedRiskUnit === 'pct' ? '%' : 'USD'}):
                      </span>
                      <input
                        type="number"
                        min={0.05}
                        step={strategy.fundedRiskUnit === 'pct' ? 0.05 : 25}
                        value={strategy.fundedPostBufferRiskValue}
                        onChange={(e) =>
                          patch({
                            fundedPostBufferRiskValue: Math.max(
                              0.05,
                              Number(e.target.value) || 0.05
                            ),
                          })
                        }
                        className="w-24 rounded border border-slate-700 bg-[#111827] px-2 py-1 text-right font-mono text-xs text-emerald-300"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Friction & Reality Check */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="mb-4 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Fricción y Estrés (Reality Check)
              </h3>
            </div>

            <div className="space-y-4">
              {/* Commission + Slippage */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs text-slate-300">Comisión + Slippage por operación</span>
                  <div className="flex rounded border border-slate-700 text-[10px]">
                    <button
                      type="button"
                      onClick={() => patch({ frictionUnit: 'usd', frictionValue: 12 })}
                      className={`px-2 py-0.5 ${
                        strategy.frictionUnit === 'usd'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'text-slate-400'
                      }`}
                    >
                      USD
                    </button>
                    <button
                      type="button"
                      onClick={() => patch({ frictionUnit: 'r', frictionValue: 0.03 })}
                      className={`px-2 py-0.5 ${
                        strategy.frictionUnit === 'r'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'text-slate-400'
                      }`}
                    >
                      Fracción de R
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  step={strategy.frictionUnit === 'usd' ? 1 : 0.01}
                  value={strategy.frictionValue}
                  onChange={(e) =>
                    patch({ frictionValue: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </div>

              {/* Haircut Slider */}
              <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="flex items-center text-xs font-medium text-amber-200">
                    Degradación de Edge (Haircut)
                    <MetricTooltip metricKey="haircut" />
                  </span>
                  <span className="font-mono text-xs font-bold text-amber-300">
                    -{strategy.haircutPct.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={0.5}
                  value={strategy.haircutPct}
                  onChange={(e) => patch({ haircutPct: Number(e.target.value) })}
                  className="w-full"
                />
                <div className="mt-2 flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Aplicar sobre:</span>
                  <div className="flex gap-2">
                    <label className="flex cursor-pointer items-center gap-1 text-slate-300">
                      <input
                        type="radio"
                        checked={strategy.haircutMode === 'winrate'}
                        onChange={() => patch({ haircutMode: 'winrate' })}
                        className="accent-amber-400"
                      />
                      Win Rate (pp)
                    </label>
                    <label className="flex cursor-pointer items-center gap-1 text-slate-300">
                      <input
                        type="radio"
                        checked={strategy.haircutMode === 'expectancy'}
                        onChange={() => patch({ haircutMode: 'expectancy' })}
                        className="accent-amber-400"
                      />
                      Expectancy (%)
                    </label>
                  </div>
                </div>
              </div>

              {/* Markov Autocorrelation */}
              {strategy.mode === 'parametric' && (
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="flex items-center text-xs font-medium text-slate-200">
                      Autocorrelación de Rachas (Markov)
                      <MetricTooltip metricKey="markov" />
                    </span>
                    <span className="font-mono text-xs font-semibold text-cyan-300">
                      ρ = {strategy.streakAutocorrelation.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.05}
                    value={strategy.streakAutocorrelation}
                    onChange={(e) => patch({ streakAutocorrelation: Number(e.target.value) })}
                    className="w-full"
                  />
                  <div className="mt-1.5 flex justify-between font-mono text-[10px] text-slate-400">
                    <span>
                      {strategy.streakAutocorrelation <= 0.01
                        ? 'i.i.d. puro (sin memoria)'
                        : `Régimen Bueno: ${summary.markovGoodWrPct?.toFixed(1)}% · Malo: ${summary.markovBadWrPct?.toFixed(1)}%`}
                    </span>
                    <span>Promedio intacto</span>
                  </div>
                </div>
              )}

              {summary.netExpectancyR <= 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>
                    Atención: con los parámetros actuales de fricción y haircut, el Expectancy neto
                    es ≤ 0R. Toda prop firm tendrá EV negativo a largo plazo.
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={onRunSimulation}
                className="w-full rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                Aplicar Estrategia y Simular Dashboard
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
