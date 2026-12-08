import {
  runComparisonSimulation,
  runRiskHeatmap,
  runSensitivityAnalysis,
} from '../engine/simulator';
import { WorkerRequest, WorkerResponse } from '../types/quant';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  const t0 = performance.now();

  try {
    if (req.type === 'RUN_MAIN') {
      const results = runComparisonSimulation(
        req.firms,
        req.strategy,
        req.settings,
        (done, total, label) => {
          const msg: WorkerResponse = {
            type: 'PROGRESS',
            runId: req.runId,
            job: 'MAIN',
            percent: Math.min(100, Math.round((done / Math.max(1, total)) * 100)),
            label: label ?? 'Simulando...',
          };
          ctx.postMessage(msg);
        }
      );

      const response: WorkerResponse = {
        type: 'MAIN_RESULT',
        runId: req.runId,
        results,
        elapsedMs: Math.round(performance.now() - t0),
      };
      ctx.postMessage(response);
      return;
    }

    if (req.type === 'RUN_SENSITIVITY') {
      const result = runSensitivityAnalysis(
        req.firms,
        req.strategy,
        req.settings,
        req.axis,
        (done, total, label) => {
          const msg: WorkerResponse = {
            type: 'PROGRESS',
            runId: req.runId,
            job: 'SENSITIVITY',
            percent: Math.min(100, Math.round((done / Math.max(1, total)) * 100)),
            label: label ?? 'Calculando stress test...',
          };
          ctx.postMessage(msg);
        }
      );

      const response: WorkerResponse = {
        type: 'SENSITIVITY_RESULT',
        runId: req.runId,
        result,
        elapsedMs: Math.round(performance.now() - t0),
      };
      ctx.postMessage(response);
      return;
    }

    if (req.type === 'RUN_HEATMAP') {
      const result = runRiskHeatmap(
        req.firm,
        req.strategy,
        req.settings,
        req.heatmapConfig,
        (done, total, label) => {
          const msg: WorkerResponse = {
            type: 'PROGRESS',
            runId: req.runId,
            job: 'HEATMAP',
            percent: Math.min(100, Math.round((done / Math.max(1, total)) * 100)),
            label: label ?? 'Optimizando grilla...',
          };
          ctx.postMessage(msg);
        }
      );

      const response: WorkerResponse = {
        type: 'HEATMAP_RESULT',
        runId: req.runId,
        result,
        elapsedMs: Math.round(performance.now() - t0),
      };
      ctx.postMessage(response);
    }
  } catch (err) {
    const response: WorkerResponse = {
      type: 'ERROR',
      runId: req.runId,
      message: err instanceof Error ? err.message : 'Error inesperado en la simulación Monte Carlo.',
    };
    ctx.postMessage(response);
  }
};
