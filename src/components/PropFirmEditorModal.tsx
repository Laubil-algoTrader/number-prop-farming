import React, { useState } from 'react';
import { Save, X } from 'lucide-react';
import {
  AmountUnit,
  DailyLossMode,
  DrawdownRuleConfig,
  DrawdownType,
  EvalPhaseConfig,
  FeeType,
  PropFirmConfig,
  PropFirmType,
} from '../types/quant';
import { MetricTooltip } from './MetricTooltip';

interface PropFirmEditorModalProps {
  firm: PropFirmConfig;
  onSave: (updated: PropFirmConfig) => void;
  onClose: () => void;
}

const DrawdownEditorSection: React.FC<{
  title: string;
  rule: DrawdownRuleConfig;
  onChange: (next: DrawdownRuleConfig) => void;
}> = ({ title, rule, onChange }) => {
  const patch = (p: Partial<DrawdownRuleConfig>) => onChange({ ...rule, ...p });

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
      <div className="mb-3 flex items-center justify-between">
        <h4 className="flex items-center text-xs font-semibold text-slate-200">
          {title}
          <MetricTooltip metricKey="trailingEod" />
        </h4>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Max Drawdown</label>
          <div className="flex gap-1.5">
            <input
              type="number"
              min={1}
              step={rule.maxDrawdownUnit === 'pct' ? 0.5 : 100}
              value={rule.maxDrawdown}
              onChange={(e) => patch({ maxDrawdown: Math.max(1, Number(e.target.value) || 0) })}
              className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
            />
            <select
              value={rule.maxDrawdownUnit}
              onChange={(e) => patch({ maxDrawdownUnit: e.target.value as AmountUnit })}
              className="rounded border border-slate-700 bg-[#111827] px-2 py-1 text-xs text-slate-200"
            >
              <option value="usd">USD</option>
              <option value="pct">%</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Tipo de Drawdown</label>
          <select
            value={rule.drawdownType}
            onChange={(e) => patch({ drawdownType: e.target.value as DrawdownType })}
            className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 text-xs text-slate-100"
          >
            <option value="static">Estático (fijo)</option>
            <option value="trailing_eod">Trailing EOD (cierre del día)</option>
            <option value="trailing_intraday">Trailing Intradía (tiempo real)</option>
          </select>
        </div>

        {rule.drawdownType !== 'static' && (
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800/80 bg-[#111827] px-2.5 py-2">
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={rule.trailingLockEnabled}
                onChange={(e) => patch({ trailingLockEnabled: e.target.checked })}
                className="accent-emerald-500"
              />
              Congelar piso trailing en balance inicial + $X
            </label>
            {rule.trailingLockEnabled && (
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] text-slate-400">+$</span>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={rule.trailingLockOffset}
                  onChange={(e) =>
                    patch({ trailingLockOffset: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-20 rounded border border-slate-700 bg-[#0B0F17] px-2 py-0.5 font-mono text-xs text-emerald-300"
                />
              </div>
            )}
          </div>
        )}

        <div>
          <label className="mb-1 flex items-center text-[11px] text-slate-400">
            Modo Daily Loss Limit (DLL)
            <MetricTooltip metricKey="dllMode" />
          </label>
          <select
            value={rule.dailyLossMode}
            onChange={(e) => patch({ dailyLossMode: e.target.value as DailyLossMode })}
            className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 text-xs text-slate-100"
          >
            <option value="none">Ninguno</option>
            <option value="soft">Soft (pausa hasta mañana)</option>
            <option value="hard">Hard (quema la cuenta)</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Límite DLL</label>
          <div className="flex gap-1.5">
            <input
              type="number"
              min={0}
              disabled={rule.dailyLossMode === 'none'}
              step={rule.dailyLossUnit === 'pct' ? 0.5 : 100}
              value={rule.dailyLossLimit}
              onChange={(e) => patch({ dailyLossLimit: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100 disabled:opacity-40"
            />
            <select
              disabled={rule.dailyLossMode === 'none'}
              value={rule.dailyLossUnit}
              onChange={(e) => patch({ dailyLossUnit: e.target.value as AmountUnit })}
              className="rounded border border-slate-700 bg-[#111827] px-2 py-1 text-xs text-slate-200 disabled:opacity-40"
            >
              <option value="usd">USD</option>
              <option value="pct">%</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PropFirmEditorModal: React.FC<PropFirmEditorModalProps> = ({
  firm,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<PropFirmConfig>(() => structuredClone(firm));

  const patch = (p: Partial<PropFirmConfig>) => setDraft((prev) => ({ ...prev, ...p }));

  const patchPhase = (idx: 0 | 1, p: Partial<EvalPhaseConfig>) => {
    setDraft((prev) => {
      const nextPhases: [EvalPhaseConfig, EvalPhaseConfig] = [
        { ...prev.phases[0] },
        { ...prev.phases[1] },
      ];
      nextPhases[idx] = { ...nextPhases[idx], ...p };
      return { ...prev, phases: nextPhases };
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#111827] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Editor de Reglas · {draft.firmName} ({draft.variantName})
            </h3>
            <p className="text-[11px] text-slate-400">
              Ajustá cualquier regla de costos, evaluación, drawdown o retiro. Todos los cambios se
              guardan localmente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* 1. Identification & Costs */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
              <h4 className="text-xs font-semibold text-emerald-300 uppercase">Identificación</h4>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Nombre de Firma</label>
                  <input
                    type="text"
                    value={draft.firmName}
                    onChange={(e) => patch({ firmName: e.target.value })}
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Variante</label>
                  <input
                    type="text"
                    value={draft.variantName}
                    onChange={(e) => patch({ variantName: e.target.value })}
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Tipo</label>
                  <select
                    value={draft.type}
                    onChange={(e) => patch({ type: e.target.value as PropFirmType })}
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="Futuros">Futuros</option>
                    <option value="CFDs">CFDs</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Tamaño Nominal ($)</label>
                  <input
                    type="number"
                    min={5000}
                    step={5000}
                    value={draft.accountSize}
                    onChange={(e) =>
                      patch({ accountSize: Math.max(1000, Number(e.target.value) || 50000) })
                    }
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
              <h4 className="text-xs font-semibold text-emerald-300 uppercase">
                Costos, Ciclo y Copy Trading
              </h4>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Tipo de Fee</label>
                  <select
                    value={draft.feeType}
                    onChange={(e) => patch({ feeType: e.target.value as FeeType })}
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1.5 text-xs text-slate-100"
                  >
                    <option value="one_time">Pago único</option>
                    <option value="monthly">Suscripción (c/21 días háb.)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Costo Inicial ($)</label>
                  <input
                    type="number"
                    min={1}
                    value={draft.initialFee}
                    onChange={(e) =>
                      patch({ initialFee: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Costo Reset ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={draft.resetFee}
                    onChange={(e) =>
                      patch({ resetFee: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Fee Activación ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft.activationFee}
                    onChange={(e) =>
                      patch({ activationFee: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Cuentas en Paralelo (1–{draft.maxParallelAccounts})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={draft.maxParallelAccounts}
                    value={draft.parallelAccounts}
                    onChange={(e) =>
                      patch({
                        parallelAccounts: Math.max(
                          1,
                          Math.min(draft.maxParallelAccounts, Number(e.target.value) || 1)
                        ),
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1.5 font-mono text-xs text-cyan-300"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Máx. cuentas simultáneas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={draft.maxParallelAccounts}
                    onChange={(e) => {
                      const maxP = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                      patch({
                        maxParallelAccounts: maxP,
                        parallelAccounts: Math.min(draft.parallelAccounts, maxP),
                      });
                    }}
                    className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.feeRefundable}
                  onChange={(e) => patch({ feeRefundable: e.target.checked })}
                  className="accent-emerald-500"
                />
                Fee inicial reembolsable en el 1er retiro
              </label>
            </div>
          </div>

          {/* 2. Evaluation Phases */}
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center text-xs font-semibold text-emerald-300 uppercase">
                Fases de Evaluación
                <MetricTooltip metricKey="consistency" />
              </h4>
              <div className="flex rounded-md border border-slate-700 bg-[#111827] p-0.5 text-[11px]">
                {([0, 1, 2] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => patch({ evalPhasesCount: cnt })}
                    className={`rounded px-2.5 py-0.5 font-medium ${
                      draft.evalPhasesCount === cnt
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cnt === 0 ? '0 (Instant)' : cnt === 1 ? '1-Step' : '2-Step'}
                  </button>
                ))}
              </div>
            </div>

            {draft.evalPhasesCount === 0 ? (
              <p className="text-xs text-slate-400">
                Cuenta Instant Funding: arranca directamente en fase fondeada tras abonar el fee
                inicial.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {([0, 1] as const).slice(0, draft.evalPhasesCount).map((idx) => {
                  const ph = draft.phases[idx];
                  return (
                    <div
                      key={idx}
                      className="rounded-md border border-slate-800 bg-[#111827] p-3 space-y-2.5"
                    >
                      <div className="text-xs font-semibold text-slate-200">Fase {idx + 1}</div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-3 sm:col-span-1">
                          <label className="mb-1 block text-[10px] text-slate-400">
                            Profit Target
                          </label>
                          <div className="flex gap-1">
                            <input
                              type="number"
                              min={1}
                              step={ph.profitTargetUnit === 'pct' ? 0.5 : 250}
                              value={ph.profitTarget}
                              onChange={(e) =>
                                patchPhase(idx, {
                                  profitTarget: Math.max(1, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                            />
                            <select
                              value={ph.profitTargetUnit}
                              onChange={(e) =>
                                patchPhase(idx, {
                                  profitTargetUnit: e.target.value as AmountUnit,
                                })
                              }
                              className="rounded border border-slate-700 bg-[#0B0F17] px-1.5 py-1 text-[11px] text-slate-200"
                            >
                              <option value="usd">$</option>
                              <option value="pct">%</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] text-slate-400">
                            Días mín.
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={ph.minTradingDays}
                            onChange={(e) =>
                              patchPhase(idx, {
                                minTradingDays: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] text-slate-400">
                            Consistencia (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={ph.consistencyCapPct}
                            onChange={(e) =>
                              patchPhase(idx, {
                                consistencyCapPct: Math.max(
                                  0,
                                  Math.min(100, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Drawdown Rules (Eval & Funded separate) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <DrawdownEditorSection
              title="Drawdown en Evaluación"
              rule={draft.evalDrawdown}
              onChange={(next) => patch({ evalDrawdown: next })}
            />
            <DrawdownEditorSection
              title="Drawdown en Fondeada"
              rule={draft.fundedDrawdown}
              onChange={(next) => patch({ fundedDrawdown: next })}
            />
          </div>

          {/* 4. Funded Payout Rules */}
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
            <h4 className="mb-3 text-xs font-semibold text-emerald-300 uppercase">
              Reglas de Retiro en Cuenta Fondeada
            </h4>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Profit Split (%)</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={draft.profitSplitPct}
                  onChange={(e) =>
                    patch({
                      profitSplitPct: Math.max(10, Math.min(100, Number(e.target.value) || 80)),
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-emerald-300"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Días ganadores / ciclo
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.minWinningDaysPerCycle}
                  onChange={(e) =>
                    patch({ minWinningDaysPerCycle: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Mín. $ / día ganador
                </label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  value={draft.minWinningDayProfit}
                  onChange={(e) =>
                    patch({ minWinningDayProfit: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Espera ciclo (días háb.)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.minCycleDays}
                  onChange={(e) =>
                    patch({ minCycleDays: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Consistencia fondeada (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.fundedConsistencyCapPct}
                  onChange={(e) =>
                    patch({
                      fundedConsistencyCapPct: Math.max(
                        0,
                        Math.min(100, Number(e.target.value) || 0)
                      ),
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Buffer obligatorio ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={draft.mandatoryBuffer}
                  onChange={(e) =>
                    patch({ mandatoryBuffer: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Profit Goal retiro ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={draft.minPayoutProfitGoal}
                  onChange={(e) =>
                    patch({ minPayoutProfitGoal: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  % máx. retirable del profit
                </label>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={draft.maxWithdrawableProfitPct}
                  onChange={(e) =>
                    patch({
                      maxWithdrawableProfitPct: Math.max(
                        5,
                        Math.min(100, Number(e.target.value) || 50)
                      ),
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Cap 1er retiro ($, 0=igual)
                </label>
                <input
                  type="number"
                  min={0}
                  step={250}
                  value={draft.firstPayoutCap}
                  onChange={(e) =>
                    patch({ firstPayoutCap: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Payout Cap ($, 0=sin cap)
                </label>
                <input
                  type="number"
                  min={0}
                  step={250}
                  value={draft.payoutCap}
                  onChange={(e) =>
                    patch({ payoutCap: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Máx. retiros (0=ilimitado)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.maxPayoutsPerAccount}
                  onChange={(e) =>
                    patch({ maxPayoutsPerAccount: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Colchón retenido post-retiro ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={draft.minCushionAfterPayout}
                  onChange={(e) =>
                    patch({ minCushionAfterPayout: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
            </div>

            {/* Post-payout floor lock & Flipping */}
            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-800 pt-3 sm:grid-cols-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#111827] px-3 py-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.lockFloorOnPayout}
                    onChange={(e) => patch({ lockFloorOnPayout: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  Bloquear MLL tras retiro en balance +
                </label>
                {draft.lockFloorOnPayout && (
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-xs text-slate-400">$</span>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={draft.postPayoutFloorOffset}
                      onChange={(e) =>
                        patch({ postPayoutFloorOffset: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-20 rounded border border-slate-700 bg-[#0B0F17] px-2 py-0.5 font-mono text-xs text-amber-300"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#111827] px-3 py-2">
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.fundedFlippingEnabled}
                    onChange={(e) => patch({ fundedFlippingEnabled: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  Flipping días restantes
                  <MetricTooltip metricKey="flipping" />
                </label>
                {draft.fundedFlippingEnabled && (
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-[11px] text-slate-400">Micro $</span>
                    <input
                      type="number"
                      min={10}
                      step={10}
                      value={draft.flippingMicroRiskUsd}
                      onChange={(e) =>
                        patch({ flippingMicroRiskUsd: Math.max(10, Number(e.target.value) || 50) })
                      }
                      className="w-16 rounded border border-slate-700 bg-[#0B0F17] px-2 py-0.5 font-mono text-xs text-cyan-300"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 bg-[#0D131F] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Save className="h-3.5 w-3.5" />
            Guardar Cambios
          </button>
        </div>
      </div>
    </div>
  );
};
