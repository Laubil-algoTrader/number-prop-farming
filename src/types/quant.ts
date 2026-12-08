export type StrategyMode = 'parametric' | 'historical';
export type DistributionMode = 'simple' | 'normal' | 'discrete';
export type TradeFreqMode = 'fixed' | 'poisson';
export type RiskUnit = 'pct' | 'usd';
export type FrictionUnit = 'usd' | 'r';
export type HaircutMode = 'winrate' | 'expectancy';
export type HistoricalCompareMode = 'combined_only' | 'compare_all';

export interface DiscreteOutcome {
  id: string;
  label: string;
  probPct: number;
  rValue: number;
}

export interface HistoricalTrade {
  date: string; // Normalized YYYY-MM-DD
  pnlR: number;
  pnlUsd?: number;
}

export interface HistoricalStrategyDataset {
  id: string;
  name: string;
  enabled: boolean;
  sourceUnit: 'r' | 'usd';
  usdPerR: number;
  trades: HistoricalTrade[];
}

export interface StrategyConfig {
  mode: StrategyMode;
  // Parametric
  winRatePct: number;
  avgWinR: number;
  avgLossR: number;
  distributionMode: DistributionMode;
  winRStd: number;
  lossRStd: number;
  discreteOutcomes: DiscreteOutcome[];
  avgTradesPerDay: number;
  tradeFreqMode: TradeFreqMode;
  maxTradesPerDay: number;
  dailyConsecutiveLossLimit: number; // 0 = off
  // Differentiated risk
  evalRiskValue: number;
  evalRiskUnit: RiskUnit;
  fundedRiskValue: number;
  fundedRiskUnit: RiskUnit;
  reduceRiskAfterBuffer: boolean;
  fundedPostBufferRiskValue: number;
  // Friction & Reality Check
  frictionValue: number;
  frictionUnit: FrictionUnit;
  haircutPct: number; // 0 - 15
  haircutMode: HaircutMode;
  streakAutocorrelation: number; // 0 - 0.85 (Markov 2-state)
  // Historical mode
  historicalDatasets: HistoricalStrategyDataset[];
  historicalCompareMode: HistoricalCompareMode;
  blockBootstrapDays: number; // 1 = daily, 5 = weekly
}

export interface StrategyStatsSummary {
  grossExpectancyR: number;
  netExpectancyR: number;
  grossProfitFactor: number;
  netProfitFactor: number;
  theoreticalKellyPct: number;
  halfKellyPct: number;
  effectiveWinRatePct: number;
  avgWinR: number;
  avgLossR: number;
  avgTradesPerDay: number;
  sampleSize?: number;
  tradingDaysCount?: number;
  markovGoodWrPct?: number;
  markovBadWrPct?: number;
}

export type PropFirmType = 'CFDs' | 'Futuros';
export type FeeType = 'one_time' | 'monthly';
export type DrawdownType = 'static' | 'trailing_eod' | 'trailing_intraday';
export type DailyLossMode = 'none' | 'soft' | 'hard';
export type AmountUnit = 'usd' | 'pct';

export interface EvalPhaseConfig {
  profitTarget: number;
  profitTargetUnit: AmountUnit;
  minTradingDays: number;
  consistencyCapPct: number; // 0 = no rule
}

export interface DrawdownRuleConfig {
  maxDrawdown: number;
  maxDrawdownUnit: AmountUnit;
  drawdownType: DrawdownType;
  trailingLockEnabled: boolean;
  trailingLockOffset: number; // USD above initialBalance where trailing stops (e.g. 0 or 100)
  dailyLossLimit: number;
  dailyLossUnit: AmountUnit;
  dailyLossMode: DailyLossMode;
}

export interface PropFirmConfig {
  id: string;
  firmName: string;
  variantName: string;
  type: PropFirmType;
  accountSize: number;
  isPreset?: boolean;
  selected: boolean;
  // Costs & Cycle
  feeType: FeeType;
  initialFee: number;
  resetFee: number;
  activationFee: number;
  feeRefundable: boolean;
  parallelAccounts: number;
  maxParallelAccounts: number;
  // Evaluation phases
  evalPhasesCount: 0 | 1 | 2;
  phases: [EvalPhaseConfig, EvalPhaseConfig];
  // Drawdown rules
  evalDrawdown: DrawdownRuleConfig;
  fundedDrawdown: DrawdownRuleConfig;
  // Funded Payout Rules
  profitSplitPct: number;
  minCycleDays: number; // Min trading days elapsed per payout cycle (e.g., 10 for 14-day biweekly CFD cycle)
  minWinningDaysPerCycle: number;
  minWinningDayProfit: number; // USD min profit to count as winning day (0 = >$0)
  fundedConsistencyCapPct: number; // 0 = no rule
  mandatoryBuffer: number; // Non-withdrawable profit cushion ($)
  minPayoutProfitGoal: number; // Min withdrawable profit goal ($)
  maxWithdrawableProfitPct: number; // e.g. 50 or 100
  lockFloorOnPayout: boolean;
  postPayoutFloorOffset: number; // e.g. 100 -> locks floor at initialBalance + 100
  minCushionAfterPayout: number; // Optional min cushion retained above floor after withdrawal
  firstPayoutCap: number; // 0 = use payoutCap
  payoutCap: number; // 0 = unlimited
  maxPayoutsPerAccount: number; // 0 = unlimited
  fundedFlippingEnabled: boolean;
  flippingMicroRiskUsd: number;
}

