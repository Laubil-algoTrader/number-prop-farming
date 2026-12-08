import React, { useRef } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Download,
  FileSpreadsheet,
  Flame,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Upload,
} from 'lucide-react';
import { IterationCount, SimulationSettings } from '../types/quant';

export type ActiveTab = 'dashboard' | 'strategy' | 'firms' | 'optimizer';

interface HeaderBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  settings: SimulationSettings;
  onSettingsChange: (patch: Partial<SimulationSettings>) => void;
  isRunning: boolean;
  progress: { percent: number; label: string } | null;
  lastElapsedMs: number | null;
  selectedFirmsCount: number;
  hasResults: boolean;
  onRunSimulation: () => void;
  onCancelSimulation: () => void;
  onExportJson: () => void;
  onImportJson: (text: string) => void;
  onExportCsv: () => void;
  onResetDefaults: () => void;
}

const ITERATION_OPTIONS: IterationCount[] = [1000, 3000, 5000, 10000];

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeTab,
  onTabChange,
  settings,
  onSettingsChange,
  isRunning,
  progress,
  lastElapsedMs,
  selectedFirmsCount,
  hasResults,
  onRunSimulation,
  onCancelSimulation,
  onExportJson,
  onImportJson,
  onExportCsv,
  onResetDefaults,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const tabs: { id: ActiveTab; label: string; shortLabel: string; icon: React.ReactNode; badge?: string }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard & Comparativa',
      shortLabel: 'Dashboard',
      icon: <BarChart3 className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'strategy',
      label: 'Estrategia (Módulo A)',
      shortLabel: 'Estrategia',
      icon: <Sliders className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'firms',
      label: 'Prop Firms (Módulo B)',
      shortLabel: 'Prop Firms',
      icon: <Building2 className="h-4 w-4 shrink-0" />,
      badge: `${selectedFirmsCount}`,
    },
    {
      id: 'optimizer',
      label: 'Optimizador de Riesgo',
      shortLabel: 'Optimizador',
      icon: <Flame className="h-4 w-4 shrink-0" />,
    },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#0B0F17]/95 backdrop-blur-md">
      {/* Upper terminal bar */}
      <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 shadow-inner">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-100">PropQuant Lab</h1>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                MC ENGINE
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Simulador Monte Carlo · Futuros &amp; CFDs · Web Worker 60 FPS
            </p>
          </div>
        </div>

        {/* Simulation controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Iterations */}
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#111827] p-0.5">
            <span className="px-2 text-[11px] font-medium text-slate-400">Caminos:</span>
            {ITERATION_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onSettingsChange({ iterations: n })}
                className={`rounded-md px-2 py-1 font-mono text-xs transition-colors ${
                  settings.iterations === n
                    ? 'bg-emerald-500/20 font-semibold text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {n.toLocaleString('es-AR')}
              </button>
            ))}
          </div>

          {/* Available Capital */}
          <label className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] px-2.5 py-1.5 text-xs">
            <span className="text-slate-400">Mi Capital:</span>
            <span className="font-mono text-slate-500">$</span>
            <input
              type="number"
              min={100}
              step={250}
              value={settings.userCapital}
              onChange={(e) =>
                onSettingsChange({ userCapital: Math.max(100, Number(e.target.value) || 0) })
              }
              className="w-20 bg-transparent font-mono text-xs font-semibold text-slate-100 focus:outline-none"
            />
          </label>

          {/* Primary Run / Cancel CTA */}
          {isRunning ? (
            <button
              type="button"
              onClick={onCancelSimulation}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/30"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Cancelar
            </button>
          ) : (
            <button
              type="button"
              onClick={onRunSimulation}
              disabled={selectedFirmsCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition-all hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Simular ({selectedFirmsCount})
            </button>
          )}

          {/* Persistence & Export tools */}
          <div className="flex items-center gap-1 border-l border-slate-800 pl-2">
            <button
              type="button"
              onClick={onExportJson}
              title="Exportar configuración completa a JSON"
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#111827] px-2 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden md:inline">JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Importar configuración desde JSON"
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#111827] px-2 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Importar</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === 'string') {
                    onImportJson(reader.result);
                  }
                };
                reader.readAsText(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={onExportCsv}
              disabled={!hasResults}
              title="Exportar tabla comparativa a CSV"
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#111827] px-2 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden md:inline">CSV</span>
            </button>
            <button
              type="button"
              onClick={onResetDefaults}
              title="Restaurar estrategia y presets de fábrica"
              className="inline-flex items-center rounded-md border border-slate-800 bg-[#111827] p-1.5 text-slate-400 transition-colors hover:border-slate-700 hover:text-amber-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs + live Worker telemetry */}
      <div className="border-t border-slate-800/70 bg-[#0D131F]">
        <div className="mx-auto flex max-w-[1640px] items-center justify-between gap-4 px-4 sm:px-6">
          <nav className="flex flex-wrap items-center gap-0.5 sm:gap-1">
            {tabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onTabChange(t.id)}
                  className={`relative flex items-center gap-1.5 whitespace-nowrap px-2.5 py-2.5 text-xs font-medium transition-colors sm:px-3 ${
                    active
                      ? 'text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.icon}
                  <span className="hidden 2xl:inline">{t.label}</span>
                  <span className="2xl:hidden">{t.shortLabel}</span>
                  {t.badge && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-emerald-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Status / Elapsed indicator */}
          <div className="hidden items-center gap-3 font-mono text-[11px] text-slate-400 lg:flex">
            {isRunning && progress ? (
              <div className="flex items-center gap-2.5">
                <span className="max-w-[260px] truncate text-emerald-300">{progress.label}</span>
                <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-150"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
                <span className="w-9 text-right text-emerald-300">{progress.percent}%</span>
              </div>
            ) : (
              lastElapsedMs !== null && (
                <span className="text-slate-500">
                  Última corrida: <strong className="text-slate-300">{lastElapsedMs} ms</strong> ·
                  Seed {settings.useFixedSeed ? `#${settings.seed}` : 'aleatoria'}
                </span>
              )
            )}
          </div>
        </div>
      </div>

      {/* Full-width slim progress bar during active worker runs */}
      {isRunning && progress && (
        <div className="h-0.5 w-full bg-slate-900">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 transition-all duration-150"
            style={{ width: `${Math.max(4, progress.percent)}%` }}
          />
        </div>
      )}
    </header>
  );
};
