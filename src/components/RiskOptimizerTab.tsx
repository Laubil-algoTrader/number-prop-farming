import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Flame, Play, Sparkles, Square, Star } from 'lucide-react';
import { resolveAmount } from '../engine/simulator';
import {
  HeatmapCell,
  HeatmapConfig,
  HeatmapMetric,
  HeatmapResult,
  PropFirmConfig,
  RiskUnit,
} from '../types/quant';
import { formatPct, formatRatio, formatUsd, formatUsdCompact } from '../utils/format';

interface RiskOptimizerTabProps {
  firms: PropFirmConfig[];
  heatmapResult: HeatmapResult | null;
  isRunning: boolean;
  progress: { percent: number; label: string } | null;
  onRunHeatmap: (firm: PropFirmConfig, config: HeatmapConfig) => void;
  onCancel: () => void;
  onApplyOptimalRisk: (evalRisk: number, fundedRisk: number, unit: RiskUnit) => void;
}

function getSuggestedRanges(firm: PropFirmConfig, unit: RiskUnit) {
  const evalDd = resolveAmount(
    firm.evalDrawdown.maxDrawdown,
    firm.evalDrawdown.maxDrawdownUnit,
    firm.accountSize
  );
  const fundedDd = resolveAmount(
    firm.fundedDrawdown.maxDrawdown,
    firm.fundedDrawdown.maxDrawdownUnit,
    firm.accountSize
  );
  if (unit === 'pct') {
    const ddPct = (evalDd / firm.accountSize) * 100;
    const fDdPct = (fundedDd / firm.accountSize) * 100;
    return {
      evalMin: Number(Math.max(0.25, ddPct * 0.1).toFixed(2)),
      evalMax: Number(Math.min(5.0, ddPct * 0.45).toFixed(2)),
      fundedMin: Number(Math.max(0.15, fDdPct * 0.06).toFixed(2)),
      fundedMax: Number(Math.min(3.0, fDdPct * 0.3).toFixed(2)),
    };
  }
  return {
    evalMin: Math.max(50, Math.round((evalDd * 0.1) / 25) * 25),
    evalMax: Math.max(200, Math.round((evalDd * 0.45) / 25) * 25),
    fundedMin: Math.max(50, Math.round((fundedDd * 0.06) / 25) * 25),
    fundedMax: Math.max(150, Math.round((fundedDd * 0.3) / 25) * 25),
  };
}

function getCellValue(cell: HeatmapCell, metric: HeatmapMetric): number {
  return cell[metric];
}

function formatCellValue(val: number, metric: HeatmapMetric): string {
  if (metric === 'annualNetMean') return formatUsdCompact(val, true);
  if (metric === 'roiPerAccountPct') return `${val >= 0 ? '+' : ''}${Math.round(val)}%`;
  return `${val.toFixed(2)}x`;
}

/** Smooth quantitative heatmap color scale (rose -> slate -> amber -> emerald) */
function computeHeatColor(value: number, minVal: number, maxVal: number): string {
  if (value <= 0) {
    const negRatio = minVal < 0 ? Math.min(1, Math.abs(value) / Math.max(1, Math.abs(minVal))) : 0.5;
    const alpha = 0.18 + negRatio * 0.48;
    return `rgba(244, 63, 94, ${alpha.toFixed(2)})`;
  }
  const posRatio = maxVal > 0 ? Math.min(1, value / maxVal) : 0;
  if (posRatio < 0.45) {
    const t = posRatio / 0.45;
    // amber-ish to soft teal
    const r = Math.round(245 - t * 200);
    const g = Math.round(158 + t * 27);
    const b = Math.round(11 + t * 118);
    return `rgba(${r}, ${g}, ${b}, ${(0.18 + t * 0.22).toFixed(2)})`;
  }
  const t = (posRatio - 0.45) / 0.55;
  const alpha = 0.32 + t * 0.52;
  return `rgba(16, 185, 129, ${alpha.toFixed(2)})`;
}

