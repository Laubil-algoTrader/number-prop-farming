import {
  AmountUnit,
  FanChartPoint,
  HeatmapCell,
  HeatmapConfig,
  HeatmapResult,
  HistogramBin,
  PropFirmConfig,
  RiskUnit,
  SensitivityPoint,
  SensitivityResult,
  SimulationResult,
  SimulationSettings,
  StrategyConfig,
  StressAxis,
} from '../types/quant';
import { meanArray, quantileSorted, SeededRNG } from './prng';
import {
  buildStrategyBundles,
  createDailyTradeSampler,
  DailyTradeSampler,
  StrategyBundle,
} from './strategy';

export type AccountStage = 'eval_1' | 'eval_2' | 'funded' | 'blown' | 'completed';

export interface AccountState {
  stage: AccountStage;
  balance: number;
  peakBalance: number;
  floor: number;
  lockLevel: number | null;
  trailingLocked: boolean;
  tradingDaysInPhase: number;
  evalDaysSinceLastBill: number;
  calendarDaysInCycle: number;
  winningDaysInCycle: number;
  maxDailyProfitInCycle: number;
  cycleStartBalance: number;
  payoutsCompleted: number;
  passedPhase1: boolean;
  passedEval: boolean;
  totalDaysAlive: number;
  firstPayoutDay: number | null;
  totalGrossPayouts: number;
  totalNetPayoutsReceived: number;
  totalFeesPaid: number;
}

export interface DayStepOutcome {
  feeCharged: number;
  payoutReceived: number;
  dailyPnl: number;
  softDllTriggered: boolean;
  hardDllTriggered: boolean;
  maxDdBreached: boolean;
  phaseAdvanced: boolean;
  payoutExecuted: boolean;
}

export function resolveAmount(value: number, unit: AmountUnit, accountSize: number): number {
  return unit === 'pct' ? accountSize * (value / 100) : value;
}

export function resolveRisk(value: number, unit: RiskUnit, accountSize: number): number {
  return unit === 'pct' ? accountSize * (value / 100) : value;
}

/** Initialize a fresh account state according to PropFirmConfig */
export function createAccountState(firm: PropFirmConfig, initialFeePaid?: number): AccountState {
  const initialStage: AccountStage = firm.evalPhasesCount === 0 ? 'funded' : 'eval_1';
  const ddRule = initialStage === 'funded' ? firm.fundedDrawdown : firm.evalDrawdown;
  const maxDdUsd = resolveAmount(ddRule.maxDrawdown, ddRule.maxDrawdownUnit, firm.accountSize);
  const lockLevel =
    ddRule.drawdownType !== 'static' && ddRule.trailingLockEnabled
      ? firm.accountSize + ddRule.trailingLockOffset
      : null;

  const fee = initialFeePaid ?? firm.initialFee;
  const activation = initialStage === 'funded' ? firm.activationFee : 0;

  return {
    stage: initialStage,
    balance: firm.accountSize,
    peakBalance: firm.accountSize,
    floor: firm.accountSize - maxDdUsd,
    lockLevel,
    trailingLocked: false,
    tradingDaysInPhase: 0,
    evalDaysSinceLastBill: 0,
    calendarDaysInCycle: 0,
    winningDaysInCycle: 0,
    maxDailyProfitInCycle: 0,
    cycleStartBalance: firm.accountSize,
    payoutsCompleted: 0,
    passedPhase1: firm.evalPhasesCount === 0,
    passedEval: firm.evalPhasesCount === 0,
    totalDaysAlive: 0,
    firstPayoutDay: null,
    totalGrossPayouts: 0,
    totalNetPayoutsReceived: 0,
    totalFeesPaid: fee + activation,
  };
}

function transitionEvalPhase(state: AccountState, firm: PropFirmConfig): number {
  if (state.stage === 'eval_1') {
    state.passedPhase1 = true;
    if (firm.evalPhasesCount >= 2) {
      // Advance to Eval Phase 2
      const ddRule = firm.evalDrawdown;
      const maxDdUsd = resolveAmount(ddRule.maxDrawdown, ddRule.maxDrawdownUnit, firm.accountSize);
      const lockLevel =
        ddRule.drawdownType !== 'static' && ddRule.trailingLockEnabled
          ? firm.accountSize + ddRule.trailingLockOffset
          : null;
      state.stage = 'eval_2';
      state.balance = firm.accountSize;
      state.peakBalance = firm.accountSize;
      state.floor = firm.accountSize - maxDdUsd;
      state.lockLevel = lockLevel;
      state.trailingLocked = false;
      state.tradingDaysInPhase = 0;
      state.maxDailyProfitInCycle = 0;
      state.cycleStartBalance = firm.accountSize;
      return 0;
    }
  }

  // Advance to Funded
  state.passedEval = true;
  state.stage = 'funded';
  const ddRule = firm.fundedDrawdown;
  const maxDdUsd = resolveAmount(ddRule.maxDrawdown, ddRule.maxDrawdownUnit, firm.accountSize);
  const lockLevel =
    ddRule.drawdownType !== 'static' && ddRule.trailingLockEnabled
      ? firm.accountSize + ddRule.trailingLockOffset
      : null;

  state.balance = firm.accountSize;
  state.peakBalance = firm.accountSize;
  state.floor = firm.accountSize - maxDdUsd;
  state.lockLevel = lockLevel;
  state.trailingLocked = false;
  state.tradingDaysInPhase = 0;
  state.calendarDaysInCycle = 0;
  state.winningDaysInCycle = 0;
  state.maxDailyProfitInCycle = 0;
  state.cycleStartBalance = firm.accountSize;
  state.payoutsCompleted = 0;

  if (firm.activationFee > 0) {
    state.totalFeesPaid += firm.activationFee;
    return firm.activationFee;
  }
  return 0;
}

