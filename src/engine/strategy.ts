import {
  DiscreteOutcome,
  HistoricalStrategyDataset,
  HistoricalTrade,
  StrategyConfig,
  StrategyStatsSummary,
} from '../types/quant';
import { pearsonCorrelation, SeededRNG } from './prng';

export interface CalendarDayBucket {
  date: string;
  tradesR: number[];
}

export interface StrategyBundle {
  tag: string;
  mode: 'parametric' | 'historical';
  calendarDays?: CalendarDayBucket[];
}

/** Normalize discrete outcome weights so they sum cleanly to 1.0 */
export function normalizeDiscreteOutcomes(outcomes: DiscreteOutcome[]): {
  rValue: number;
  prob: number;
  label: string;
}[] {
  const valid = outcomes.filter((o) => Number.isFinite(o.probPct) && o.probPct > 0);
  const total = valid.reduce((acc, o) => acc + o.probPct, 0);
  if (total <= 0) {
    return [
      { label: 'Win', rValue: 1.5, prob: 0.45 },
      { label: 'Loss', rValue: -1.0, prob: 0.55 },
    ];
  }
  return valid.map((o) => ({
    label: o.label,
    rValue: o.rValue,
    prob: o.probPct / total,
  }));
}

/** Compute effective Markov regime win rates while preserving exact unconditional mean WR */
export function computeMarkovRegimeWinRates(
  baseWinRate: number,
  autocorr: number
): { wGood: number; wBad: number; pStay: number } {
  const w = Math.max(0.01, Math.min(0.99, baseWinRate));
  const rho = Math.max(0, Math.min(0.85, autocorr));
  if (rho <= 0.0001) {
    return { wGood: w, wBad: w, pStay: 0.5 };
  }
  const headroom = Math.min(w, 1 - w);
  const shift = headroom * 0.65 * Math.sqrt(rho);
  const pStay = 0.5 + 0.45 * rho;
  return {
    wGood: Math.min(0.995, w + shift),
    wBad: Math.max(0.005, w - shift),
    pStay,
  };
}

/** Parse a date token into YYYY-MM-DD */
function normalizeDateToken(raw: string): string | null {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return null;

  // ISO YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY (common in Spanish/LatAm exports)
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const a = Number(dmyMatch[1]);
    const b = Number(dmyMatch[2]);
    const y = dmyMatch[3];
    // If first part > 12 it is definitely DD/MM/YYYY; default to DD/MM/YYYY if ambiguous unless b > 12
    const day = b > 12 ? b : a;
    const month = b > 12 ? a : b;
    return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return null;
}

