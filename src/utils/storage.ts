import { DEFAULT_PRESETS, DEFAULT_SETTINGS, DEFAULT_STRATEGY } from '../engine/presets';
import {
  PropFirmConfig,
  SimulationResult,
  SimulationSettings,
  StrategyConfig,
} from '../types/quant';

const STORAGE_KEY = 'propquant_lab_workspace_v1';

export interface PersistedWorkspace {
  version: number;
  savedAt: string;
  strategy: StrategyConfig;
  firms: PropFirmConfig[];
  settings: SimulationSettings;
}

export function loadWorkspace(): {
  strategy: StrategyConfig;
  firms: PropFirmConfig[];
  settings: SimulationSettings;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        strategy: structuredClone(DEFAULT_STRATEGY),
        firms: structuredClone(DEFAULT_PRESETS),
        settings: structuredClone(DEFAULT_SETTINGS),
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    const strategy: StrategyConfig = {
      ...structuredClone(DEFAULT_STRATEGY),
      ...(parsed.strategy ?? {}),
    };
    const settings: SimulationSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      ...(parsed.settings ?? {}),
    };
    const firms: PropFirmConfig[] =
      Array.isArray(parsed.firms) && parsed.firms.length > 0
        ? parsed.firms
        : structuredClone(DEFAULT_PRESETS);

    return { strategy, firms, settings };
  } catch {
    return {
      strategy: structuredClone(DEFAULT_STRATEGY),
      firms: structuredClone(DEFAULT_PRESETS),
      settings: structuredClone(DEFAULT_SETTINGS),
    };
  }
}

export function saveWorkspace(
  strategy: StrategyConfig,
  firms: PropFirmConfig[],
  settings: SimulationSettings
): void {
  try {
    const payload: PersistedWorkspace = {
      version: 1,
      savedAt: new Date().toISOString(),
      strategy,
      firms,
      settings,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function exportWorkspaceJson(
  strategy: StrategyConfig,
  firms: PropFirmConfig[],
  settings: SimulationSettings
): void {
  const payload: PersistedWorkspace = {
    version: 1,
    savedAt: new Date().toISOString(),
    strategy,
    firms,
    settings,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `propquant-lab-config-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseWorkspaceJson(jsonText: string): {
  strategy: StrategyConfig;
  firms: PropFirmConfig[];
  settings: SimulationSettings;
} {
  const parsed = JSON.parse(jsonText) as Partial<PersistedWorkspace>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El JSON no tiene una estructura válida de PropQuant Lab.');
  }
  if (!parsed.strategy && !parsed.firms) {
    throw new Error('El archivo JSON debe contener al menos "strategy" o "firms".');
  }
  return {
    strategy: {
      ...structuredClone(DEFAULT_STRATEGY),
      ...(parsed.strategy ?? {}),
    },
    firms:
      Array.isArray(parsed.firms) && parsed.firms.length > 0
        ? parsed.firms
        : structuredClone(DEFAULT_PRESETS),
    settings: {
      ...structuredClone(DEFAULT_SETTINGS),
      ...(parsed.settings ?? {}),
    },
  };
}

export function exportComparisonCsv(results: SimulationResult[]): void {
  const headers = [
    'Firma',
    'Variante',
    'Tipo',
    'Estrategia',
    'Cuentas_Paralelo',
    'Neto_Anual_Media_USD',
    'Neto_Anual_Mediana_USD',
    'Neto_Anual_P10_USD',
    'Neto_Anual_P90_USD',
    'Cuentas_Anio_Media',
    'Tasa_Paso_Eval_Pct',
    'Prob_Al_Menos_1_Retiro_Pct',
    'EV_Por_Cuenta_USD',
    'ROI_Por_Cuenta_Pct',
    'Peor_Caja_P10_USD',
    'Peor_Caja_P10_Multiplo_Fees',
    'Riesgo_Anio_Negativo_Pct',
    'Riesgo_Ruina_Capital_Pct',
    'Dias_Medianos_1er_Retiro',
    'Eficiencia_Capital',
    'Costo_Por_1USD_DD_Util',
  ];

  const escape = (val: string | number | null) => {
    const s = val === null ? '' : String(val);
    return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const rows = results.map((r) => [
    r.firmName,
    r.variantName,
    r.type,
    r.strategyTag,
    r.parallelAccounts,
    r.annualNetMean.toFixed(2),
    r.annualNetMedian.toFixed(2),
    r.annualNetP10.toFixed(2),
    r.annualNetP90.toFixed(2),
    r.accountsPerYearMean.toFixed(2),
    r.evalPassRatePct.toFixed(2),
    r.probAtLeastOnePayoutPct.toFixed(2),
    r.evPerAccount.toFixed(2),
    r.roiPerAccountPct.toFixed(2),
    r.worstCashP10.toFixed(2),
    r.worstCashP10InFees.toFixed(2),
    r.negativeYearRiskPct.toFixed(2),
    r.ruinRiskPct.toFixed(2),
    r.medianDaysToFirstPayout !== null ? r.medianDaysToFirstPayout.toFixed(1) : '',
    r.capitalEfficiency.toFixed(3),
    r.costPerUsefulDdDollar.toFixed(4),
  ]);

  const csvContent =
    [headers.join(','), ...rows.map((row) => row.map(escape).join(','))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `propquant-lab-comparativa-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