/** Compute eligible gross payout amount if all profit/buffer/consistency conditions were checked */
function computePotentialGrossWithdrawal(state: AccountState, firm: PropFirmConfig): number {
  const aboveBuffer = state.balance - (firm.accountSize + firm.mandatoryBuffer);
  const minGoal = Math.max(1, firm.minPayoutProfitGoal);
  if (aboveBuffer < minGoal - 1e-6) return 0;

  // Consistency check in funded cycle
  if (firm.fundedConsistencyCapPct > 0) {
    const cycleProfit = state.balance - state.cycleStartBalance;
    if (
      cycleProfit <= 0 ||
      state.maxDailyProfitInCycle / cycleProfit > firm.fundedConsistencyCapPct / 100 + 1e-6
    ) {
      return 0;
    }
  }

  const rawWithdrawal = aboveBuffer * (firm.maxWithdrawableProfitPct / 100);
  const cap =
    state.payoutsCompleted === 0 && firm.firstPayoutCap > 0 ? firm.firstPayoutCap : firm.payoutCap;
  let grossWithdrawal = cap > 0 ? Math.min(rawWithdrawal, cap) : rawWithdrawal;

  const nextFloor = firm.lockFloorOnPayout
    ? Math.max(state.floor, firm.accountSize + firm.postPayoutFloorOffset)
    : state.floor;

  if (firm.minCushionAfterPayout > 0) {
    const maxKeepingCushion = Math.max(0, state.balance - nextFloor - firm.minCushionAfterPayout);
    grossWithdrawal = Math.min(grossWithdrawal, maxKeepingCushion);
  }

  return grossWithdrawal >= 1 ? grossWithdrawal : 0;
}

/**
 * Deterministic single-day simulation step for an account given an explicit array of trade R outcomes.
 * Exported directly so unit tests can assert exact rule mechanics (Trailing EOD, DLL Soft/Hard,
 * Dynamic Consistency, Floor Lock on Payout, Flipping, Monthly Subscription).
 */