/** Parse numeric string supporting both dot and comma decimals, currency symbols */
function parseNumericCell(raw: string): number {
  let s = raw.trim().replace(/^["']|["']$/g, '');
  s = s.replace(/[$€£\s]/g, '');
  // Handle European format like "1.250,50" -> "1250.50"
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    // Could be decimal comma like "-1,25"
    s = s.replace(',', '.');
  }
  return Number(s);
}

export interface CsvParseResult {
  trades: HistoricalTrade[];
  detectedUnit: 'r' | 'usd';
  warnings: string[];
}

export function parseHistoricalCsv(text: string, usdPerR: number): CsvParseResult {
  const warnings: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { trades: [], detectedUnit: 'r', warnings: ['El archivo o texto está vacío.'] };
  }

  // Auto-detect delimiter
  const firstLine = lines[0];
  let delimiter = ',';
  const semicolons = (firstLine.match(/;/g) || []).length;
  const tabs = (firstLine.match(/\t/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  if (tabs >= commas && tabs >= semicolons && tabs > 0) delimiter = '\t';
  else if (semicolons > commas) delimiter = ';';

  const splitRow = (line: string) => line.split(delimiter).map((c) => c.trim());
  const firstCells = splitRow(firstLine);

  // Determine whether line 0 is a header
  const lowerHeaders = firstCells.map((c) => c.toLowerCase().replace(/^["']|["']$/g, ''));
  const hasHeader = lowerHeaders.some((h) =>
    /^(fecha|date|day|time|timestamp|pnl|pnl_r|pnl_usd|r|profit|net_pnl|return|return_r|resultado)/.test(
      h
    )
  );

  let dateIdx = 0;
  let rIdx = -1;
  let usdIdx = -1;
  let startRow = 0;

  if (hasHeader) {
    startRow = 1;
    dateIdx = lowerHeaders.findIndex((h) =>
      /(fecha|date|day|time|timestamp|dia|día)/.test(h)
    );
    if (dateIdx < 0) dateIdx = 0;

    rIdx = lowerHeaders.findIndex((h) =>
      /^(pnl_r|r|r_multiple|return_r|result_r|resultado_r|r_neto)$/.test(h)
    );
    usdIdx = lowerHeaders.findIndex((h) =>
      /^(pnl_usd|pnl|profit|net_pnl|usd|resultado_usd|ganancia|net_profit)$/.test(h)
    );

    if (rIdx < 0 && usdIdx < 0) {
      // Fallback: pick second column and infer unit from header
      const fallbackIdx = dateIdx === 0 ? 1 : 0;
      if (lowerHeaders[fallbackIdx]?.includes('usd') || lowerHeaders[fallbackIdx]?.includes('$')) {
        usdIdx = fallbackIdx;
      } else {
        rIdx = fallbackIdx;
      }
    }
  } else {
    dateIdx = 0;
    // Heuristic: if average absolute value of col 1 > 15, assume USD else R
    const sampleVals = lines
      .slice(0, Math.min(25, lines.length))
      .map((l) => Math.abs(parseNumericCell(splitRow(l)[1] ?? '')))
      .filter((v) => Number.isFinite(v));
    const avgAbs =
      sampleVals.length > 0 ? sampleVals.reduce((a, b) => a + b, 0) / sampleVals.length : 1;
    if (avgAbs > 15) usdIdx = 1;
    else rIdx = 1;
  }

  const detectedUnit: 'r' | 'usd' = rIdx >= 0 ? 'r' : 'usd';
  const safeUsdPerR = Math.max(1, usdPerR || 400);
  const trades: HistoricalTrade[] = [];
  let skipped = 0;

  for (let i = startRow; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    if (cols.length < 2) {
      skipped++;
      continue;
    }
    const date = normalizeDateToken(cols[dateIdx] ?? '');
    if (!date) {
      skipped++;
      continue;
    }

    const rVal = rIdx >= 0 ? parseNumericCell(cols[rIdx] ?? '') : NaN;
    const usdVal = usdIdx >= 0 ? parseNumericCell(cols[usdIdx] ?? '') : NaN;

    if (Number.isFinite(rVal)) {
      trades.push({
        date,
        pnlR: rVal,
        pnlUsd: Number.isFinite(usdVal) ? usdVal : undefined,
      });
    } else if (Number.isFinite(usdVal)) {
      trades.push({
        date,
        pnlR: usdVal / safeUsdPerR,
        pnlUsd: usdVal,
      });
    } else {
      skipped++;
    }
  }

  trades.sort((a, b) => a.date.localeCompare(b.date));

  if (skipped > 0) {
    warnings.push(`Se omitieron ${skipped} fila(s) con formato inválido.`);
  }
  if (trades.length === 0) {
    warnings.push('No se encontraron operaciones válidas. Verificá columnas fecha y pnl_r / pnl_usd.');
  }

  return { trades, detectedUnit, warnings };
}

/** Recompute normalized pnlR when user edits usdPerR on a USD-sourced dataset */
export function getEffectiveTradeR(trade: HistoricalTrade, dataset: HistoricalStrategyDataset): number {
  if (dataset.sourceUnit === 'usd' && trade.pnlUsd !== undefined) {
    return trade.pnlUsd / Math.max(1, dataset.usdPerR);
  }
  return trade.pnlR;
}

/**
 * Group one or more historical datasets onto their real shared calendar of trading days.
 * Days where multiple strategies traded preserve both systems' trades in the same day bucket.
 */
export function buildCalendarDays(datasets: HistoricalStrategyDataset[]): CalendarDayBucket[] {
  const dayMap = new Map<string, number[]>();
  for (const ds of datasets) {
    for (const t of ds.trades) {
      const r = getEffectiveTradeR(t, ds);
      let arr = dayMap.get(t.date);
      if (!arr) {
        arr = [];
        dayMap.set(t.date, arr);
      }
      arr.push(r);
    }
  }
  const dates = Array.from(dayMap.keys()).sort();
  return dates.map((date) => ({
    date,
    tradesR: dayMap.get(date)!,
  }));
}

/** Build the list of strategy bundles to run depending on mode and combiner setting */
export function buildStrategyBundles(strategy: StrategyConfig): StrategyBundle[] {
  if (strategy.mode === 'parametric') {
    return [{ tag: 'Paramétrica', mode: 'parametric' }];
  }

  const enabled = strategy.historicalDatasets.filter((d) => d.enabled && d.trades.length > 0);
  if (enabled.length === 0) {
    return [{ tag: 'Paramétrica (fallback)', mode: 'parametric' }];
  }

  if (enabled.length === 1 || strategy.historicalCompareMode === 'combined_only') {
    const label =
      enabled.length === 1 ? enabled[0].name : `Combinadas (${enabled.length} sistemas)`;
    return [
      {
        tag: label,
        mode: 'historical',
        calendarDays: buildCalendarDays(enabled),
      },
    ];
  }

  // Compare each enabled strategy alone + combined ("Juntas") respecting shared calendar
  const bundles: StrategyBundle[] = enabled.map((ds) => ({
    tag: ds.name,
    mode: 'historical',
    calendarDays: buildCalendarDays([ds]),
  }));

  bundles.push({
    tag: 'Combinadas (Juntas)',
    mode: 'historical',
    calendarDays: buildCalendarDays(enabled),
  });

  return bundles;
}

/** Compute pairwise daily R correlation matrix between historical datasets */
export function computeDailyCorrelationMatrix(datasets: HistoricalStrategyDataset[]): {
  names: string[];
  ids: string[];
  matrix: number[][];
  sharedDays: number;
} {
  if (datasets.length === 0) {
    return { names: [], ids: [], matrix: [], sharedDays: 0 };
  }

  // Union of all dates across datasets
  const dateSet = new Set<string>();
  const perDatasetDaily = datasets.map((ds) => {
    const m = new Map<string, number>();
    for (const t of ds.trades) {
      dateSet.add(t.date);
      m.set(t.date, (m.get(t.date) ?? 0) + getEffectiveTradeR(t, ds));
    }
    return m;
  });

  const allDates = Array.from(dateSet).sort();
  const vectors = perDatasetDaily.map((m) => allDates.map((d) => m.get(d) ?? 0));

  const matrix: number[][] = datasets.map((_, i) =>
    datasets.map((__, j) => (i === j ? 1 : pearsonCorrelation(vectors[i], vectors[j])))
  );

  return {
    names: datasets.map((d) => d.name),
    ids: datasets.map((d) => d.id),
    matrix,
    sharedDays: allDates.length,
  };
}

/** Compute summary stats for a single historical dataset */
export function computeDatasetQuickStats(ds: HistoricalStrategyDataset): {
  tradesCount: number;
  daysCount: number;
  winRatePct: number;
  expectancyR: number;
  profitFactor: number;
  dateRange: string;
} {
  if (ds.trades.length === 0) {
    return {
      tradesCount: 0,
      daysCount: 0,
      winRatePct: 0,
      expectancyR: 0,
      profitFactor: 0,
      dateRange: 'Sin datos',
    };
  }
  let wins = 0;
  let grossWin = 0;
  let grossLoss = 0;
  const days = new Set<string>();
  for (const t of ds.trades) {
    days.add(t.date);
    const r = getEffectiveTradeR(t, ds);
    if (r > 0) {
      wins++;
      grossWin += r;
    } else if (r < 0) {
      grossLoss += Math.abs(r);
    }
  }
  const n = ds.trades.length;
  const first = ds.trades[0].date;
  const last = ds.trades[n - 1].date;
  return {
    tradesCount: n,
    daysCount: days.size,
    winRatePct: (wins / n) * 100,
    expectancyR: (grossWin - grossLoss) / n,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0,
    dateRange: `${first} → ${last}`,
  };
}

/**
 * Live Strategy Metrics Summary (Expectancy R, Profit Factor, Theoretical Kelly %)
 * shown continuously in Module A.
 */
export function computeStrategySummary(
  strategy: StrategyConfig,
  referenceRiskUsd = 500
): StrategyStatsSummary {
  const frictionInR =
    strategy.frictionUnit === 'r'
      ? Math.max(0, strategy.frictionValue)
      : Math.max(0, strategy.frictionValue) / Math.max(1, referenceRiskUsd);

  const haircutFrac = Math.max(0, Math.min(0.15, strategy.haircutPct / 100));

  if (strategy.mode === 'historical') {
    const enabled = strategy.historicalDatasets.filter((d) => d.enabled && d.trades.length > 0);
    const calDays = buildCalendarDays(enabled);
    const allR: number[] = [];
    for (const day of calDays) {
      for (const r of day.tradesR) allR.push(r);
    }

    if (allR.length === 0) {
      return {
        grossExpectancyR: 0,
        netExpectancyR: 0,
        grossProfitFactor: 0,
        netProfitFactor: 0,
        theoreticalKellyPct: 0,
        halfKellyPct: 0,
        effectiveWinRatePct: 0,
        avgWinR: 0,
        avgLossR: 1,
        avgTradesPerDay: 0,
        sampleSize: 0,
        tradingDaysCount: 0,
      };
    }

    let grossWins = 0;
    let grossWinSum = 0;
    let grossLossSum = 0;
    let netWinSum = 0;
    let netLossSum = 0;
    let netWinCount = 0;
    let netLossCount = 0;
    let rawLossCount = 0;

    for (const rawR of allR) {
      if (rawR > 0) {
        grossWins++;
        grossWinSum += rawR;
      } else if (rawR < 0) {
        grossLossSum += Math.abs(rawR);
        rawLossCount++;
      }

      // Apply haircut to historical R when user tests sensitivity/haircut
      let adjR = rawR;
      if (haircutFrac > 0) {
        if (strategy.haircutMode === 'expectancy') {
          adjR = rawR > 0 ? rawR * (1 - haircutFrac) : rawR;
        } else {
          // Shift every trade by expected winrate haircut equivalent
          const avgW = grossWins > 0 ? grossWinSum / grossWins : 1;
          const avgL = rawLossCount > 0 ? grossLossSum / rawLossCount : 1;
          adjR = rawR - haircutFrac * (avgW + avgL);
        }
      }
      const netR = adjR - frictionInR;
      if (netR > 0) {
        netWinSum += netR;
        netWinCount++;
      } else if (netR < 0) {
        netLossSum += Math.abs(netR);
        netLossCount++;
      }
    }

    const n = allR.length;
    const grossExp = (grossWinSum - grossLossSum) / n;
    const netExp = (netWinSum - netLossSum) / n;
    const grossPF = grossLossSum > 0 ? grossWinSum / grossLossSum : grossWinSum > 0 ? 99 : 0;
    const netPF = netLossSum > 0 ? netWinSum / netLossSum : netWinSum > 0 ? 99 : 0;
    const avgW = netWinCount > 0 ? netWinSum / netWinCount : 1;
    const avgL = netLossCount > 0 ? netLossSum / netLossCount : 1;
    const pWin = netWinCount / n;
    const b = avgW / Math.max(0.01, avgL);
    // Generalized Kelly scaled to 1R loss unit
    const kelly = Math.max(0, (pWin - (1 - pWin) / Math.max(0.01, b)) * 100);

    return {
      grossExpectancyR: grossExp,
      netExpectancyR: netExp,
      grossProfitFactor: grossPF,
      netProfitFactor: netPF,
      theoreticalKellyPct: kelly,
      halfKellyPct: kelly / 2,
      effectiveWinRatePct: pWin * 100,
      avgWinR: avgW,
      avgLossR: avgL,
      avgTradesPerDay: calDays.length > 0 ? n / calDays.length : 0,
      sampleSize: n,
      tradingDaysCount: calDays.length,
    };
  }

  // Parametric Mode
  if (strategy.distributionMode === 'discrete') {
    const norm = normalizeDiscreteOutcomes(strategy.discreteOutcomes);
    let grossWinSum = 0;
    let grossLossSum = 0;
    let grossWinProb = 0;
    let netWinSum = 0;
    let netLossSum = 0;
    let netWinProb = 0;
    let netLossProb = 0;

    // Haircut shifts probability from positive outcomes to negative outcomes (winrate mode)
    // or scales positive R outcomes down (expectancy mode)
    const posProbs = norm.filter((o) => o.rValue > 0).reduce((a, b) => a + b.prob, 0);
    const negProbs = norm.filter((o) => o.rValue <= 0).reduce((a, b) => a + b.prob, 0);
    const actualShift =
      strategy.haircutMode === 'winrate' && posProbs > 0 && negProbs > 0
        ? Math.min(haircutFrac, posProbs * 0.95)
        : 0;

    for (const o of norm) {
      if (o.rValue > 0) {
        grossWinSum += o.prob * o.rValue;
        grossWinProb += o.prob;
      } else if (o.rValue < 0) {
        grossLossSum += o.prob * Math.abs(o.rValue);
      }

      let adjProb = o.prob;
      let adjR = o.rValue;
      if (strategy.haircutMode === 'winrate' && actualShift > 0) {
        if (o.rValue > 0) {
          adjProb = o.prob * ((posProbs - actualShift) / posProbs);
        } else {
          adjProb = o.prob * ((negProbs + actualShift) / negProbs);
        }
      } else if (strategy.haircutMode === 'expectancy' && haircutFrac > 0 && o.rValue > 0) {
        adjR = o.rValue * (1 - haircutFrac);
      }

      const netR = adjR - frictionInR;
      if (netR > 0) {
        netWinSum += adjProb * netR;
        netWinProb += adjProb;
      } else if (netR < 0) {
        netLossSum += adjProb * Math.abs(netR);
        netLossProb += adjProb;
      }
    }

    const grossExp = grossWinSum - grossLossSum;
    const netExp = netWinSum - netLossSum;
    const grossPF = grossLossSum > 0 ? grossWinSum / grossLossSum : grossWinSum > 0 ? 99 : 0;
    const netPF = netLossSum > 0 ? netWinSum / netLossSum : netWinSum > 0 ? 99 : 0;
    const avgW = netWinProb > 0 ? netWinSum / netWinProb : 1;
    const avgL = netLossProb > 0 ? netLossSum / netLossProb : 1;
    const kelly =
      netExp > 0 && avgW > 0 ? Math.max(0, (netExp / (avgW * Math.max(0.1, avgL))) * 100) : 0;
    const markov = computeMarkovRegimeWinRates(netWinProb, strategy.streakAutocorrelation);

    return {
      grossExpectancyR: grossExp,
      netExpectancyR: netExp,
      grossProfitFactor: grossPF,
      netProfitFactor: netPF,
      theoreticalKellyPct: kelly,
      halfKellyPct: kelly / 2,
      effectiveWinRatePct: netWinProb * 100,
      avgWinR: avgW,
      avgLossR: avgL,
      avgTradesPerDay: Math.min(strategy.avgTradesPerDay, strategy.maxTradesPerDay),
      markovGoodWrPct: markov.wGood * 100,
      markovBadWrPct: markov.wBad * 100,
    };
  }

  // Simple or Normal parametric
  const rawW = Math.max(0.01, Math.min(0.99, strategy.winRatePct / 100));
  const rawWinR = Math.max(0.05, strategy.avgWinR);
  const rawLossR = Math.max(0.05, strategy.avgLossR);

  const grossExp = rawW * rawWinR - (1 - rawW) * rawLossR;
  const grossPF =
    (1 - rawW) * rawLossR > 0 ? (rawW * rawWinR) / ((1 - rawW) * rawLossR) : 99;

  let effW = rawW;
  let effWinR = rawWinR;
  if (strategy.haircutMode === 'winrate') {
    effW = Math.max(0.01, rawW - haircutFrac);
  } else if (haircutFrac > 0) {
    // Reduce expectancy proportionally by scaling avgWinR down
    effWinR = Math.max(0.05, rawWinR * (1 - haircutFrac));
  }

  const netWinR = effWinR - frictionInR;
  const netLossR = rawLossR + frictionInR;
  const netExp = effW * netWinR - (1 - effW) * netLossR;
  const netGrossGain = effW * Math.max(0, netWinR);
  const netGrossLoss = (1 - effW) * netLossR + effW * Math.max(0, -netWinR);
  const netPF = netGrossLoss > 0 ? netGrossGain / netGrossLoss : netGrossGain > 0 ? 99 : 0;

  // Classic Kelly fraction as % of risk capital: f* = W/L - (1-W)/G (normalized to 1R)
  const bRatio = netWinR / Math.max(0.01, netLossR);
  const kelly = netExp > 0 ? Math.max(0, (effW - (1 - effW) / Math.max(0.01, bRatio)) * 100) : 0;
  const markov = computeMarkovRegimeWinRates(effW, strategy.streakAutocorrelation);

  return {
    grossExpectancyR: grossExp,
    netExpectancyR: netExp,
    grossProfitFactor: grossPF,
    netProfitFactor: netPF,
    theoreticalKellyPct: kelly,
    halfKellyPct: kelly / 2,
    effectiveWinRatePct: effW * 100,
    avgWinR: effWinR,
    avgLossR: rawLossR,
    avgTradesPerDay: Math.min(strategy.avgTradesPerDay, strategy.maxTradesPerDay),
    markovGoodWrPct: markov.wGood * 100,
    markovBadWrPct: markov.wBad * 100,
  };
}

/**
 * Stateful daily trade sequence generator for a single Monte Carlo path.
 * Supports Parametric (Simple / Normal / Discrete + Markov autocorrelation)
 * and Historical Block Bootstrap (daily or multi-day blocks).
 */
export interface DailyTradeSampler {
  nextDayTradesR(): number[];
  /** Zero-allocation hot-path sampler writing directly into a reusable buffer and returning trade count */
  fillDayTradesR(out: number[]): number;
}

export function createDailyTradeSampler(
  strategy: StrategyConfig,
  bundle: StrategyBundle,
  rng: SeededRNG
): DailyTradeSampler {
  const haircutFrac = Math.max(0, Math.min(0.15, strategy.haircutPct / 100));

  if (bundle.mode === 'historical' && bundle.calendarDays && bundle.calendarDays.length > 0) {
    const days = bundle.calendarDays;
    const nDays = days.length;
    const blockLen = Math.max(1, Math.min(nDays, Math.round(strategy.blockBootstrapDays || 1)));

    // Precompute average win/loss in case winrate haircut is applied in stress test
    let wSum = 0;
    let wCnt = 0;
    let lSum = 0;
    let lCnt = 0;
    for (const d of days) {
      for (const r of d.tradesR) {
        if (r > 0) {
          wSum += r;
          wCnt++;
        } else if (r < 0) {
          lSum += Math.abs(r);
          lCnt++;
        }
      }
    }
    const avgW = wCnt > 0 ? wSum / wCnt : 1;
    const avgL = lCnt > 0 ? lSum / lCnt : 1;

    let blockStart = rng.nextInt(nDays);
    let offsetInBlock = 0;

    const fill = (out: number[]): number => {
      if (offsetInBlock >= blockLen) {
        blockStart = rng.nextInt(nDays);
        offsetInBlock = 0;
      }
      const dayBucket = days[(blockStart + offsetInBlock) % nDays];
      offsetInBlock++;
      const src = dayBucket.tradesR;
      const len = src.length;
      if (haircutFrac <= 0) {
        for (let i = 0; i < len; i++) out[i] = src[i];
        return len;
      }
      for (let i = 0; i < len; i++) {
        const r = src[i];
        if (strategy.haircutMode === 'expectancy') {
          out[i] = r > 0 ? r * (1 - haircutFrac) : r;
        } else {
          out[i] = r - haircutFrac * (avgW + avgL);
        }
      }
      return len;
    };

    return {
      fillDayTradesR: fill,
      nextDayTradesR(): number[] {
        const arr: number[] = [];
        const len = fill(arr);
        arr.length = len;
        return arr;
      },
    };
  }

  // Parametric sampler
  const maxTrades = Math.max(1, Math.round(strategy.maxTradesPerDay));
  const avgTrades = Math.max(0.1, strategy.avgTradesPerDay);
  const isPoisson = strategy.tradeFreqMode === 'poisson';

  // Markov 2-state regime state (+1 = Good, -1 = Bad), starts balanced 50/50
  let inGoodRegime = rng.next() < 0.5;
  const rho = Math.max(0, Math.min(0.85, strategy.streakAutocorrelation));

  if (strategy.distributionMode === 'discrete') {
    const norm = normalizeDiscreteOutcomes(strategy.discreteOutcomes);
    const posProbs = norm.filter((o) => o.rValue > 0).reduce((a, b) => a + b.prob, 0);
    const negProbs = norm.filter((o) => o.rValue <= 0).reduce((a, b) => a + b.prob, 0);
    const actualShift =
      strategy.haircutMode === 'winrate' && posProbs > 0 && negProbs > 0
        ? Math.min(haircutFrac, posProbs * 0.95)
        : 0;

    const baseOutcomes = norm.map((o) => {
      let prob = o.prob;
      let rVal = o.rValue;
      if (strategy.haircutMode === 'winrate' && actualShift > 0) {
        prob =
          o.rValue > 0
            ? o.prob * ((posProbs - actualShift) / posProbs)
            : o.prob * ((negProbs + actualShift) / negProbs);
      } else if (strategy.haircutMode === 'expectancy' && haircutFrac > 0 && o.rValue > 0) {
        rVal = o.rValue * (1 - haircutFrac);
      }
      return { prob, rVal };
    });

    const pWinBase = baseOutcomes
      .filter((o) => o.rVal > 0)
      .reduce((acc, o) => acc + o.prob, 0);
    const markov = computeMarkovRegimeWinRates(pWinBase, rho);

    const buildCdf = (targetWinProb: number) => {
      const pPos = pWinBase;
      const pNeg = 1 - pWinBase;
      const cdf: { cum: number; rVal: number }[] = [];
      let acc = 0;
      for (const o of baseOutcomes) {
        let p = o.prob;
        if (rho > 0.0001 && pPos > 0 && pNeg > 0) {
          p =
            o.rVal > 0
              ? o.prob * (targetWinProb / pPos)
              : o.prob * ((1 - targetWinProb) / pNeg);
        }
        acc += p;
        cdf.push({ cum: acc, rVal: o.rVal });
      }
      if (cdf.length > 0) cdf[cdf.length - 1].cum = 1.0001;
      return cdf;
    };

    const cdfGood = buildCdf(markov.wGood);
    const cdfBad = buildCdf(markov.wBad);

    const fillDiscrete = (out: number[]): number => {
      let nTrades: number;
      if (isPoisson) {
        nTrades = Math.min(maxTrades, rng.nextPoisson(avgTrades));
      } else {
        const fl = Math.floor(avgTrades);
        const frac = avgTrades - fl;
        nTrades = Math.min(maxTrades, fl + (rng.next() < frac ? 1 : 0));
      }
      for (let i = 0; i < nTrades; i++) {
        if (rho > 0.0001 && rng.next() > markov.pStay) {
          inGoodRegime = !inGoodRegime;
        }
        const cdf = inGoodRegime ? cdfGood : cdfBad;
        const u = rng.next();
        let r = cdf[cdf.length - 1].rVal;
        for (let j = 0; j < cdf.length; j++) {
          if (u <= cdf[j].cum) {
            r = cdf[j].rVal;
            break;
          }
        }
        out[i] = r;
      }
      return nTrades;
    };

    return {
      fillDayTradesR: fillDiscrete,
      nextDayTradesR(): number[] {
        const out: number[] = [];
        const len = fillDiscrete(out);
        out.length = len;
        return out;
      },
    };
  }

  // Simple or Normal parametric
  const rawW = Math.max(0.01, Math.min(0.99, strategy.winRatePct / 100));
  const effW =
    strategy.haircutMode === 'winrate' ? Math.max(0.01, rawW - haircutFrac) : rawW;
  const effWinR =
    strategy.haircutMode === 'expectancy'
      ? Math.max(0.05, strategy.avgWinR * (1 - haircutFrac))
      : Math.max(0.05, strategy.avgWinR);
  const effLossR = Math.max(0.05, strategy.avgLossR);
  const isNormal = strategy.distributionMode === 'normal';
  const winStd = Math.max(0, strategy.winRStd);
  const lossStd = Math.max(0, strategy.lossRStd);
  const markov = computeMarkovRegimeWinRates(effW, rho);

  const fillParametric = (out: number[]): number => {
    let nTrades: number;
    if (isPoisson) {
      nTrades = Math.min(maxTrades, rng.nextPoisson(avgTrades));
    } else {
      const fl = Math.floor(avgTrades);
      const frac = avgTrades - fl;
      nTrades = Math.min(maxTrades, fl + (rng.next() < frac ? 1 : 0));
    }
    for (let i = 0; i < nTrades; i++) {
      if (rho > 0.0001 && rng.next() > markov.pStay) {
        inGoodRegime = !inGoodRegime;
      }
      const wNow = rho > 0.0001 ? (inGoodRegime ? markov.wGood : markov.wBad) : effW;
      const isWin = rng.next() < wNow;
      if (isWin) {
        if (isNormal && winStd > 0) {
          out[i] = Math.max(0.05, effWinR + winStd * rng.nextNormal());
        } else {
          out[i] = effWinR;
        }
      } else {
        if (isNormal && lossStd > 0) {
          out[i] = -Math.max(0.05, effLossR + lossStd * rng.nextNormal());
        } else {
          out[i] = -effLossR;
        }
      }
    }
    return nTrades;
  };

  return {
    fillDayTradesR: fillParametric,
    nextDayTradesR(): number[] {
      const out: number[] = [];
      const len = fillParametric(out);
      out.length = len;
      return out;
    },
  };
}
