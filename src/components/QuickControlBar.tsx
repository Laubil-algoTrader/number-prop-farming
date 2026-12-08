import React, { useMemo } from 'react';
import { Building2, Sliders } from 'lucide-react';
import { computeStrategySummary } from '../engine/strategy';
import { PropFirmConfig, StrategyConfig } from '../types/quant';
import { formatPct, formatR, getSemanticValueClass } from '../utils/format';

interface QuickControlBarProps {
  strategy: StrategyConfig;
  firms: PropFirmConfig[];
  onStrategyChange: (next: StrategyConfig) => void;
  onFirmsChange: (next: PropFirmConfig[]) => void;
  onNavigateTab: (tab: 'strategy' | 'firms') => void;
  onRunSimulation: () => void;
}

export const QuickControlBar: React.FC<QuickControlBarProps> = ({
  strategy,
  firms,
  onStrategyChange,
  onFirmsChange,
  onNavigateTab,
}) => {
  const refRisk =
    strategy.evalRiskUnit === 'usd'
      ? strategy.evalRiskValue
      : 50000 * (strategy.evalRiskValue / 100);
  const summary = useMemo(
    () => computeStrategySummary(strategy, refRisk),
    [strategy, refRisk]
  );

  const toggleFirm = (id: string) => {
    onFirmsChange(firms.map((f) => (f.id === id ? { ...f, selected: !f.selected } : f)));
  };

  const cycleParallel = (e: React.MouseEvent, firm: PropFirmConfig) => {
    e.stopPropagation();
    const nextP = firm.parallelAccounts >= firm.maxParallelAccounts ? 1 : firm.parallelAccounts + 1;
    onFirmsChange(firms.map((f) => (f.id === firm.id ? { ...f, parallelAccounts: nextP } : f)));
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Live Edge & Quick Strategy Controls */}
        <div className="flex flex-wrap items-center gap-3 lg:col-span-5 lg:border-r lg:border-slate-800 lg:pr-4">
          <button
            type="button"
            onClick={() => onNavigateTab('strategy')}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-[#0B0F17] px-2.5 py-1.5 text-left transition-colors hover:border-emerald-500/40"
          >
            <Sliders className="h-3.5 w-3.5 text-emerald-400" />
            <div>
              <div className="text-[10px] text-slate-400">
                {strategy.mode === 'parametric' ? 'Paramétrica' : 'Histórico CSV'}
              </div>
              <div className="font-mono text-xs font-bold">
                <span className={getSemanticValueClass(summary.netExpectancyR)}>
                  {formatR(summary.netExpectancyR, 2)}
                </span>
                <span className="mx-1 text-slate-600">·</span>
                <span className="text-slate-200">PF {summary.netProfitFactor.toFixed(2)}</span>
                <span className="mx-1 text-slate-600">·</span>
                <span className="text-cyan-300">K {formatPct(summary.theoreticalKellyPct, 0)}</span>
              </div>
            </div>
          </button>

          {/* Quick Eval / Funded risk inputs */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <label className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B0F17] px-2 py-1 text-slate-400">
              <span>Eval:</span>
              <input
                type="number"
                min={0.05}
                step={strategy.evalRiskUnit === 'pct' ? 0.1 : 50}
                value={strategy.evalRiskValue}
                onChange={(e) =>
                  onStrategyChange({
                    ...strategy,
                    evalRiskValue: Math.max(0.05, Number(e.target.value) || 0.1),
                  })
                }
                className="w-14 bg-transparent text-right font-semibold text-emerald-300 focus:outline-none"
              />
              <span>{strategy.evalRiskUnit === 'pct' ? '%' : '$'}</span>
            </label>

            <label className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B0F17] px-2 py-1 text-slate-400">
              <span>Fond:</span>
              <input
                type="number"
                min={0.05}
                step={strategy.fundedRiskUnit === 'pct' ? 0.1 : 25}
                value={strategy.fundedRiskValue}
                onChange={(e) =>
                  onStrategyChange({
                    ...strategy,
                    fundedRiskValue: Math.max(0.05, Number(e.target.value) || 0.1),
                  })
                }
                className="w-14 bg-transparent text-right font-semibold text-cyan-300 focus:outline-none"
              />
              <span>{strategy.fundedRiskUnit === 'pct' ? '%' : '$'}</span>
            </label>

            <label className="flex items-center gap-1.5 rounded-md border border-amber-500/20 bg-amber-500/5 px-2 py-1 text-amber-300">
              <span>Haircut:</span>
              <input
                type="range"
                min={0}
                max={15}
                step={0.5}
                value={strategy.haircutPct}
                onChange={(e) =>
                  onStrategyChange({ ...strategy, haircutPct: Number(e.target.value) })
                }
                className="w-16"
              />
              <span className="w-8 text-right font-semibold">-{strategy.haircutPct}%</span>
            </label>
          </div>
        </div>

        {/* Quick Prop Firm Selection Chips + Copy Trading Multiplier */}
        <div className="flex flex-wrap items-center gap-1.5 lg:col-span-7">
          <button
            type="button"
            onClick={() => onNavigateTab('firms')}
            className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-emerald-300"
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>Cuentas:</span>
          </button>
          {firms.map((f) => (
            <div
              key={f.id}
              onClick={() => toggleFirm(f.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') toggleFirm(f.id);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-all select-none ${
                f.selected
                  ? 'border-emerald-500/45 bg-emerald-500/10 text-slate-100'
                  : 'border-slate-800 bg-[#0B0F17] text-slate-500 hover:text-slate-300'
              }`}
            >
              <span className="font-medium">
                {f.firmName} <span className="text-slate-400">{f.variantName}</span>
              </span>
              {f.selected && f.maxParallelAccounts > 1 && (
                <button
                  type="button"
                  title="Click para rotar multiplicador Copy Trading"
                  onClick={(e) => cycleParallel(e, f)}
                  className={`rounded px-1 font-mono text-[10px] font-bold transition-colors ${
                    f.parallelAccounts > 1
                      ? 'bg-cyan-500/25 text-cyan-300'
                      : 'bg-slate-800 text-slate-400 hover:text-cyan-300'
                  }`}
                >
                  x{f.parallelAccounts}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