export function stepAccountDay(
  state: AccountState,
  firm: PropFirmConfig,
  strategy: StrategyConfig,
  tradesR: number[],
  tradeCount: number = tradesR.length,
  reuseOutcome?: DayStepOutcome
): DayStepOutcome {
  const result: DayStepOutcome = reuseOutcome ?? {
    feeCharged: 0,
    payoutReceived: 0,
    dailyPnl: 0,
    softDllTriggered: false,
    hardDllTriggered: false,
    maxDdBreached: false,
    phaseAdvanced: false,
    payoutExecuted: false,
  };
  if (reuseOutcome) {
    result.feeCharged = 0;
    result.payoutReceived = 0;
    result.dailyPnl = 0;
    result.softDllTriggered = false;
    result.hardDllTriggered = false;
    result.maxDdBreached = false;
    result.phaseAdvanced = false;
    result.payoutExecuted = false;
  }

  if (state.stage === 'blown' || state.stage === 'completed') {
    return result;
  }

  state.totalDaysAlive++;
  const isFunded = state.stage === 'funded';

  // Monthly subscription renewal every 21 trading days while still in evaluation
  if (!isFunded && firm.feeType === 'monthly' && state.evalDaysSinceLastBill >= 21) {
    result.feeCharged += firm.initialFee;
    state.totalFeesPaid += firm.initialFee;
    state.evalDaysSinceLastBill = 0;
  }

  const ddRule = isFunded ? firm.fundedDrawdown : firm.evalDrawdown;
  const maxDdUsd = resolveAmount(ddRule.maxDrawdown, ddRule.maxDrawdownUnit, firm.accountSize);
  const dllUsd =
    ddRule.dailyLossMode === 'none'
      ? 0
      : resolveAmount(ddRule.dailyLossLimit, ddRule.dailyLossUnit, firm.accountSize);

  const phaseIdx = state.stage === 'eval_2' ? 1 : 0;
  const phaseCfg = !isFunded ? firm.phases[phaseIdx] : null;
  const phaseTargetUsd = phaseCfg
    ? resolveAmount(phaseCfg.profitTarget, phaseCfg.profitTargetUnit, firm.accountSize)
    : 0;

  // Determine today's risk sizing (Eval vs Funded vs Post-buffer vs Flipping)
  let isFlippingDay = false;
  let riskUsd: number;

  if (isFunded) {
    const needsWinningDays =
      firm.minWinningDaysPerCycle > 0 && state.winningDaysInCycle < firm.minWinningDaysPerCycle;
    const potentialGross = computePotentialGrossWithdrawal(state, firm);
    if (firm.fundedFlippingEnabled && needsWinningDays && potentialGross >= 1) {
      isFlippingDay = true;
      riskUsd = Math.max(10, firm.flippingMicroRiskUsd);
    } else {
      const isProtected =
        state.trailingLocked ||
        (firm.mandatoryBuffer > 0 && state.balance >= firm.accountSize + firm.mandatoryBuffer) ||
        state.payoutsCompleted >= 1;
      const riskVal =
        strategy.reduceRiskAfterBuffer && isProtected
          ? strategy.fundedPostBufferRiskValue
          : strategy.fundedRiskValue;
      riskUsd = resolveRisk(riskVal, strategy.fundedRiskUnit, firm.accountSize);
    }
  } else {
    riskUsd = resolveRisk(strategy.evalRiskValue, strategy.evalRiskUnit, firm.accountSize);
  }

  const frictionUsd =
    strategy.frictionUnit === 'r' ? strategy.frictionValue * riskUsd : strategy.frictionValue;

  let dailyPnl = 0;
  let consecutiveLosses = 0;
  let tradedToday = false;

  for (let i = 0; i < tradeCount; i++) {
    if (
      strategy.dailyConsecutiveLossLimit > 0 &&
      consecutiveLosses >= strategy.dailyConsecutiveLossLimit
    ) {
      break;
    }

    if (isFlippingDay && dailyPnl >= Math.max(1, firm.minWinningDayProfit)) {
      break;
    }

    let tradePnl = tradesR[i] * riskUsd - frictionUsd;

    // Daily Loss Limit check
    if (ddRule.dailyLossMode === 'soft' && dllUsd > 0 && dailyPnl + tradePnl <= -dllUsd + 1e-6) {
      // Platform auto-liquidates at -dllUsd and pauses until tomorrow
      tradePnl = -dllUsd - dailyPnl;
      state.balance += tradePnl;
      dailyPnl += tradePnl;
      tradedToday = true;
      result.softDllTriggered = true;

      if (state.balance <= state.floor + 1e-6) {
        state.stage = 'blown';
        result.maxDdBreached = true;
      }
      break;
    }

    if (ddRule.dailyLossMode === 'hard' && dllUsd > 0 && dailyPnl + tradePnl <= -dllUsd + 1e-6) {
      state.balance += tradePnl;
      dailyPnl += tradePnl;
      tradedToday = true;
      state.stage = 'blown';
      result.hardDllTriggered = true;
      break;
    }

    state.balance += tradePnl;
    dailyPnl += tradePnl;
    tradedToday = true;

    if (tradePnl < 0) {
      consecutiveLosses++;
    } else if (tradePnl > 0) {
      consecutiveLosses = 0;
    }

    // Trailing Intraday DD update on new peak equity
    if (ddRule.drawdownType === 'trailing_intraday' && state.balance > state.peakBalance) {
      state.peakBalance = state.balance;
      const candidateFloor = state.peakBalance - maxDdUsd;
      if (state.lockLevel !== null) {
        state.floor = Math.min(state.lockLevel, Math.max(state.floor, candidateFloor));
        if (state.floor >= state.lockLevel - 1e-6) {
          state.trailingLocked = true;
        }
      } else {
        state.floor = Math.max(state.floor, candidateFloor);
      }
    }

    // Max Drawdown Breach check
    if (state.balance <= state.floor + 1e-6) {
      state.stage = 'blown';
      result.maxDdBreached = true;
      break;
    }

    // Intraday Eval target attainment check (symmetric stopping at target once min days & consistency met)
    if (!isFunded && phaseCfg) {
      const totalProfit = state.balance - firm.accountSize;
      const daysAfterToday = state.tradingDaysInPhase + 1;
      if (totalProfit >= phaseTargetUsd - 1e-6 && daysAfterToday >= phaseCfg.minTradingDays) {
        const provisionalMaxDaily = Math.max(state.maxDailyProfitInCycle, Math.max(0, dailyPnl));
        const consistencyOk =
          phaseCfg.consistencyCapPct <= 0 ||
          (totalProfit > 0 &&
            provisionalMaxDaily / totalProfit <= phaseCfg.consistencyCapPct / 100 + 1e-6);

        if (consistencyOk) {
          state.tradingDaysInPhase = daysAfterToday;
          state.maxDailyProfitInCycle = provisionalMaxDaily;
          const actFee = transitionEvalPhase(state, firm);
          result.feeCharged += actFee;
          result.phaseAdvanced = true;
          result.dailyPnl = dailyPnl;
          return result;
        }
      }
    }
  }

  result.dailyPnl = dailyPnl;

  if (state.stage === 'blown') {
    return result;
  }

  // End-of-Day updates
  if (tradedToday) {
    if (!isFunded) {
      state.tradingDaysInPhase++;
    }
    if (dailyPnl > state.maxDailyProfitInCycle) {
      state.maxDailyProfitInCycle = dailyPnl;
    }
    if (isFunded) {
      const winThreshold = firm.minWinningDayProfit > 0 ? firm.minWinningDayProfit : 0.01;
      if (dailyPnl >= winThreshold - 1e-6) {
        state.winningDaysInCycle++;
      }
    }
  }

  if (!isFunded) {
    state.evalDaysSinceLastBill++;
  } else {
    state.calendarDaysInCycle++;
  }

  // Trailing EOD floor update ONLY at End of Day
  if (ddRule.drawdownType === 'trailing_eod') {
    const candidateFloor = state.balance - maxDdUsd;
    if (state.lockLevel !== null) {
      state.floor = Math.min(state.lockLevel, Math.max(state.floor, candidateFloor));
      if (state.floor >= state.lockLevel - 1e-6) {
        state.trailingLocked = true;
      }
    } else {
      state.floor = Math.max(state.floor, candidateFloor);
    }
  }

  // Check EOD Eval pass (in case target was already held from prior day and today fulfilled min days)
  if (!isFunded && phaseCfg) {
    const totalProfit = state.balance - firm.accountSize;
    if (
      totalProfit >= phaseTargetUsd - 1e-6 &&
      state.tradingDaysInPhase >= phaseCfg.minTradingDays
    ) {
      const consistencyOk =
        phaseCfg.consistencyCapPct <= 0 ||
        (totalProfit > 0 &&
          state.maxDailyProfitInCycle / totalProfit <= phaseCfg.consistencyCapPct / 100 + 1e-6);
      if (consistencyOk) {
        const actFee = transitionEvalPhase(state, firm);
        result.feeCharged += actFee;
        result.phaseAdvanced = true;
        return result;
      }
    }
  }

  // Check EOD Funded Payout eligibility
  if (isFunded) {
    const winDaysOk =
      firm.minWinningDaysPerCycle <= 0 || state.winningDaysInCycle >= firm.minWinningDaysPerCycle;
    const cycleDaysOk = firm.minCycleDays <= 0 || state.calendarDaysInCycle >= firm.minCycleDays;

    if (winDaysOk && cycleDaysOk) {
      const grossWithdrawal = computePotentialGrossWithdrawal(state, firm);
      if (grossWithdrawal >= 1) {
        const refund =
          state.payoutsCompleted === 0 && firm.feeRefundable ? firm.initialFee : 0;
        const netPayout = grossWithdrawal * (firm.profitSplitPct / 100) + refund;

        result.payoutReceived += netPayout;
        result.payoutExecuted = true;
        state.totalGrossPayouts += grossWithdrawal;
        state.totalNetPayoutsReceived += netPayout;
        state.balance -= grossWithdrawal;

        if (firm.lockFloorOnPayout) {
          const lockedFloor = Math.max(state.floor, firm.accountSize + firm.postPayoutFloorOffset);
          state.floor = lockedFloor;
          state.lockLevel = lockedFloor;
          state.trailingLocked = true;
        }
        state.peakBalance = Math.min(state.peakBalance, state.balance);

        state.payoutsCompleted++;
        if (state.firstPayoutDay === null) {
          state.firstPayoutDay = state.totalDaysAlive;
        }

        // Reset cycle counters
        state.winningDaysInCycle = 0;
        state.calendarDaysInCycle = 0;
        state.maxDailyProfitInCycle = 0;
        state.cycleStartBalance = state.balance;

        // Complete account if max payouts reached or balance withdrawn down to locked floor
        if (
          (firm.maxPayoutsPerAccount > 0 && state.payoutsCompleted >= firm.maxPayoutsPerAccount) ||
          state.balance <= state.floor + 1e-6
        ) {
          state.stage = 'completed';
        }
      }
    }
  }

  return result;
}