export const RiskOptimizerTab: React.FC<RiskOptimizerTabProps> = ({
  firms,
  heatmapResult,
  isRunning,
  progress,
  onRunHeatmap,
  onCancel,
  onApplyOptimalRisk,
}) => {
  const [firmId, setFirmId] = useState<string>(firms[3]?.id ?? firms[0]?.id ?? '');
  const [riskUnit, setRiskUnit] = useState<RiskUnit>('usd');
  const [evalMin, setEvalMin] = useState(200);
  const [evalMax, setEvalMax] = useState(900);
  const [fundedMin, setFundedMin] = useState(125);
  const [fundedMax, setFundedMax] = useState(600);
  const [gridSize, setGridSize] = useState(6);
  const [iterationsPerCell, setIterationsPerCell] = useState(800);
  const [metric, setMetric] = useState<HeatmapMetric>('annualNetMean');
  const [inspectedCell, setInspectedCell] = useState<HeatmapCell | null>(null);
  const [appliedToast, setAppliedToast] = useState(false);

  const selectedFirm = useMemo(
    () => firms.find((f) => f.id === firmId) ?? firms[0],
    [firms, firmId]
  );

  useEffect(() => {
    if (!selectedFirm) return;
    const s = getSuggestedRanges(selectedFirm, riskUnit);
    setEvalMin(s.evalMin);
    setEvalMax(s.evalMax);
    setFundedMin(s.fundedMin);
    setFundedMax(s.fundedMax);
  }, [selectedFirm?.id, riskUnit]);

  const { optimalCell, minVal, maxVal } = useMemo(() => {
    if (!heatmapResult || heatmapResult.cells.length === 0) {
      return { optimalCell: null as HeatmapCell | null, minVal: 0, maxVal: 0 };
    }
    let best: HeatmapCell | null = null;
    let bestScore = -Infinity;
    let lo = Infinity;
    let hi = -Infinity;
    for (const row of heatmapResult.cells) {
      for (const cell of row) {
        const v = getCellValue(cell, metric);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        if (v > bestScore) {
          bestScore = v;
          best = cell;
        }
      }
    }
    return { optimalCell: best, minVal: lo, maxVal: hi };
  }, [heatmapResult, metric]);

  const activeInspection = inspectedCell ?? optimalCell;

  const handleRun = () => {
    if (!selectedFirm) return;
    setInspectedCell(null);
    onRunHeatmap(selectedFirm, {
      firmId: selectedFirm.id,
      riskUnit,
      evalMin: Math.min(evalMin, evalMax),
      evalMax: Math.max(evalMin, evalMax),
      fundedMin: Math.min(fundedMin, fundedMax),
      fundedMax: Math.max(fundedMin, fundedMax),
      gridSize,
      iterationsPerCell,
    });
  };

  return (
    <div className="space-y-5">
      {/* Configuration Bar */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Flame className="h-4 w-4 text-emerald-400" />
              Optimizador de Riesgo · Heatmap Evaluación (X) vs. Fondeada (Y)
            </h2>
            <p className="text-xs text-slate-400">
              Barrido automático en Web Worker sobre {gridSize * gridSize} combinaciones de riesgo
              para hallar el punto óptimo matemático.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isRunning ? (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Cancelar
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRun}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Optimizar Grilla ({gridSize}×{gridSize})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-[11px] text-slate-400">Prop Firm a Optimizar</label>
            <select
              value={firmId}
              onChange={(e) => setFirmId(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100"
            >
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.firmName} · {f.variantName} ({f.type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Unidad de Riesgo</label>
            <select
              value={riskUnit}
              onChange={(e) => setRiskUnit(e.target.value as RiskUnit)}
              className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="usd">USD fijos ($)</option>
              <option value="pct">% de Cuenta</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">
              Rango Eval X ({riskUnit === 'pct' ? '%' : '$'})
            </label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step={riskUnit === 'pct' ? 0.1 : 25}
                value={evalMin}
                onChange={(e) => setEvalMin(Math.max(0.05, Number(e.target.value) || 0.1))}
                className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
              />
              <span className="text-slate-500">–</span>
              <input
                type="number"
                step={riskUnit === 'pct' ? 0.1 : 25}
                value={evalMax}
                onChange={(e) => setEvalMax(Math.max(0.1, Number(e.target.value) || 1))}
                className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">
              Rango Fond Y ({riskUnit === 'pct' ? '%' : '$'})
            </label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step={riskUnit === 'pct' ? 0.1 : 25}
                value={fundedMin}
                onChange={(e) => setFundedMin(Math.max(0.05, Number(e.target.value) || 0.1))}
                className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
              />
              <span className="text-slate-500">–</span>
              <input
                type="number"
                step={riskUnit === 'pct' ? 0.1 : 25}
                value={fundedMax}
                onChange={(e) => setFundedMax(Math.max(0.1, Number(e.target.value) || 1))}
                className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Grilla</label>
              <select
                value={gridSize}
                onChange={(e) => setGridSize(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-xs text-slate-100"
              >
                <option value={5}>5×5</option>
                <option value={6}>6×6</option>
                <option value={7}>7×7</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Caminos</label>
              <select
                value={iterationsPerCell}
                onChange={(e) => setIterationsPerCell(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-xs text-slate-100"
              >
                <option value={500}>500</option>
                <option value={800}>800</option>
                <option value={1500}>1.500</option>
              </select>
            </div>
          </div>
        </div>

        {isRunning && progress && (
          <div className="mt-4 rounded-lg border border-emerald-500/25 bg-[#0B0F17] p-3">
            <div className="mb-1.5 flex justify-between font-mono text-xs">
              <span className="text-emerald-300">{progress.label}</span>
              <span className="text-emerald-300">{progress.percent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-400 transition-all duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Heatmap Display + Cell Inspector */}
      {heatmapResult ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Heatmap Grid */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 xl:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Mapa de Calor · {heatmapResult.firmLabel}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Eje X: Riesgo en Evaluación · Eje Y: Riesgo en Fondeada · Estrella = óptimo
                  exacto.
                </p>
              </div>

              {/* Metric switcher */}
              <div className="flex rounded-lg border border-slate-700 bg-[#0B0F17] p-0.5 text-[11px]">
                {(
                  [
                    ['annualNetMean', 'EV / Año ($)'],
                    ['roiPerAccountPct', 'ROI / Cuenta (%)'],
                    ['capitalEfficiency', 'Neto / Peor Caja p10'],
                  ] as const
                ).map(([mKey, mLbl]) => (
                  <button
                    key={mKey}
                    type="button"
                    onClick={() => setMetric(mKey)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      metric === mKey
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mLbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[540px]">
                {/* Matrix rows (highest funded risk on top for standard Y-axis intuition) */}
                <div className="space-y-1.5">
                  {[...heatmapResult.cells]
                    .map((row, yIdx) => ({ row, yIdx }))
                    .reverse()
                    .map(({ row, yIdx }) => {
                      const yVal = heatmapResult.fundedValues[yIdx];
                      const uSuffix = heatmapResult.config.riskUnit === 'pct' ? '%' : '$';
                      return (
                        <div key={yIdx} className="grid items-center gap-1.5" style={{ gridTemplateColumns: `88px repeat(${heatmapResult.evalValues.length}, minmax(0, 1fr))` }}>
                          <div className="pr-2 text-right font-mono text-[11px] text-slate-400">
                            Fond {uSuffix === '$' ? `$${yVal}` : `${yVal}%`}
                          </div>
                          {row.map((cell, xIdx) => {
                            const val = getCellValue(cell, metric);
                            const isOpt =
                              optimalCell &&
                              optimalCell.evalRisk === cell.evalRisk &&
                              optimalCell.fundedRisk === cell.fundedRisk;
                            const isSelected =
                              activeInspection &&
                              activeInspection.evalRisk === cell.evalRisk &&
                              activeInspection.fundedRisk === cell.fundedRisk;

                            return (
                              <button
                                key={xIdx}
                                type="button"
                                onMouseEnter={() => setInspectedCell(cell)}
                                onClick={() => setInspectedCell(cell)}
                                style={{ backgroundColor: computeHeatColor(val, minVal, maxVal) }}
                                className={`relative flex h-14 flex-col items-center justify-center rounded-lg border font-mono transition-transform hover:scale-[1.03] ${
                                  isOpt
                                    ? 'border-amber-300 ring-2 ring-amber-400/70'
                                    : isSelected
                                      ? 'border-white/70'
                                      : 'border-slate-800/80'
                                }`}
                              >
                                {isOpt && (
                                  <Star className="absolute top-1 right-1 h-3 w-3 fill-amber-300 text-amber-300" />
                                )}
                                <span className="text-xs font-bold text-white drop-shadow">
                                  {formatCellValue(val, metric)}
                                </span>
                                <span className="text-[9px] text-slate-200/85">
                                  Paso {cell.evalPassRatePct.toFixed(0)}%
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}

                  {/* X-axis labels */}
                  <div
                    className="grid items-center gap-1.5 pt-1"
                    style={{
                      gridTemplateColumns: `88px repeat(${heatmapResult.evalValues.length}, minmax(0, 1fr))`,
                    }}
                  >
                    <div className="pr-2 text-right font-mono text-[10px] text-slate-500">
                      Y \ Eval X
                    </div>
                    {heatmapResult.evalValues.map((xVal, idx) => (
                      <div
                        key={idx}
                        className="text-center font-mono text-[11px] font-medium text-slate-400"
                      >
                        {heatmapResult.config.riskUnit === 'pct' ? `${xVal}%` : `$${xVal}`}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Optimal Cell & Inspected Cell Inspector */}
          <div className="space-y-4 xl:col-span-4">
            {optimalCell && (
              <div className="rounded-xl border border-amber-400/40 bg-gradient-to-b from-amber-500/10 to-[#111827] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    <Sparkles className="h-4 w-4" />
                    Combinación Óptima Exacta
                  </span>
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                    {metric === 'annualNetMean'
                      ? 'Max EV/Año'
                      : metric === 'roiPerAccountPct'
                        ? 'Max ROI'
                        : 'Max Eficiencia'}
                  </span>
                </div>
                <div className="my-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-2.5">
                    <div className="text-[10px] text-slate-400">Riesgo Eval Óptimo</div>
                    <div className="font-mono text-lg font-bold text-emerald-300">
                      {heatmapResult.config.riskUnit === 'pct'
                        ? `${optimalCell.evalRisk}%`
                        : `$${optimalCell.evalRisk}`}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-2.5">
                    <div className="text-[10px] text-slate-400">Riesgo Fondeada Óptimo</div>
                    <div className="font-mono text-lg font-bold text-cyan-300">
                      {heatmapResult.config.riskUnit === 'pct'
                        ? `${optimalCell.fundedRisk}%`
                        : `$${optimalCell.fundedRisk}`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onApplyOptimalRisk(
                      optimalCell.evalRisk,
                      optimalCell.fundedRisk,
                      heatmapResult.config.riskUnit
                    );
                    setAppliedToast(true);
                    setTimeout(() => setAppliedToast(false), 3000);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {appliedToast ? '¡Aplicado a tu estrategia!' : 'Aplicar Riesgo Óptimo a Estrategia'}
                </button>
              </div>
            )}

            {activeInspection && (
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-semibold text-slate-200">Detalle de Celda</span>
                  <span className="font-mono text-xs text-cyan-300">
                    Eval{' '}
                    {heatmapResult.config.riskUnit === 'pct'
                      ? `${activeInspection.evalRisk}%`
                      : `$${activeInspection.evalRisk}`}{' '}
                    · Fond{' '}
                    {heatmapResult.config.riskUnit === 'pct'
                      ? `${activeInspection.fundedRisk}%`
                      : `$${activeInspection.fundedRisk}`}
                  </span>
                </div>
                <div className="space-y-2 font-mono text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">EV / Año (Media):</span>
                    <span className="font-semibold text-emerald-400">
                      {formatUsd(activeInspection.annualNetMean, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Neto / Año (Mediana):</span>
                    <span className="text-slate-100">
                      {formatUsd(activeInspection.annualNetMedian, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">ROI por Cuenta:</span>
                    <span className="text-cyan-300">
                      {formatPct(activeInspection.roiPerAccountPct, 1, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Eficiencia de Capital:</span>
                    <span className="text-amber-300">
                      {formatRatio(activeInspection.capitalEfficiency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Peor Caja p10:</span>
                    <span className="text-amber-300">
                      {formatUsd(activeInspection.worstCashP10)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Tasa Paso Eval:</span>
                    <span className="text-slate-200">
                      {formatPct(activeInspection.evalPassRatePct, 1)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Riesgo Año Negativo:</span>
                    <span className="text-rose-300">
                      {formatPct(activeInspection.negativeYearRiskPct, 1)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Riesgo de Ruina:</span>
                    <span className="text-rose-300">
                      {formatPct(activeInspection.ruinRiskPct, 1)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#111827] py-16 text-center">
          <Flame className="mb-3 h-10 w-10 text-emerald-400/70" />
          <h3 className="text-sm font-semibold text-slate-200">
            Listo para encontrar tu tamaño de posición óptimo
          </h3>
          <p className="mt-1 max-w-lg text-xs text-slate-400">
            Muchas cuentas de fondeo premian ser más agresivo en evaluación (porque tu pérdida máxima
            está acotada al fee) y mucho más conservador en fondeada (para proteger el colchón tras
            bloquear el trailing). Ejecutá la grilla {gridSize}×{gridSize} para comprobarlo.
          </p>
        </div>
      )}
    </div>
  );
};
