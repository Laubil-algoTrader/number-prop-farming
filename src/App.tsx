import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PRESETS, DEFAULT_SETTINGS, DEFAULT_STRATEGY } from './engine/presets';
import {
  HeatmapConfig,
  HeatmapResult,
  PropFirmConfig,
  RiskUnit,
  SensitivityResult,
  SimulationResult,
  SimulationSettings,
  StrategyConfig,
  StressAxis,
  WorkerRequest,
  WorkerResponse,
} from './types/quant';
import {
  exportComparisonCsv,
  exportWorkspaceJson,
  loadWorkspace,
  parseWorkspaceJson,
  saveWorkspace,
} from './utils/storage';
import { AssumptionsDisclaimer } from './components/AssumptionsDisclaimer';
import { ChartsPanel } from './components/ChartsPanel';
import { ComparisonTable } from './components/ComparisonTable';
import { ActiveTab, HeaderBar } from './components/HeaderBar';
import { PropFirmsModule } from './components/PropFirmsModule';
import { QuickControlBar } from './components/QuickControlBar';
import { RiskOptimizerTab } from './components/RiskOptimizerTab';
import { StrategyModule } from './components/StrategyModule';

export function App() {
  const [initialState] = useState(() => loadWorkspace());
  const [strategy, setStrategy] = useState<StrategyConfig>(initialState.strategy);
  const [firms, setFirms] = useState<PropFirmConfig[]>(initialState.firms);
  const [settings, setSettings] = useState<SimulationSettings>(initialState.settings);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');

  // Simulation outputs
  const [results, setResults] = useState<SimulationResult[]>([]);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [sensitivityResult, setSensitivityResult] = useState<SensitivityResult | null>(null);
  const [stressAxis, setStressAxis] = useState<StressAxis>('winrate');
  const [heatmapResult, setHeatmapResult] = useState<HeatmapResult | null>(null);

  // Worker state
  const workerRef = useRef<Worker | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const [activeJob, setActiveJob] = useState<'MAIN' | 'SENSITIVITY' | 'HEATMAP' | null>(null);
  const [progress, setProgress] = useState<{ percent: number; label: string } | null>(null);
  const [lastElapsedMs, setLastElapsedMs] = useState<number | null>(null);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const showToast = useCallback((kind: 'info' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // Persist workspace to localStorage whenever configs change
  useEffect(() => {
    saveWorkspace(strategy, firms, settings);
  }, [strategy, firms, settings]);

  const spawnWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
    }
    const w = new Worker(new URL('./workers/mc.worker.ts', import.meta.url), {
      type: 'module',
    });

    w.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.runId !== activeRunIdRef.current) return;

      if (msg.type === 'PROGRESS') {
        setProgress({ percent: msg.percent, label: msg.label });
        return;
      }

      if (msg.type === 'MAIN_RESULT') {
        setResults(msg.results);
        setSelectedRowId((prev) =>
          prev && msg.results.some((r) => r.id === prev) ? prev : msg.results[0]?.id ?? null
        );
        setLastElapsedMs(msg.elapsedMs);
        setActiveJob(null);
        setProgress(null);
        return;
      }

      if (msg.type === 'SENSITIVITY_RESULT') {
        setSensitivityResult(msg.result);
        setLastElapsedMs(msg.elapsedMs);
        setActiveJob(null);
        setProgress(null);
        return;
      }

      if (msg.type === 'HEATMAP_RESULT') {
        setHeatmapResult(msg.result);
        setLastElapsedMs(msg.elapsedMs);
        setActiveJob(null);
        setProgress(null);
        return;
      }

      if (msg.type === 'ERROR') {
        setActiveJob(null);
        setProgress(null);
        showToast('error', msg.message);
      }
    };

    w.onerror = (err) => {
      setActiveJob(null);
      setProgress(null);
      showToast('error', `Error en Web Worker: ${err.message}`);
    };

    workerRef.current = w;
    return w;
  }, [showToast]);

  // Spawn Web Worker and launch initial auto-simulation safely under React 19 StrictMode
  useEffect(() => {
    const w = spawnWorker();
    const runId = `init-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    activeRunIdRef.current = runId;
    setActiveJob('MAIN');
    setProgress({ percent: 2, label: 'Inicializando Monte Carlo...' });

    const req: WorkerRequest = {
      type: 'RUN_MAIN',
      runId,
      strategy: initialState.strategy,
      firms: initialState.firms,
      settings: initialState.settings,
    };
    w.postMessage(req);

    return () => {
      activeRunIdRef.current = null;
      w.terminate();
      if (workerRef.current === w) {
        workerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spawnWorker]);

  const cancelCurrentJob = useCallback(() => {
    activeRunIdRef.current = null;
    spawnWorker(); // Immediately terminates running worker & creates a fresh idle one
    setActiveJob(null);
    setProgress(null);
    showToast('info', 'Simulación cancelada.');
  }, [spawnWorker, showToast]);

  const runMainSimulation = useCallback(
    (
      overrideStrategy?: StrategyConfig,
      overrideFirms?: PropFirmConfig[],
      overrideSettings?: SimulationSettings
    ) => {
      const st = overrideStrategy ?? strategy;
      const fm = overrideFirms ?? firms;
      const cfg = overrideSettings ?? settings;
      if (!fm.some((f) => f.selected)) {
        showToast('error', 'Seleccioná al menos una prop firm antes de simular.');
        return;
      }
      const w = activeJob ? spawnWorker() : (workerRef.current ?? spawnWorker());
      const runId = `main-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      activeRunIdRef.current = runId;
      setActiveJob('MAIN');
      setProgress({ percent: 2, label: 'Inicializando Monte Carlo...' });

      const req: WorkerRequest = {
        type: 'RUN_MAIN',
        runId,
        strategy: st,
        firms: fm,
        settings: cfg,
      };
      w.postMessage(req);
    },
    [strategy, firms, settings, activeJob, spawnWorker, showToast]
  );

  const runStressTest = useCallback(
    (axis: StressAxis) => {
      setStressAxis(axis);
      if (!firms.some((f) => f.selected)) {
        showToast('error', 'Seleccioná al menos una prop firm para correr el Stress Test.');
        return;
      }
      const w = activeJob ? spawnWorker() : (workerRef.current ?? spawnWorker());
      const runId = `stress-${Date.now()}`;
      activeRunIdRef.current = runId;
      setActiveJob('SENSITIVITY');
      setProgress({ percent: 3, label: 'Iniciando Stress Test...' });

      const req: WorkerRequest = {
        type: 'RUN_SENSITIVITY',
        runId,
        strategy,
        firms,
        settings,
        axis,
      };
      w.postMessage(req);
    },
    [strategy, firms, settings, activeJob, spawnWorker, showToast]
  );

  const runHeatmap = useCallback(
    (firm: PropFirmConfig, heatmapConfig: HeatmapConfig) => {
      const w = activeJob ? spawnWorker() : (workerRef.current ?? spawnWorker());
      const runId = `heat-${Date.now()}`;
      activeRunIdRef.current = runId;
      setActiveJob('HEATMAP');
      setProgress({ percent: 2, label: `Barriendo grilla ${heatmapConfig.gridSize}×${heatmapConfig.gridSize}...` });

      const req: WorkerRequest = {
        type: 'RUN_HEATMAP',
        runId,
        strategy,
        firm,
        settings,
        heatmapConfig,
      };
      w.postMessage(req);
    },
    [strategy, settings, activeJob, spawnWorker]
  );

  const handleImportJson = (jsonText: string) => {
    try {
      const imported = parseWorkspaceJson(jsonText);
      setStrategy(imported.strategy);
      setFirms(imported.firms);
      setSettings(imported.settings);
      setSensitivityResult(null);
      setHeatmapResult(null);
      showToast('info', 'Configuración importada correctamente. Ejecutando simulación...');
      runMainSimulation(imported.strategy, imported.firms, imported.settings);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'No se pudo importar el archivo JSON.'
      );
    }
  };

  const handleResetDefaults = () => {
    const defStrat = structuredClone(DEFAULT_STRATEGY);
    const defFirms = structuredClone(DEFAULT_PRESETS);
    const defSet = structuredClone(DEFAULT_SETTINGS);
    setStrategy(defStrat);
    setFirms(defFirms);
    setSettings(defSet);
    setSensitivityResult(null);
    setHeatmapResult(null);
    showToast('info', 'Configuración y presets restaurados a valores de fábrica.');
    runMainSimulation(defStrat, defFirms, defSet);
  };

  const handleApplyOptimalRisk = (evalRisk: number, fundedRisk: number, unit: RiskUnit) => {
    const postRatio =
      strategy.fundedRiskValue > 0
        ? strategy.fundedPostBufferRiskValue / strategy.fundedRiskValue
        : 0.7;
    const nextStrategy: StrategyConfig = {
      ...strategy,
      evalRiskUnit: unit,
      evalRiskValue: evalRisk,
      fundedRiskUnit: unit,
      fundedRiskValue: fundedRisk,
      fundedPostBufferRiskValue:
        unit === 'pct'
          ? Number((fundedRisk * postRatio).toFixed(2))
          : Math.max(10, Math.round(fundedRisk * postRatio)),
    };
    setStrategy(nextStrategy);
    showToast(
      'info',
      `Riesgo óptimo aplicado: Eval ${unit === 'pct' ? `${evalRisk}%` : `$${evalRisk}`} · Fond ${unit === 'pct' ? `${fundedRisk}%` : `$${fundedRisk}`}.`
    );
  };

  const selectedFirmsCount = firms.filter((f) => f.selected).length;

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      <HeaderBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        settings={settings}
        onSettingsChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        isRunning={activeJob !== null}
        progress={progress}
        lastElapsedMs={lastElapsedMs}
        selectedFirmsCount={selectedFirmsCount}
        hasResults={results.length > 0}
        onRunSimulation={() => {
          setActiveTab('dashboard');
          runMainSimulation();
        }}
        onCancelSimulation={cancelCurrentJob}
        onExportJson={() => {
          exportWorkspaceJson(strategy, firms, settings);
          showToast('info', 'Configuración exportada a JSON.');
        }}
        onImportJson={handleImportJson}
        onExportCsv={() => {
          exportComparisonCsv(results);
          showToast('info', 'Tabla comparativa exportada a CSV.');
        }}
        onResetDefaults={handleResetDefaults}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 max-w-md rounded-lg border px-4 py-2.5 text-xs font-medium shadow-2xl backdrop-blur-md transition-all bg-[#111827]/95 border-slate-700 text-slate-100">
          <span
            className={
              toast.kind === 'error' ? 'text-rose-400' : 'text-emerald-400'
            }
          >
            {toast.kind === 'error' ? '⚠ ' : '✓ '}
          </span>
          {toast.text}
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto max-w-[1640px] space-y-5 px-4 py-5 sm:px-6">
        {activeTab === 'dashboard' && (
          <>
            <QuickControlBar
              strategy={strategy}
              firms={firms}
              onStrategyChange={setStrategy}
              onFirmsChange={setFirms}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onRunSimulation={() => runMainSimulation()}
            />

            <ComparisonTable
              results={results}
              userCapital={settings.userCapital}
              selectedRowId={selectedRowId}
              onSelectRow={setSelectedRowId}
            />

            <ChartsPanel
              results={results}
              selectedRowId={selectedRowId}
              onSelectRow={setSelectedRowId}
              sensitivityResult={sensitivityResult}
              isRunningStress={activeJob === 'SENSITIVITY'}
              stressAxis={stressAxis}
              onChangeStressAxis={setStressAxis}
              onRunStressTest={runStressTest}
            />

            <AssumptionsDisclaimer />
          </>
        )}

        {activeTab === 'strategy' && (
          <>
            <StrategyModule
              strategy={strategy}
              onChange={setStrategy}
              onRunSimulation={() => {
                setActiveTab('dashboard');
                runMainSimulation();
              }}
            />
            <AssumptionsDisclaimer />
          </>
        )}

        {activeTab === 'firms' && (
          <PropFirmsModule
            firms={firms}
            onChange={setFirms}
            onRunSimulation={() => {
              setActiveTab('dashboard');
              runMainSimulation();
            }}
          />
        )}

        {activeTab === 'optimizer' && (
          <>
            <RiskOptimizerTab
              firms={firms}
              heatmapResult={heatmapResult}
              isRunning={activeJob === 'HEATMAP'}
              progress={activeJob === 'HEATMAP' ? progress : null}
              onRunHeatmap={runHeatmap}
              onCancel={cancelCurrentJob}
              onApplyOptimalRisk={handleApplyOptimalRisk}
            />
            <AssumptionsDisclaimer />
          </>
        )}
      </main>
    </div>
  );
}

export default App;