/** Run a single account lifecycle until blown, max payouts, or maxDays horizon */
export function simulateSingleAccountLifecycle(
  firm: PropFirmConfig,
  strategy: StrategyConfig,
  sampler: DailyTradeSampler,
  maxDays = 252,
  tradesBuf?: number[],
  outcomeBuf?: DayStepOutcome
): AccountState {
  const state = createAccountState(firm);
  const buf = tradesBuf ?? [];
  const out = outcomeBuf ?? {
    feeCharged: 0,
    payoutReceived: 0,
    dailyPnl: 0,
    softDllTriggered: false,
    hardDllTriggered: false,
    maxDdBreached: false,
    phaseAdvanced: false,
    payoutExecuted: false,
  };
  for (let day = 0; day < maxDays; day++) {
    if (state.stage === 'blown' || state.stage === 'completed') break;
    const count = sampler.fillDayTradesR(buf);
    stepAccountDay(state, firm, strategy, buf, count, out);
  }
  return state;
}

/** Build 25 evenly spaced checkpoints across tradingDaysPerYear for the Fan Chart */
function buildCheckpoints(tradingDaysPerYear: number): { day: number; monthLabel: string }[] {
  const steps = 24; // 0..24 -> 25 points (every 0.5 month)
  const pts: { day: number; monthLabel: string }[] = [];
  for (let i = 0; i <= steps; i++) {
    const day = Math.round((i * tradingDaysPerYear) / steps);
    const monthNum = i / 2;
    const monthLabel =
      i === 0 ? 'Inicio' : Number.isInteger(monthNum) ? `M${monthNum}` : `M${monthNum.toFixed(1)}`;
    pts.push({ day, monthLabel });
  }
  return pts;
}

