import React, { useState } from 'react';
import {
  CheckSquare,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import { createBlankCustomFirm, DEFAULT_PRESETS } from '../engine/presets';
import { resolveAmount } from '../engine/simulator';
import { PropFirmConfig } from '../types/quant';
import { formatCostPerDd, formatUsd } from '../utils/format';
import { PropFirmEditorModal } from './PropFirmEditorModal';

interface PropFirmsModuleProps {
  firms: PropFirmConfig[];
  onChange: (next: PropFirmConfig[]) => void;
  onRunSimulation: () => void;
}

export const PropFirmsModule: React.FC<PropFirmsModuleProps> = ({
  firms,
  onChange,
  onRunSimulation,
}) => {
  const [editingFirm, setEditingFirm] = useState<PropFirmConfig | null>(null);
  const [filterType, setFilterType] = useState<'ALL' | 'Futuros' | 'CFDs'>('ALL');

  const toggleSelect = (id: string) => {
    onChange(firms.map((f) => (f.id === id ? { ...f, selected: !f.selected } : f)));
  };

  const setParallel = (id: string, delta: number) => {
    onChange(
      firms.map((f) =>
        f.id === id
          ? {
              ...f,
              parallelAccounts: Math.max(
                1,
                Math.min(f.maxParallelAccounts, f.parallelAccounts + delta)
              ),
            }
          : f
      )
    );
  };

  const handleDuplicate = (firm: PropFirmConfig) => {
    const copy: PropFirmConfig = {
      ...structuredClone(firm),
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      variantName: `${firm.variantName} (Copia)`,
      isPreset: false,
      selected: true,
    };
    onChange([...firms, copy]);
    setEditingFirm(copy);
  };

  const handleCreateCustom = () => {
    const custom = createBlankCustomFirm(`custom-${Date.now()}`);
    onChange([...firms, custom]);
    setEditingFirm(custom);
  };

  const handleDelete = (id: string) => {
    onChange(firms.filter((f) => f.id !== id));
  };

  const handleSaveEdit = (updated: PropFirmConfig) => {
    onChange(firms.map((f) => (f.id === updated.id ? updated : f)));
    setEditingFirm(null);
  };

  const selectGroup = (mode: 'all' | 'none' | 'Futuros' | 'CFDs') => {
    onChange(
      firms.map((f) => ({
        ...f,
        selected:
          mode === 'all' ? true : mode === 'none' ? false : f.type === mode,
      }))
    );
  };

  const visibleFirms = firms.filter((f) => filterType === 'ALL' || f.type === filterType);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Catálogo de Prop Firms &amp; Motor de Reglas
          </h2>
          <p className="text-xs text-slate-400">
            Activá múltiples cuentas para compararlas lado a lado, escalá Copy Trading (x1–x5) o
            editá cualquier regla.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5 text-xs">
            {(['ALL', 'Futuros', 'CFDs'] as const).map((ft) => (
              <button
                key={ft}
                type="button"
                onClick={() => setFilterType(ft)}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  filterType === ft
                    ? 'bg-slate-800 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {ft === 'ALL' ? `Todas (${firms.length})` : ft}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => selectGroup('all')}
            className="rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            Marcar todas
          </button>
          <button
            type="button"
            onClick={() => selectGroup('Futuros')}
            className="rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            Solo Futuros
          </button>
          <button
            type="button"
            onClick={() => selectGroup('CFDs')}
            className="rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            Solo CFDs
          </button>

          <button
            type="button"
            onClick={handleCreateCustom}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Nueva Cuenta Custom
          </button>

          <button
            type="button"
            onClick={() => onChange(structuredClone(DEFAULT_PRESETS))}
            title="Restaurar los 7 presets obligatorios originales"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-400 hover:text-amber-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Presets
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visibleFirms.map((firm) => {
          const evalDdUsd = resolveAmount(
            firm.evalDrawdown.maxDrawdown,
            firm.evalDrawdown.maxDrawdownUnit,
            firm.accountSize
          );
          const p1TargetUsd =
            firm.evalPhasesCount >= 1
              ? resolveAmount(
                  firm.phases[0].profitTarget,
                  firm.phases[0].profitTargetUnit,
                  firm.accountSize
                )
              : 0;
          const p2TargetUsd =
            firm.evalPhasesCount >= 2
              ? resolveAmount(
                  firm.phases[1].profitTarget,
                  firm.phases[1].profitTargetUnit,
                  firm.accountSize
                )
              : 0;
          const costPerDd = firm.initialFee / Math.max(1, evalDdUsd);

          const ddTypeLabel =
            firm.evalDrawdown.drawdownType === 'static'
              ? 'Estático'
              : firm.evalDrawdown.drawdownType === 'trailing_eod'
                ? 'Trailing EOD'
                : 'Trailing Intradía';

          const dllEvalStr =
            firm.evalDrawdown.dailyLossMode === 'none'
              ? 'Sin DLL'
              : `${formatUsd(
                  resolveAmount(
                    firm.evalDrawdown.dailyLossLimit,
                    firm.evalDrawdown.dailyLossUnit,
                    firm.accountSize
                  )
                )} ${firm.evalDrawdown.dailyLossMode === 'soft' ? 'Soft' : 'Hard'}`;

          return (
            <div
              key={firm.id}
              className={`flex flex-col justify-between rounded-xl border p-4 transition-all ${
                firm.selected
                  ? 'border-emerald-500/45 bg-[#111827] shadow-lg shadow-emerald-950/20'
                  : 'border-slate-800/90 bg-[#0E1420] opacity-70 hover:opacity-95'
              }`}
            >
              <div>
                {/* Header */}
                <div className="mb-3 flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSelect(firm.id)}
                    className="flex items-start gap-2.5 text-left"
                  >
                    {firm.selected ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-100">{firm.firmName}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            firm.type === 'Futuros'
                              ? 'bg-cyan-500/15 text-cyan-300'
                              : 'bg-indigo-500/15 text-indigo-300'
                          }`}
                        >
                          {firm.type}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400">{firm.variantName}</div>
                    </div>
                  </button>

                  {/* Copy trading multiplier stepper */}
                  <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-1.5 py-1">
                    <span className="text-[10px] text-slate-400">Copy</span>
                    <button
                      type="button"
                      disabled={firm.parallelAccounts <= 1}
                      onClick={() => setParallel(firm.id, -1)}
                      className="h-5 w-5 rounded text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                    >
                      −
                    </button>
                    <span className="w-6 text-center font-mono text-xs font-bold text-cyan-300">
                      x{firm.parallelAccounts}
                    </span>
                    <button
                      type="button"
                      disabled={firm.parallelAccounts >= firm.maxParallelAccounts}
                      onClick={() => setParallel(firm.id, 1)}
                      className="h-5 w-5 rounded text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Key specs grid */}
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800/80 bg-[#0B0F17] p-2.5 font-mono text-[11px]">
                  <div>
                    <span className="text-[10px] text-slate-500">Fee · Ciclo</span>
                    <div className="font-semibold text-slate-200">
                      {formatUsd(firm.initialFee)}
                      {firm.feeType === 'monthly' ? '/mes' : ' único'}
                      {firm.feeRefundable ? ' · Reemb.' : ''}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">Costo / $1 DD útil</span>
                    <div className="font-semibold text-emerald-400">
                      {formatCostPerDd(costPerDd)}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">Evaluación</span>
                    <div className="text-slate-200">
                      {firm.evalPhasesCount === 0
                        ? 'Instant'
                        : firm.evalPhasesCount === 1
                          ? `1-Step · ${formatUsd(p1TargetUsd)}`
                          : `2-Step · ${formatUsd(p1TargetUsd)} / ${formatUsd(p2TargetUsd)}`}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">Max DD Eval</span>
                    <div className="text-amber-300">
                      {formatUsd(evalDdUsd)} · {ddTypeLabel}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">DLL · Consist. Eval</span>
                    <div className="text-slate-300">
                      {dllEvalStr} ·{' '}
                      {firm.evalPhasesCount > 0 && firm.phases[0].consistencyCapPct > 0
                        ? `${firm.phases[0].consistencyCapPct}%`
                        : '0%'}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">Retiro · Split</span>
                    <div className="text-slate-300">
                      {firm.profitSplitPct}% · {firm.maxWithdrawableProfitPct}% prof
                      {firm.payoutCap > 0 ? ` · Cap ${formatUsd(firm.payoutCap)}` : ''}
                    </div>
                  </div>
                </div>

                {/* Extra rule pills */}
                <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px]">
                  {firm.mandatoryBuffer > 0 && (
                    <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-amber-300">
                      Buffer {formatUsd(firm.mandatoryBuffer)}
                    </span>
                  )}
                  {firm.fundedConsistencyCapPct > 0 && (
                    <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-amber-300">
                      Consist. Fond {firm.fundedConsistencyCapPct}%
                    </span>
                  )}
                  {firm.maxPayoutsPerAccount > 0 && (
                    <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-mono text-slate-300">
                      Máx {firm.maxPayoutsPerAccount} retiros
                    </span>
                  )}
                  {firm.minWinningDaysPerCycle > 0 && (
                    <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-mono text-slate-300">
                      {firm.minWinningDaysPerCycle} días ≥ {formatUsd(firm.minWinningDayProfit)}
                    </span>
                  )}
                  {firm.lockFloorOnPayout && (
                    <span className="rounded border border-cyan-500/25 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-cyan-300">
                      Lock +${firm.postPayoutFloorOffset}
                    </span>
                  )}
                  {firm.fundedFlippingEnabled && (
                    <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-emerald-300">
                      Flipping ON
                    </span>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="mt-3.5 flex items-center justify-between border-t border-slate-800/80 pt-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingFirm(firm)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    <Edit3 className="h-3 w-3" />
                    Editar Reglas
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(firm)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B0F17] px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                    title="Duplicar cuenta"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>

                {!firm.isPreset && (
                  <button
                    type="button"
                    onClick={() => handleDelete(firm.id)}
                    className="rounded p-1 text-slate-500 hover:text-rose-400"
                    title="Eliminar cuenta custom"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onRunSimulation}
          className="rounded-lg bg-emerald-500 px-5 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400"
        >
          Simular Cuentas Seleccionadas ({firms.filter((f) => f.selected).length})
        </button>
      </div>

      {editingFirm && (
        <PropFirmEditorModal
          firm={editingFirm}
          onSave={handleSaveEdit}
          onClose={() => setEditingFirm(null)}
        />
      )}
    </div>
  );
};