export type IterationCount = 1000 | 3000 | 5000 | 10000;

export interface SimulationSettings {
  iterations: IterationCount;
  tradingDaysPerYear: number;
  userCapital: number;
  seed: number;
  useFixedSeed: boolean;
}

export interface FanChartPoint {
  day: number;
  monthLabel: string;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  mean: number;
}

export interface HistogramBin {
  binStart: number;
  binEnd: number;
  binCenter: number;
  label: string;
  count: number;
  pct: number;
}

export interface SimulationResult {
  id: string;
  firmId: string;
  firmName: string;
  variantName: string;
  firmLabel: string;
  strategyTag: string;
  type: PropFirmType;
  accountSize: number;
  parallelAccounts: number;
  initialFee: number;
  evalMaxDdUsd: number;
  // Annual metrics
  annualNetMean: number;
  annualNetMedian: number;
  annualNetP10: number;
  annualNetP25: number;
  annualNetP75: number;
  annualNetP90: number;
  accountsPerYearMean: number;
  accountsPerYearMedian: number;
  evPerAccount: number;
  avgFeePaidPerAccount: number;
  roiPerAccountPct: number;
  worstCashP10: number; // Negative or zero trough (e.g. -1450)
  worstCashP05: number;
  worstCashP10InFees: number; // Positive multiple of batch fee (initialFee * parallelAccounts)
  negativeYearRiskPct: number;
  ruinRiskPct: number;
  capitalEfficiency: number; // annualNetMedian / |worstCashP10|
  costPerUsefulDdDollar: number; // initialFee / evalMaxDdUsd
  // Lifecycle metrics
  evalPassRatePct: number;
  phase1PassRatePct: number;
  probAtLeastOnePayoutPct: number;
  medianDaysToFirstPayout: number | null;
  avgPayoutsPerFundedAccount: number;
  avgPayoutUsd: number;
  // Charts
  fanChart: FanChartPoint[];
  histogram: HistogramBin[];
}

export type StressAxis = 'winrate' | 'friction';

export interface SensitivityPoint {
  stepLabel: string;
  deltaValue: number;
  firmMetrics: Record<
    string,
    {
      firmLabel: string;
      annualNetMean: number;
      annualNetMedian: number;
      negativeYearRiskPct: number;
      ruinRiskPct: number;
      evalPassRatePct: number;
    }
  >;
}

export interface SensitivityResult {
  axis: StressAxis;
  firms: { id: string; label: string }[];
  points: SensitivityPoint[];
}

export type HeatmapMetric = 'annualNetMean' | 'roiPerAccountPct' | 'capitalEfficiency';

export interface HeatmapCell {
  evalRisk: number;
  fundedRisk: number;
  annualNetMean: number;
  annualNetMedian: number;
  roiPerAccountPct: number;
  capitalEfficiency: number;
  worstCashP10: number;
  evalPassRatePct: number;
  negativeYearRiskPct: number;
  ruinRiskPct: number;
}

export interface HeatmapConfig {
  firmId: string;
  riskUnit: RiskUnit;
  evalMin: number;
  evalMax: number;
  fundedMin: number;
  fundedMax: number;
  gridSize: number; // e.g. 6 -> 6x6
  iterationsPerCell: number; // e.g. 600 - 1500
}

export interface HeatmapResult {
  config: HeatmapConfig;
  firmLabel: string;
  evalValues: number[];
  fundedValues: number[];
  cells: HeatmapCell[][]; // [fundedIdx][evalIdx]
}

// Worker protocol
export type WorkerRequest =
  | {
      type: 'RUN_MAIN';
      runId: string;
      strategy: StrategyConfig;
      firms: PropFirmConfig[];
      settings: SimulationSettings;
    }
  | {
      type: 'RUN_SENSITIVITY';
      runId: string;
      strategy: StrategyConfig;
      firms: PropFirmConfig[];
      settings: SimulationSettings;
      axis: StressAxis;
    }
  | {
      type: 'RUN_HEATMAP';
      runId: string;
      strategy: StrategyConfig;
      firm: PropFirmConfig;
      settings: SimulationSettings;
      heatmapConfig: HeatmapConfig;
    };

export type WorkerResponse =
  | {
      type: 'PROGRESS';
      runId: string;
      job: 'MAIN' | 'SENSITIVITY' | 'HEATMAP';
      percent: number;
      label: string;
    }
  | {
      type: 'MAIN_RESULT';
      runId: string;
      results: SimulationResult[];
      elapsedMs: number;
    }
  | {
      type: 'SENSITIVITY_RESULT';
      runId: string;
      result: SensitivityResult;
      elapsedMs: number;
    }
  | {
      type: 'HEATMAP_RESULT';
      runId: string;
      result: HeatmapResult;
      elapsedMs: number;
    }
  | {
      type: 'ERROR';
      runId: string;
      message: string;
    };