/** Build clean histogram bins from annual net profit array */
function buildHistogram(sortedValues: Float64Array, binCount = 28): HistogramBin[] {
  const n = sortedValues.length;
  if (n === 0) return [];
  // Clip extreme 0.5% tails for clean visual readability while including all observations in edge bins
  const p01 = quantileSorted(sortedValues, 0.005);
  const p99 = quantileSorted(sortedValues, 0.995);
  let minV = Math.min(p01, 0);
  let maxV = Math.max(p99, 0);
  if (maxV - minV < 100) {
    minV -= 500;
    maxV += 500;
  }

  const width = (maxV - minV) / binCount;
  const counts = new Uint32Array(binCount);

  for (let i = 0; i < n; i++) {
    const v = sortedValues[i];
    let idx = Math.floor((v - minV) / width);
    if (idx < 0) idx = 0;
    if (idx >= binCount) idx = binCount - 1;
    counts[idx]++;
  }

  const bins: HistogramBin[] = [];
  for (let i = 0; i < binCount; i++) {
    const binStart = minV + i * width;
    const binEnd = binStart + width;
    const binCenter = (binStart + binEnd) / 2;
    const label =
      Math.abs(binCenter) >= 1000
        ? `${binCenter < 0 ? '-' : ''}$${(Math.abs(binCenter) / 1000).toFixed(1)}k`
        : `$${Math.round(binCenter)}`;
    bins.push({
      binStart,
      binEnd,
      binCenter,
      label,
      count: counts[i],
      pct: (counts[i] / n) * 100,
    });
  }
  return bins;
}

export interface ProgressCallback {
  (completedSteps: number, totalSteps: number, label?: string): void;
}

/**
 * Full synchronized two-level Monte Carlo simulation for one (PropFirmConfig, StrategyBundle) pair.
 */
