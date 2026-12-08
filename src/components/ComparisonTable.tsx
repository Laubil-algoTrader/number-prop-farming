import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Award, Crown, ShieldCheck, TrendingUp, Zap } from 'lucide-react';
import { SimulationResult } from '../types/quant';
import {
  formatCostPerDd,
  formatPct,
  formatRatio,
  formatUsd,
  formatUsdCompact,
  getRiskSemanticClass,
  getSemanticValueClass,
} from '../utils/format';
import { MetricTooltip } from './MetricTooltip';

type SortKey =
  | 'firmLabel'
  | 'annualNetMean'
  | 'annualNetMedian'
  | 'accountsPerYearMean'
  | 'evalPassRatePct'
  | 'probAtLeastOnePayoutPct'
  | 'evPerAccount'
  | 'roiPerAccountPct'
  | 'worstCashP10'
  | 'negativeYearRiskPct'
  | 'ruinRiskPct'
  | 'medianDaysToFirstPayout'
  | 'capitalEfficiency'
  | 'costPerUsefulDdDollar';

interface ComparisonTableProps {
  results: SimulationResult[];
  userCapital: number;
  selectedRowId: string | null;
  onSelectRow: (id: string) => void;
}

export const ComparisonTable: React.FC<ComparisonTableProps> = ({
  results,
  userCapital,
  selectedRowId,
  onSelectRow,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('annualNetMedian');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      // Lower is better for risks, days, accounts consumed, cost per DD
      const lowerBetter: SortKey[] = [
        'accountsPerYearMean',
        'negativeYearRiskPct',
        'ruinRiskPct',
        'medianDaysToFirstPayout',
        'costPerUsefulDdDollar',
      ];
      setSortDir(lowerBetter.includes(key) ? 'asc' : 'desc');
    }
  };

  const sorted = useMemo(() => {
    const arr = [...results];
    arr.sort((a, b) => {
      let va: number | string;
      let vb: number | string;
      if (sortKey === 'firmLabel') {
        va = a.firmLabel;
        vb = b.firmLabel;
        return sortDir === 'asc'
          ? String(va).localeCompare(String(vb))
          : String(vb).localeCompare(String(va));
      }
      if (sortKey === 'medianDaysToFirstPayout') {
        va = a.medianDaysToFirstPayout ?? 9999;
        vb = b.medianDaysToFirstPayout ?? 9999;
      } else {
        va = a[sortKey];
        vb = b[sortKey];
      }
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
    return arr;
  }, [results, sortKey, sortDir]);

  // Compute winners per metric (only when >= 2 rows)
  const winners = useMemo(() => {
    if (results.length < 2) return null;
    const maxOf = (fn: (r: SimulationResult) => number) =>
      Math.max(...results.map(fn));
    const minOf = (fn: (r: SimulationResult) => number) =>
      Math.min(...results.map(fn));

    const validDays = results
      .map((r) => r.medianDaysToFirstPayout)
      .filter((d): d is number => d !== null);

    return {
      annualNetMedian: maxOf((r) => r.annualNetMedian),
      evalPassRatePct: maxOf((r) => r.evalPassRatePct),
      probAtLeastOnePayoutPct: maxOf((r) => r.probAtLeastOnePayoutPct),
      evPerAccount: maxOf((r) => r.evPerAccount),
      roiPerAccountPct: maxOf((r) => r.roiPerAccountPct),
      worstCashP10: maxOf((r) => r.worstCashP10), // Less negative = better
      negativeYearRiskPct: minOf((r) => r.negativeYearRiskPct),
      ruinRiskPct: minOf((r) => r.ruinRiskPct),
      medianDaysToFirstPayout: validDays.length > 0 ? Math.min(...validDays) : null,
      capitalEfficiency: maxOf((r) => r.capitalEfficiency),
      costPerUsefulDdDollar: minOf((r) => r.costPerUsefulDdDollar),
    };
  }, [results]);

  const bestNetRow = useMemo(
    () =>
      results.length > 0
        ? results.reduce((a, b) => (b.annualNetMedian > a.annualNetMedian ? b : a))
        : null,
    [results]
  );
  const bestRoiRow = useMemo(
    () =>
      results.length > 0
        ? results.reduce((a, b) => (b.roiPerAccountPct > a.roiPerAccountPct ? b : a))
        : null,
    [results]
  );
  const bestEffRow = useMemo(
    () =>
      results.length > 0
        ? results.reduce((a, b) => (b.capitalEfficiency > a.capitalEfficiency ? b : a))
        : null,
    [results]
  );
  const safestRow = useMemo(
    () =>
      results.length > 0
        ? results.reduce((a, b) =>
            b.ruinRiskPct < a.ruinRiskPct ||
            (b.ruinRiskPct === a.ruinRiskPct && b.negativeYearRiskPct < a.negativeYearRiskPct)
              ? b
              : a
          )
        : null,
    [results]
  );

  const hasMultipleStrategies = useMemo(() => {
    const tags = new Set(results.map((r) => r.strategyTag));
    return tags.size > 1;
  }, [results]);

  const SortIcon: React.FC<{ k: SortKey }> = ({ k }) => {
    if (sortKey !== k) return <ArrowUpDown className="ml-1 inline h-3 w-3 text-slate-600" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="ml-1 inline h-3 w-3 text-emerald-400" />
    ) : (
      <ArrowUp className="ml-1 inline h-3 w-3 text-emerald-400" />
    );
  };

  const isWin = (val: number | null, target: number | null | undefined, tol = 1e-4) =>
    winners !== null && val !== null && target !== null && target !== undefined && Math.abs(val - target) <= tol;

  if (results.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center">
        <p className="text-sm text-slate-400">
          Seleccioná al menos una prop firm y ejecutá la simulación para ver la comparativa
          cuantitativa.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Winner Highlights KPI Ribbon */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {bestNetRow && (
          <div className="rounded-xl border border-emerald-500/25 bg-[#111827] p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5 font-medium text-emerald-300">
                <Crown className="h-3.5 w-3.5" />
                Mayor Neto Mediano / Año
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                x{bestNetRow.parallelAccounts}
              </span>
            </div>
            <div
              className={`mt-1 font-mono text-xl font-bold ${getSemanticValueClass(
                bestNetRow.annualNetMedian
              )}`}
            >
              {formatUsd(bestNetRow.annualNetMedian, true)}
            </div>
            <div className="mt-0.5 truncate text-xs text-slate-300">
              {bestNetRow.firmLabel}
              {hasMultipleStrategies ? ` · ${bestNetRow.strategyTag}` : ''}
            </div>
          </div>
        )}

        {bestRoiRow && (
          <div className="rounded-xl border border-cyan-500/25 bg-[#111827] p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5 font-medium text-cyan-300">
                <TrendingUp className="h-3.5 w-3.5" />
                Mayor ROI por Cuenta
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                EV {formatUsd(bestRoiRow.evPerAccount, true)}
              </span>
            </div>
            <div
              className={`mt-1 font-mono text-xl font-bold ${getSemanticValueClass(
                bestRoiRow.roiPerAccountPct
              )}`}
            >
              {formatPct(bestRoiRow.roiPerAccountPct, 0, true)}
            </div>
            <div className="mt-0.5 truncate text-xs text-slate-300">
              {bestRoiRow.firmLabel}
              {hasMultipleStrategies ? ` · ${bestRoiRow.strategyTag}` : ''}
            </div>
          </div>
        )}

        {bestEffRow && (
          <div className="rounded-xl border border-amber-500/25 bg-[#111827] p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5 font-medium text-amber-300">
                <Zap className="h-3.5 w-3.5" />
                Mejor Eficiencia de Capital
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                p10 {formatUsd(bestEffRow.worstCashP10)}
              </span>
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-amber-300">
              {formatRatio(bestEffRow.capitalEfficiency)}
            </div>
            <div className="mt-0.5 truncate text-xs text-slate-300">
              {bestEffRow.firmLabel}
              {hasMultipleStrategies ? ` · ${bestEffRow.strategyTag}` : ''}
            </div>
          </div>
        )}

        {safestRow && (
          <div className="rounded-xl border border-slate-700/90 bg-[#111827] p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5 font-medium text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Menor Riesgo de Ruina ({formatUsd(userCapital)})
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                Año neg. {formatPct(safestRow.negativeYearRiskPct)}
              </span>
            </div>
            <div
              className={`mt-1 font-mono text-xl font-bold ${getRiskSemanticClass(
                safestRow.ruinRiskPct,
                5,
                20
              )}`}
            >
              {formatPct(safestRow.ruinRiskPct, 1)}
            </div>
            <div className="mt-0.5 truncate text-xs text-slate-300">
              {safestRow.firmLabel}
              {hasMultipleStrategies ? ` · ${safestRow.strategyTag}` : ''}
            </div>
          </div>
        )}
      </div>

      {/* Main Sortable Comparison Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Tabla Comparativa Principal (252 días hábiles)
            </h2>
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {results.length} filas · Click en columna para ordenar
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
              <Award className="h-3 w-3" /> Ganador por métrica
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0D131F] text-[10.5px] font-medium text-slate-400">
                <th className="sticky left-0 z-10 bg-[#0D131F] px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('firmLabel')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    Firma · Cuenta
                    <SortIcon k="firmLabel" />
                  </button>
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('annualNetMedian')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    Neto / Año
                    <SortIcon k="annualNetMedian" />
                  </button>
                  <MetricTooltip metricKey="netAnnual" />
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('accountsPerYearMean')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    Ctas/Año
                    <SortIcon k="accountsPerYearMean" />
                  </button>
                  <MetricTooltip metricKey="accountsPerYear" />
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('evalPassRatePct')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    Paso / P(≥1)
                    <SortIcon k="evalPassRatePct" />
                  </button>
                  <MetricTooltip metricKey="evalPassRate" />
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('evPerAccount')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    EV/Cta
                    <SortIcon k="evPerAccount" />
                  </button>
                  <MetricTooltip metricKey="evPerAccount" />
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('roiPerAccountPct')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    ROI/Cta
                    <SortIcon k="roiPerAccountPct" />
                  </button>
                  <MetricTooltip metricKey="roiPerAccount" />
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('worstCashP10')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    Peor Caja p10
                    <SortIcon k="worstCashP10" />
                  </button>
                  <MetricTooltip metricKey="worstCashP10" />
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('ruinRiskPct')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    Neg. / Ruina
                    <SortIcon k="ruinRiskPct" />
                  </button>
                  <MetricTooltip metricKey="ruinRisk" />
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('medianDaysToFirstPayout')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    Días Ret.
                    <SortIcon k="medianDaysToFirstPayout" />
                  </button>
                  <MetricTooltip metricKey="daysToPayout" />
                </th>
                <th className="px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('capitalEfficiency')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    Efic. Cap.
                    <SortIcon k="capitalEfficiency" />
                  </button>
                  <MetricTooltip metricKey="capitalEfficiency" align="right" />
                </th>
                <th className="px-2.5 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('costPerUsefulDdDollar')}
                    className="inline-flex items-center hover:text-slate-100"
                  >
                    $/1$ DD
                    <SortIcon k="costPerUsefulDdDollar" />
                  </button>
                  <MetricTooltip metricKey="costPerDd" align="right" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono text-xs tabular-nums">
              {sorted.map((r) => {
                const isSelected = selectedRowId === r.id;
                const winNet = isWin(r.annualNetMedian, winners?.annualNetMedian, 0.5);
                const winPass = isWin(r.evalPassRatePct, winners?.evalPassRatePct, 0.05);
                const winEv = isWin(r.evPerAccount, winners?.evPerAccount, 0.5);
                const winRoi = isWin(r.roiPerAccountPct, winners?.roiPerAccountPct, 0.1);
                const winP10 = isWin(r.worstCashP10, winners?.worstCashP10, 0.5);
                const winRuin = isWin(r.ruinRiskPct, winners?.ruinRiskPct, 0.05);
                const winDays = isWin(
                  r.medianDaysToFirstPayout,
                  winners?.medianDaysToFirstPayout,
                  0.1
                );
                const winEff = isWin(r.capitalEfficiency, winners?.capitalEfficiency, 0.01);
                const winDd = isWin(
                  r.costPerUsefulDdDollar,
                  winners?.costPerUsefulDdDollar,
                  0.0005
                );

                return (
                  <tr
                    key={r.id}
                    onClick={() => onSelectRow(r.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/10'
                        : 'hover:bg-slate-800/45'
                    }`}
                  >
                    {/* Firm + Multiplier */}
                    <td className="sticky left-0 z-10 bg-[#111827]/95 px-3 py-2 font-sans">
                      <div className="flex items-center gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-100">{r.firmLabel}</span>
                            {r.parallelAccounts > 1 && (
                              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                                x{r.parallelAccounts}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                            <span
                              className={
                                r.type === 'Futuros' ? 'text-cyan-400/90' : 'text-indigo-400/90'
                              }
                            >
                              {r.type}
                            </span>
                            {hasMultipleStrategies && (
                              <>
                                <span>·</span>
                                <span className="text-emerald-300/90">{r.strategyTag}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Annual Net (Median, Mean, P10-P90) */}
                    <td className="px-2 py-2 text-right">
                      <div
                        className={`inline-flex items-center gap-1 font-bold ${getSemanticValueClass(
                          r.annualNetMedian
                        )} ${winNet ? 'rounded bg-emerald-500/15 px-1.5 py-0.5 ring-1 ring-emerald-500/35' : ''}`}
                      >
                        {formatUsd(r.annualNetMedian, true)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        μ {formatUsdCompact(r.annualNetMean, true)} · [{formatUsdCompact(r.annualNetP10, true)},{' '}
                        {formatUsdCompact(r.annualNetP90, true)}]
                      </div>
                    </td>

                    {/* Accounts / Year */}
                    <td className="px-3 py-2.5 text-right text-slate-200">
                      <div>{r.accountsPerYearMean.toFixed(1)}</div>
                      <div className="text-[10px] text-slate-500">
                        med {r.accountsPerYearMedian.toFixed(0)}
                      </div>
                    </td>

                    {/* Eval Pass Rate & P(>=1 Payout) */}
                    <td className="px-2 py-2 text-right">
                      <div
                        className={`inline-block font-semibold text-slate-100 ${
                          winPass ? 'rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300' : ''
                        }`}
                      >
                        {formatPct(r.evalPassRatePct, 1)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        P(≥1):{' '}
                        <span
                          className={
                            r.probAtLeastOnePayoutPct >= 25
                              ? 'text-emerald-400'
                              : r.probAtLeastOnePayoutPct >= 12
                                ? 'text-amber-300'
                                : 'text-rose-400'
                          }
                        >
                          {formatPct(r.probAtLeastOnePayoutPct, 1)}
                        </span>
                      </div>
                    </td>

                    {/* EV / Account */}
                    <td className="px-2 py-2 text-right">
                      <span
                        className={`font-semibold ${getSemanticValueClass(r.evPerAccount)} ${
                          winEv ? 'rounded bg-emerald-500/15 px-1.5 py-0.5 ring-1 ring-emerald-500/35' : ''
                        }`}
                      >
                        {formatUsd(r.evPerAccount, true)}
                      </span>
                    </td>

                    {/* ROI / Account */}
                    <td className="px-2 py-2 text-right">
                      <span
                        className={`font-semibold ${getSemanticValueClass(r.roiPerAccountPct)} ${
                          winRoi ? 'rounded bg-emerald-500/15 px-1.5 py-0.5 ring-1 ring-emerald-500/35' : ''
                        }`}
                      >
                        {formatPct(r.roiPerAccountPct, 0, true)}
                      </span>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        fee μ {formatUsd(r.avgFeePaidPerAccount)}
                      </div>
                    </td>

                    {/* Worst Cash p10 */}
                    <td className="px-2 py-2 text-right">
                      <div
                        className={`inline-block font-semibold text-amber-300 ${
                          winP10 ? 'rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300' : ''
                        }`}
                      >
                        {formatUsd(r.worstCashP10)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {r.worstCashP10InFees.toFixed(1)}x fees · p05{' '}
                        {formatUsdCompact(r.worstCashP05)}
                      </div>
                    </td>

                    {/* Negative Year & Ruin Risk */}
                    <td className="px-2 py-2 text-right">
                      <div className={getRiskSemanticClass(r.negativeYearRiskPct, 15, 35)}>
                        {formatPct(r.negativeYearRiskPct, 1)}
                      </div>
                      <div className="mt-0.5 text-[10px]">
                        <span className="text-slate-500">Ruina: </span>
                        <span
                          className={`font-semibold ${getRiskSemanticClass(r.ruinRiskPct, 5, 20)} ${
                            winRuin ? 'underline decoration-emerald-400/70' : ''
                          }`}
                        >
                          {formatPct(r.ruinRiskPct, 1)}
                        </span>
                      </div>
                    </td>

                    {/* Median Days to 1st Payout */}
                    <td className="px-2 py-2 text-right">
                      <span
                        className={`text-slate-200 ${
                          winDays ? 'rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300' : ''
                        }`}
                      >
                        {r.medianDaysToFirstPayout !== null
                          ? `${Math.round(r.medianDaysToFirstPayout)} d`
                          : '—'}
                      </span>
                    </td>

                    {/* Capital Efficiency */}
                    <td className="px-2 py-2 text-right">
                      <span
                        className={`font-semibold ${
                          r.capitalEfficiency >= 2
                            ? 'text-emerald-400'
                            : r.capitalEfficiency > 0
                              ? 'text-amber-300'
                              : 'text-rose-400'
                        } ${winEff ? 'rounded bg-emerald-500/15 px-1.5 py-0.5 ring-1 ring-emerald-500/35' : ''}`}
                      >
                        {formatRatio(r.capitalEfficiency)}
                      </span>
                    </td>

                    {/* Cost per $1 useful DD */}
                    <td className="px-2 py-2 text-right">
                      <span
                        className={`text-slate-200 ${
                          winDd ? 'rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300' : ''
                        }`}
                      >
                        {formatCostPerDd(r.costPerUsefulDdDollar)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