export function simulateFirmStrategy(
  firm: PropFirmConfig,
  strategy: StrategyConfig,
  bundle: StrategyBundle,
  settings: SimulationSettings,
  seedOffset = 0,
  onProgress?: ProgressCallback,
  abortCheck?: () => boolean
): SimulationResult {
  const N = settings.iterations;
  const tradingDays = settings.tradingDaysPerYear;
  const M = Math.max(1, Math.min(firm.maxParallelAccounts, Math.round(firm.parallelAccounts)));
  const evalMaxDdUsd = resolveAmount(
    firm.evalDrawdown.maxDrawdown,
    firm.evalDrawdown.maxDrawdownUnit,
    firm.accountSize
  );

  const checkpoints = buildCheckpoints(tradingDays);
  const numCheckpoints = checkpoints.length;
  const checkpointDayToIdx = new Map<number, number>();
  checkpoints.forEach((cp, idx) => checkpointDayToIdx.set(cp.day, idx));

  const annualNets = new Float64Array(N);
  const accountsPerYear = new Float64Array(N);
  const worstCashes = new Float64Array(N);
  const fanMatrix: Float64Array[] = Array.from({ length: numCheckpoints }, () => new Float64Array(N));

  // Lifecycle accumulators
  let passedPhase1Count = 0;
  let passedEvalCount = 0;
  let atLeastOnePayoutCount = 0;
  let totalFundedPayoutCount = 0;
  let totalFundedPayoutUsd = 0;
  const firstPayoutDays: number[] = [];

  // Annual totals for EV/account & ROI/account
  let sumAnnualNet = 0;
  let sumAccountsConsumed = 0;
  let sumTotalFeesPaid = 0;
  let negativeYears = 0;
  let ruinedPaths = 0;

  const baseSeed = settings.useFixedSeed
    ? (settings.seed * 2654435761 + seedOffset * 1013904223) >>> 0
    : ((Date.now() ^ (seedOffset * 2654435761)) >>> 0);

  const reportEvery = Math.max(100, Math.floor(N / 20));
  const tradesBuf: number[] = [];
  const dayOutBuf: DayStepOutcome = {
    feeCharged: 0,
    payoutReceived: 0,
    dailyPnl: 0,
    softDllTriggered: false,
    hardDllTriggered: false,
    maxDdBreached: false,
    phaseAdvanced: false,
    payoutExecuted: false,
  };

  for (let i = 0; i < N; i++) {
    if (abortCheck && i % 200 === 0 && abortCheck()) {
      break;
    }

    const rngLifecycle = new SeededRNG((baseSeed + i * 7919) >>> 0);
    const rngAnnual = new SeededRNG((baseSeed + i * 104729 + 1337) >>> 0);

    // --- Level 1: Single-Account Lifecycle ---
    const lifeSampler = createDailyTradeSampler(strategy, bundle, rngLifecycle);
    const lifeState = simulateSingleAccountLifecycle(
      firm,
      strategy,
      lifeSampler,
      tradingDays,
      tradesBuf,
      dayOutBuf
    );
    if (lifeState.passedPhase1) passedPhase1Count++;
    if (lifeState.passedEval) {
      passedEvalCount++;
      totalFundedPayoutCount += lifeState.payoutsCompleted;
      totalFundedPayoutUsd += lifeState.totalNetPayoutsReceived;
    }
    if (lifeState.payoutsCompleted >= 1) {
      atLeastOnePayoutCount++;
      if (lifeState.firstPayoutDay !== null) {
        firstPayoutDays.push(lifeState.firstPayoutDay);
      }
    }

    // --- Level 2: Annual Cash Flow Rotation (252 trading days, M mirrored parallel accounts) ---
    const annualSampler = createDailyTradeSampler(strategy, bundle, rngAnnual);
    let acc = createAccountState(firm);
    const initialActivation = firm.evalPhasesCount === 0 ? firm.activationFee : 0;
    let feesPaidThisYear = M * (firm.initialFee + initialActivation);
    let cumulativeCash = -feesPaidThisYear;
    let minCash = cumulativeCash;
    let accountsUsed = M;

    // Day 0 checkpoint
    fanMatrix[0][i] = cumulativeCash;

    for (let day = 1; day <= tradingDays; day++) {
      // If previous day ended blown or completed, purchase/reset new batch before today's session
      if (acc.stage === 'blown' || acc.stage === 'completed') {
        const failedInEval = acc.stage === 'blown' && !acc.passedEval;
        const nextEntryFee =
          failedInEval && firm.resetFee > 0 ? firm.resetFee : firm.initialFee;
        const instantAct = firm.evalPhasesCount === 0 ? firm.activationFee : 0;
        const batchCost = M * (nextEntryFee + instantAct);

        cumulativeCash -= batchCost;
        feesPaidThisYear += batchCost;
        accountsUsed += M;
        if (cumulativeCash < minCash) minCash = cumulativeCash;

        acc = createAccountState(firm, nextEntryFee);
      }

      const tradeCount = annualSampler.fillDayTradesR(tradesBuf);
      const outcome = stepAccountDay(acc, firm, strategy, tradesBuf, tradeCount, dayOutBuf);

      if (outcome.feeCharged > 0) {
        const batchExtraFee = M * outcome.feeCharged;
        cumulativeCash -= batchExtraFee;
        feesPaidThisYear += batchExtraFee;
        if (cumulativeCash < minCash) minCash = cumulativeCash;
      }

      if (outcome.payoutReceived > 0) {
        cumulativeCash += M * outcome.payoutReceived;
      }

      const cpIdx = checkpointDayToIdx.get(day);
      if (cpIdx !== undefined) {
        fanMatrix[cpIdx][i] = cumulativeCash;
      }
    }

    annualNets[i] = cumulativeCash;
    accountsPerYear[i] = accountsUsed;
    worstCashes[i] = minCash;

    sumAnnualNet += cumulativeCash;
    sumAccountsConsumed += accountsUsed;
    sumTotalFeesPaid += feesPaidThisYear;

    if (cumulativeCash < 0) negativeYears++;
    if (-minCash > settings.userCapital) ruinedPaths++;

    if (onProgress && (i + 1) % reportEvery === 0) {
      onProgress(i + 1, N);
    }
  }

  // Sort arrays for exact quantiles
  const sortedAnnualNets = Float64Array.from(annualNets).sort();
  const sortedAccounts = Float64Array.from(accountsPerYear).sort();
  const sortedWorstCashes = Float64Array.from(worstCashes).sort();
  firstPayoutDays.sort((a, b) => a - b);

  const annualNetMean = meanArray(annualNets);
  const annualNetMedian = quantileSorted(sortedAnnualNets, 0.5);
  const annualNetP10 = quantileSorted(sortedAnnualNets, 0.1);
  const annualNetP25 = quantileSorted(sortedAnnualNets, 0.25);
  const annualNetP75 = quantileSorted(sortedAnnualNets, 0.75);
  const annualNetP90 = quantileSorted(sortedAnnualNets, 0.9);

  const accountsPerYearMean = meanArray(accountsPerYear);
  const accountsPerYearMedian = quantileSorted(sortedAccounts, 0.5);

  const evPerAccount = sumAccountsConsumed > 0 ? sumAnnualNet / sumAccountsConsumed : 0;
  const avgFeePaidPerAccount =
    sumAccountsConsumed > 0 ? sumTotalFeesPaid / sumAccountsConsumed : firm.initialFee;
  const roiPerAccountPct =
    avgFeePaidPerAccount > 0 ? (evPerAccount / avgFeePaidPerAccount) * 100 : 0;

  // worstCashes are <= 0; p10 is the 10th percentile (deepest trough exceeded only 10% of the time)
  const worstCashP10 = quantileSorted(sortedWorstCashes, 0.1);
  const worstCashP05 = quantileSorted(sortedWorstCashes, 0.05);
  const batchFee = Math.max(1, firm.initialFee * M);
  const worstCashP10InFees = Math.abs(worstCashP10) / batchFee;

  const negativeYearRiskPct = (negativeYears / N) * 100;
  const ruinRiskPct = (ruinedPaths / N) * 100;
  const capitalEfficiency = annualNetMedian / Math.max(1, Math.abs(worstCashP10));
  const costPerUsefulDdDollar = firm.initialFee / Math.max(1, evalMaxDdUsd);

  const evalPassRatePct = (passedEvalCount / N) * 100;
  const phase1PassRatePct = (passedPhase1Count / N) * 100;
  const probAtLeastOnePayoutPct = (atLeastOnePayoutCount / N) * 100;
  const medianDaysToFirstPayout =
    firstPayoutDays.length > 0 ? quantileSorted(firstPayoutDays, 0.5) : null;
  const avgPayoutsPerFundedAccount =
    passedEvalCount > 0 ? totalFundedPayoutCount / passedEvalCount : 0;
  const avgPayoutUsd =
    totalFundedPayoutCount > 0 ? totalFundedPayoutUsd / totalFundedPayoutCount : 0;

  const fanChart: FanChartPoint[] = checkpoints.map((cp, idx) => {
    const col = fanMatrix[idx];
    const colMean = meanArray(col);
    col.sort();
    return {
      day: cp.day,
      monthLabel: cp.monthLabel,
      p10: quantileSorted(col, 0.1),
      p25: quantileSorted(col, 0.25),
      p50: quantileSorted(col, 0.5),
      p75: quantileSorted(col, 0.75),
      p90: quantileSorted(col, 0.9),
      mean: colMean,
    };
  });

  const histogram = buildHistogram(sortedAnnualNets, 28);
  const firmLabel = `${firm.firmName} · ${firm.variantName}`;

  return {
    id: `${firm.id}__${bundle.tag}`,
    firmId: firm.id,
    firmName: firm.firmName,
    variantName: firm.variantName,
    firmLabel,
    strategyTag: bundle.tag,
    type: firm.type,
    accountSize: firm.accountSize,
    parallelAccounts: M,
    initialFee: firm.initialFee,
    evalMaxDdUsd,
    annualNetMean,
    annualNetMedian,
    annualNetP10,
    annualNetP25,
    annualNetP75,
    annualNetP90,
    accountsPerYearMean,
    accountsPerYearMedian,
    evPerAccount,
    avgFeePaidPerAccount,
    roiPerAccountPct,
    worstCashP10,
    worstCashP05,
    worstCashP10InFees,
    negativeYearRiskPct,
    ruinRiskPct,
    capitalEfficiency,
    costPerUsefulDdDollar,
    evalPassRatePct,
    phase1PassRatePct,
    probAtLeastOnePayoutPct,
    medianDaysToFirstPayout,
    avgPayoutsPerFundedAccount,
    avgPayoutUsd,
    fanChart,
    histogram,
  };
}

/** Run full comparison across all selected firms and active strategy bundles */
export function runComparisonSimulation(
  firms: PropFirmConfig[],
  strategy: StrategyConfig,
  settings: SimulationSettings,
  onProgress?: ProgressCallback,
  abortCheck?: () => boolean
): SimulationResult[] {
  const selectedFirms = firms.filter((f) => f.selected);
  const bundles = buildStrategyBundles(strategy);
  const totalJobs = selectedFirms.length * bundles.length;
  const results: SimulationResult[] = [];
  let jobIdx = 0;

  for (const firm of selectedFirms) {
    for (const bundle of bundles) {
      if (abortCheck && abortCheck()) return results;
      const currentJob = jobIdx;
      const label =
        bundles.length > 1
          ? `${firm.firmName} ${firm.variantName} (${bundle.tag})`
          : `${firm.firmName} ${firm.variantName}`;

      const res = simulateFirmStrategy(
        firm,
        strategy,
        bundle,
        settings,
        currentJob + 1,
        (done, tot) => {
          if (onProgress) {
            const overall = (currentJob + done / tot) / Math.max(1, totalJobs);
            onProgress(Math.round(overall * 100), 100, label);
          }
        },
        abortCheck
      );
      results.push(res);
      jobIdx++;
    }
  }

  return results;
}

/** Sensitivity / Stress Test runner (Win Rate degradation -1% to -8% OR Friction stress) */
export function runSensitivityAnalysis(
  firms: PropFirmConfig[],
  strategy: StrategyConfig,
  settings: SimulationSettings,
  axis: StressAxis,
  onProgress?: ProgressCallback,
  abortCheck?: () => boolean
): SensitivityResult {
  const targetFirms = firms.filter((f) => f.selected).slice(0, 7);
  const bundles = buildStrategyBundles(strategy);
  // Use combined bundle if multiple historical strategies are active
  const primaryBundle = bundles[bundles.length - 1];

  const steps =
    axis === 'winrate'
      ? [0, -1, -2, -3, -4, -5, -6, -7, -8]
      : [1, 1.5, 2, 2.5, 3, 4, 5]; // multiplier on base friction (or +$5 steps if base friction is 0)

  const stressIterations = Math.min(settings.iterations, 1500) as SimulationSettings['iterations'];
  const stressSettings: SimulationSettings = { ...settings, iterations: stressIterations };

  const totalUnits = steps.length * targetFirms.length;
  let doneUnits = 0;
  const points: SensitivityPoint[] = [];

  for (const delta of steps) {
    if (abortCheck && abortCheck()) break;

    const stressedStrategy: StrategyConfig = { ...strategy };
    let stepLabel: string;

    if (axis === 'winrate') {
      const addHaircut = Math.abs(delta);
      stressedStrategy.haircutMode = 'winrate';
      stressedStrategy.haircutPct = Math.min(15, strategy.haircutPct + addHaircut);
      stepLabel = delta === 0 ? 'Base (0%)' : `${delta}% WR`;
    } else {
      const baseFric = strategy.frictionValue > 0 ? strategy.frictionValue : strategy.frictionUnit === 'r' ? 0.03 : 10;
      stressedStrategy.frictionValue = Number((baseFric * delta).toFixed(3));
      stepLabel =
        strategy.frictionUnit === 'r'
          ? `${stressedStrategy.frictionValue.toFixed(2)}R`
          : `$${Math.round(stressedStrategy.frictionValue)}`;
    }

    const firmMetrics: SensitivityPoint['firmMetrics'] = {};

    for (let fIdx = 0; fIdx < targetFirms.length; fIdx++) {
      if (abortCheck && abortCheck()) break;
      const firm = targetFirms[fIdx];
      const res = simulateFirmStrategy(
        firm,
        stressedStrategy,
        primaryBundle,
        stressSettings,
        1000 + doneUnits,
        undefined,
        abortCheck
      );
      firmMetrics[firm.id] = {
        firmLabel: `${firm.firmName} · ${firm.variantName}`,
        annualNetMean: res.annualNetMean,
        annualNetMedian: res.annualNetMedian,
        negativeYearRiskPct: res.negativeYearRiskPct,
        ruinRiskPct: res.ruinRiskPct,
        evalPassRatePct: res.evalPassRatePct,
      };
      doneUnits++;
      if (onProgress) {
        onProgress(
          Math.round((doneUnits / Math.max(1, totalUnits)) * 100),
          100,
          `Stress ${stepLabel} · ${firm.firmName}`
        );
      }
    }

    points.push({
      stepLabel,
      deltaValue: delta,
      firmMetrics,
    });
  }

  return {
    axis,
    firms: targetFirms.map((f) => ({
      id: f.id,
      label: `${f.firmName} · ${f.variantName}`,
    })),
    points,
  };
}

/** Risk Optimizer Heatmap: Eval Risk (X) vs Funded Risk (Y) */
export function runRiskHeatmap(
  firm: PropFirmConfig,
  strategy: StrategyConfig,
  settings: SimulationSettings,
  config: HeatmapConfig,
  onProgress?: ProgressCallback,
  abortCheck?: () => boolean
): HeatmapResult {
  const n = Math.max(2, Math.min(10, Math.round(config.gridSize)));
  const evalValues: number[] = [];
  const fundedValues: number[] = [];

  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const ev = config.evalMin + t * (config.evalMax - config.evalMin);
    const fu = config.fundedMin + t * (config.fundedMax - config.fundedMin);
    evalValues.push(config.riskUnit === 'pct' ? Number(ev.toFixed(2)) : Math.round(ev));
    fundedValues.push(config.riskUnit === 'pct' ? Number(fu.toFixed(2)) : Math.round(fu));
  }

  const bundles = buildStrategyBundles(strategy);
  const primaryBundle = bundles[bundles.length - 1];
  const cellSettings: SimulationSettings = {
    ...settings,
    iterations: config.iterationsPerCell as SimulationSettings['iterations'],
  };

  const totalCells = n * n;
  let doneCells = 0;
  const cells: HeatmapCell[][] = [];

  for (let y = 0; y < n; y++) {
    const row: HeatmapCell[] = [];
    for (let x = 0; x < n; x++) {
      if (abortCheck && abortCheck()) break;
      const evalRisk = evalValues[x];
      const fundedRisk = fundedValues[y];

      // Scale post-buffer risk proportionally if active
      const postRatio =
        strategy.fundedRiskValue > 0
          ? strategy.fundedPostBufferRiskValue / strategy.fundedRiskValue
          : 0.7;

      const cellStrategy: StrategyConfig = {
        ...strategy,
        evalRiskUnit: config.riskUnit,
        evalRiskValue: evalRisk,
        fundedRiskUnit: config.riskUnit,
        fundedRiskValue: fundedRisk,
        fundedPostBufferRiskValue:
          config.riskUnit === 'pct'
            ? Number((fundedRisk * postRatio).toFixed(2))
            : Math.max(10, Math.round(fundedRisk * postRatio)),
      };

      const res = simulateFirmStrategy(
        firm,
        cellStrategy,
        primaryBundle,
        cellSettings,
        5000 + doneCells,
        undefined,
        abortCheck
      );

      row.push({
        evalRisk,
        fundedRisk,
        annualNetMean: res.annualNetMean,
        annualNetMedian: res.annualNetMedian,
        roiPerAccountPct: res.roiPerAccountPct,
        capitalEfficiency: res.capitalEfficiency,
        worstCashP10: res.worstCashP10,
        evalPassRatePct: res.evalPassRatePct,
        negativeYearRiskPct: res.negativeYearRiskPct,
        ruinRiskPct: res.ruinRiskPct,
      });

      doneCells++;
      if (onProgress) {
        onProgress(
          Math.round((doneCells / totalCells) * 100),
          100,
          `Celda ${doneCells}/${totalCells} (Eval ${evalRisk}${config.riskUnit === 'pct' ? '%' : '$'} · Fond ${fundedRisk}${config.riskUnit === 'pct' ? '%' : '$'})`
        );
      }
    }
    cells.push(row);
  }

  return {
    config,
    firmLabel: `${firm.firmName} · ${firm.variantName}`,
    evalValues,
    fundedValues,
    cells,
  };
}
