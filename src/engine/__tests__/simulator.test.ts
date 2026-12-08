import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESETS, DEFAULT_SETTINGS, DEFAULT_STRATEGY } from '../presets';
import { SeededRNG } from '../prng';
import {
  createAccountState,
  simulateFirmStrategy,
  simulateSingleAccountLifecycle,
  stepAccountDay,
} from '../simulator';
import {
  buildCalendarDays,
  computeDailyCorrelationMatrix,
  createDailyTradeSampler,
  parseHistoricalCsv,
} from '../strategy';
import { PropFirmConfig, StrategyConfig } from '../../types/quant';

function makeBaseFirm(overrides: Partial<PropFirmConfig> = {}): PropFirmConfig {
  const base = structuredClone(DEFAULT_PRESETS[3]); // LucidFlex 50K DLL ON
  return { ...base, ...overrides };
}

function makeBaseStrategy(overrides: Partial<StrategyConfig> = {}): StrategyConfig {
  return {
    ...structuredClone(DEFAULT_STRATEGY),
    evalRiskUnit: 'usd',
    evalRiskValue: 500,
    fundedRiskUnit: 'usd',
    fundedRiskValue: 500,
    reduceRiskAfterBuffer: false,
    frictionValue: 0,
    frictionUnit: 'usd',
    haircutPct: 0,
    streakAutocorrelation: 0,
    dailyConsecutiveLossLimit: 0,
    ...overrides,
  };
}

describe('PropQuant Lab — Motor de Reglas y Simulador Monte Carlo', () => {
  it('Trailing EOD: el piso sube únicamente al cierre del día y se congela en lockLevel', () => {
    const firm = makeBaseFirm({
      accountSize: 50000,
      evalPhasesCount: 1,
      phases: [
        { profitTarget: 6000, profitTargetUnit: 'usd', minTradingDays: 1, consistencyCapPct: 0 },
        { profitTarget: 0, profitTargetUnit: 'usd', minTradingDays: 0, consistencyCapPct: 0 },
      ],
      evalDrawdown: {
        maxDrawdown: 2000,
        maxDrawdownUnit: 'usd',
        drawdownType: 'trailing_eod',
        trailingLockEnabled: true,
        trailingLockOffset: 100, // locks at $50,100
        dailyLossLimit: 0,
        dailyLossUnit: 'usd',
        dailyLossMode: 'none',
      },
    });
    const strategy = makeBaseStrategy({ evalRiskValue: 500, evalRiskUnit: 'usd' });
    const state = createAccountState(firm);

    expect(state.floor).toBe(48000);
    expect(state.lockLevel).toBe(50100);

    // Day 1: intraday peak +$2,500 ($52,500), then loses -$2,000 -> EOD balance $50,500.
    // Under Trailing Intraday, peak $52,500 would push floor to $50,100 and the -$2,000 loss would NOT blow only if >50100,
    // wait: if peak +$2,000 ($52,000) -> intraday floor $50,000; then -$2,000 drops to $50,000 -> intraday WOULD blow!
    // Under Trailing EOD, intraday floor stays at $48,000 so balance $50,000 survives and EOD floor stays $48,000.
    const day1 = stepAccountDay(state, firm, strategy, [4.0, -4.0]); // +$2,000 then -$2,000
    expect(state.stage).toBe('eval_1');
    expect(day1.maxDdBreached).toBe(false);
    expect(state.balance).toBe(50000);
    expect(state.floor).toBe(48000); // EOD balance is $50,000, so floor stays $48,000

    // Day 2: closes at $51,200 -> EOD floor rises to $49,200
    stepAccountDay(state, firm, strategy, [2.4]); // +$1,200
    expect(state.balance).toBe(51200);
    expect(state.floor).toBe(49200);
    expect(state.trailingLocked).toBe(false);

    // Day 3: closes at $53,000 -> candidate floor $51,000 is clamped to lockLevel $50,100
    stepAccountDay(state, firm, strategy, [3.6]); // +$1,800 -> $53,000
    expect(state.balance).toBe(53000);
    expect(state.floor).toBe(50100);
    expect(state.trailingLocked).toBe(true);
  });

  it('Trailing Intradía quema la cuenta si retrocede MaxDD desde un pico intradía', () => {
    const firm = makeBaseFirm({
      accountSize: 50000,
      evalPhasesCount: 1,
      phases: [
        { profitTarget: 6000, profitTargetUnit: 'usd', minTradingDays: 1, consistencyCapPct: 0 },
        { profitTarget: 0, profitTargetUnit: 'usd', minTradingDays: 0, consistencyCapPct: 0 },
      ],
      evalDrawdown: {
        maxDrawdown: 2000,
        maxDrawdownUnit: 'usd',
        drawdownType: 'trailing_intraday',
        trailingLockEnabled: false,
        trailingLockOffset: 0,
        dailyLossLimit: 0,
        dailyLossUnit: 'usd',
        dailyLossMode: 'none',
      },
    });
    const strategy = makeBaseStrategy({ evalRiskValue: 500, evalRiskUnit: 'usd' });
    const state = createAccountState(firm);

    // Trade 1: +$2,000 -> peak $52,000 -> intraday floor immediately jumps to $50,000.
    // Trade 2: -$2,000 -> balance $50,000 <= floor $50,000 -> BLOWN!
    const day1 = stepAccountDay(state, firm, strategy, [4.0, -4.0]);
    expect(state.stage).toBe('blown');
    expect(day1.maxDdBreached).toBe(true);
  });

  it('Bloqueo de piso tras retiro reduce el colchón al profit remanente sobre balance inicial + $100', () => {
    const firm = makeBaseFirm({
      accountSize: 50000,
      evalPhasesCount: 0, // Start directly in funded
      fundedDrawdown: {
        maxDrawdown: 2000,
        maxDrawdownUnit: 'usd',
        drawdownType: 'trailing_eod',
        trailingLockEnabled: true,
        trailingLockOffset: 100,
        dailyLossLimit: 0,
        dailyLossUnit: 'usd',
        dailyLossMode: 'none',
      },
      minCycleDays: 0,
      minWinningDaysPerCycle: 2,
      minWinningDayProfit: 150,
      fundedConsistencyCapPct: 0,
      mandatoryBuffer: 0,
      minPayoutProfitGoal: 0,
      maxWithdrawableProfitPct: 50,
      lockFloorOnPayout: true,
      postPayoutFloorOffset: 100,
      minCushionAfterPayout: 0,
      payoutCap: 2000,
      firstPayoutCap: 0,
      profitSplitPct: 90,
      maxPayoutsPerAccount: 5,
    });
    const strategy = makeBaseStrategy({ fundedRiskValue: 500, fundedRiskUnit: 'usd' });
    const state = createAccountState(firm);

    // Day 1: +$500 -> balance $50,500, floor $48,500 (1 winning day)
    stepAccountDay(state, firm, strategy, [1.0]);
    expect(state.floor).toBe(48500);
    expect(state.payoutsCompleted).toBe(0);

    // Day 2: +$500 -> balance $51,000 (2 winning days) -> triggers 50% withdrawal ($500 gross, $450 net)
    const day2 = stepAccountDay(state, firm, strategy, [1.0]);
    expect(day2.payoutExecuted).toBe(true);
    expect(day2.payoutReceived).toBeCloseTo(450, 2); // 500 * 90%
    expect(state.balance).toBeCloseTo(50500, 2);
    // Floor MUST now lock at $50,100 (initialBalance + $100), leaving only $400 cushion!
    expect(state.floor).toBe(50100);
    expect(state.trailingLocked).toBe(true);

    // Day 3: A -$400 loss (-0.8R) now hits $50,100 and blows the funded account!
    const day3 = stepAccountDay(state, firm, strategy, [-0.8]);
    expect(state.stage).toBe('blown');
    expect(day3.maxDdBreached).toBe(true);
  });

  it('Penalización dinámica por regla de consistencia (40%): el objetivo crece a max_daily_profit / 0.40', () => {
    const firm = makeBaseFirm({
      accountSize: 50000,
      evalPhasesCount: 1,
      phases: [
        { profitTarget: 3000, profitTargetUnit: 'usd', minTradingDays: 2, consistencyCapPct: 40 },
        { profitTarget: 0, profitTargetUnit: 'usd', minTradingDays: 0, consistencyCapPct: 0 },
      ],
      evalDrawdown: {
        maxDrawdown: 3000,
        maxDrawdownUnit: 'usd',
        drawdownType: 'static',
        trailingLockEnabled: false,
        trailingLockOffset: 0,
        dailyLossLimit: 0,
        dailyLossUnit: 'usd',
        dailyLossMode: 'none',
      },
    });
    const strategy = makeBaseStrategy({ evalRiskValue: 1000, evalRiskUnit: 'usd' });
    const state = createAccountState(firm);

    // Day 1: huge day +$2,000 (maxDaily = $2,000 -> dynamic effective target = $2,000 / 0.40 = $5,000)
    stepAccountDay(state, firm, strategy, [2.0]);
    expect(state.stage).toBe('eval_1');
    expect(state.balance).toBe(52000);

    // Day 2: +$1,000 -> reaches base target $3,000 ($53,000), but 2000/3000 = 66.7% > 40% -> MUST NOT PASS
    stepAccountDay(state, firm, strategy, [1.0]);
    expect(state.stage).toBe('eval_1');
    expect(state.passedEval).toBe(false);

    // Day 3: +$1,000 -> total profit $4,000, 2000/4000 = 50% > 40% -> STILL MUST NOT PASS
    stepAccountDay(state, firm, strategy, [1.0]);
    expect(state.stage).toBe('eval_1');

    // Day 4: +$1,000 -> total profit $5,000, 2000/5000 = 40% <= 40% -> PASSES!
    const day4 = stepAccountDay(state, firm, strategy, [1.0]);
    expect(day4.phaseAdvanced).toBe(true);
    expect(state.stage).toBe('funded');
    expect(state.passedEval).toBe(true);
  });

  it('Soft DLL detiene la operativa del día sin quemar la cuenta; Hard DLL quema inmediatamente', () => {
    const softFirm = makeBaseFirm({
      accountSize: 50000,
      evalDrawdown: {
        maxDrawdown: 2000,
        maxDrawdownUnit: 'usd',
        drawdownType: 'static',
        trailingLockEnabled: false,
        trailingLockOffset: 0,
        dailyLossLimit: 1000,
        dailyLossUnit: 'usd',
        dailyLossMode: 'soft',
      },
    });

    const hardFirm = makeBaseFirm({
      accountSize: 50000,
      evalDrawdown: {
        maxDrawdown: 2000,
        maxDrawdownUnit: 'usd',
        drawdownType: 'static',
        trailingLockEnabled: false,
        trailingLockOffset: 0,
        dailyLossLimit: 1000,
        dailyLossUnit: 'usd',
        dailyLossMode: 'hard',
      },
    });

    const strategy = makeBaseStrategy({ evalRiskValue: 600, evalRiskUnit: 'usd' });

    // Soft DLL: Trade 1 loses -$600, Trade 2 tries -$600 -> capped at -$1,000 total, Trade 3 ignored, account survives!
    const softState = createAccountState(softFirm);
    const softDay = stepAccountDay(softState, softFirm, strategy, [-1.0, -1.0, -1.0]);
    expect(softDay.softDllTriggered).toBe(true);
    expect(softDay.dailyPnl).toBeCloseTo(-1000, 2);
    expect(softState.balance).toBeCloseTo(49000, 2);
    expect(softState.stage).toBe('eval_1');

    // Hard DLL: Trade 1 loses -$600, Trade 2 loses -$600 -> hits -$1,200 <= -$1,000 -> account BLOWN immediately!
    const hardState = createAccountState(hardFirm);
    const hardDay = stepAccountDay(hardState, hardFirm, strategy, [-1.0, -1.0, 3.0]);
    expect(hardDay.hardDllTriggered).toBe(true);
    expect(hardState.stage).toBe('blown');
  });

  it('Suscripción mensual cobra cada 21 días hábiles mientras sigue en evaluación y fee reembolsable se devuelve en 1er retiro', () => {
    const subFirm = makeBaseFirm({
      feeType: 'monthly',
      initialFee: 139,
      feeRefundable: true,
      evalPhasesCount: 1,
      phases: [
        { profitTarget: 3000, profitTargetUnit: 'usd', minTradingDays: 1, consistencyCapPct: 0 },
        { profitTarget: 0, profitTargetUnit: 'usd', minTradingDays: 0, consistencyCapPct: 0 },
      ],
      evalDrawdown: {
        maxDrawdown: 3000,
        maxDrawdownUnit: 'usd',
        drawdownType: 'static',
        trailingLockEnabled: false,
        trailingLockOffset: 0,
        dailyLossLimit: 0,
        dailyLossUnit: 'usd',
        dailyLossMode: 'none',
      },
      fundedDrawdown: {
        maxDrawdown: 3000,
        maxDrawdownUnit: 'usd',
        drawdownType: 'static',
        trailingLockEnabled: false,
        trailingLockOffset: 0,
        dailyLossLimit: 0,
        dailyLossUnit: 'usd',
        dailyLossMode: 'none',
      },
      minCycleDays: 1,
      minWinningDaysPerCycle: 1,
      minWinningDayProfit: 100,
      maxWithdrawableProfitPct: 100,
      profitSplitPct: 80,
      payoutCap: 0,
      firstPayoutCap: 0,
      mandatoryBuffer: 0,
      minPayoutProfitGoal: 0,
      lockFloorOnPayout: false,
    });
    const strategy = makeBaseStrategy({ evalRiskValue: 500, fundedRiskValue: 500 });
    const state = createAccountState(subFirm);

    // Run 21 flat days (no renewal yet), day 22 MUST charge renewal $139
    let totalRenewalFees = 0;
    for (let d = 1; d <= 21; d++) {
      const res = stepAccountDay(state, subFirm, strategy, [0]);
      totalRenewalFees += res.feeCharged;
    }
    expect(totalRenewalFees).toBe(0);

    const day22 = stepAccountDay(state, subFirm, strategy, [0]);
    expect(day22.feeCharged).toBe(139);
    expect(state.totalFeesPaid).toBe(278);

    // Pass eval on day 23 (+$3,000)
    const day23 = stepAccountDay(state, subFirm, strategy, [6.0]);
    expect(day23.phaseAdvanced).toBe(true);
    expect(state.stage).toBe('funded');

    // First payout on day 24 (+$1,000) -> 80% ($800) + $139 refundable initial fee = $939
    const day24 = stepAccountDay(state, subFirm, strategy, [2.0]);
    expect(day24.payoutExecuted).toBe(true);
    expect(day24.payoutReceived).toBeCloseTo(939, 2);
  });

  it('Teorema de ruina simétrica: Expectancy = 0 sin comisiones en DD estático 10% / Target 10% converge a ~50% de aprobación', () => {
    const symmetricFirm = makeBaseFirm({
      accountSize: 100000,
      evalPhasesCount: 1,
      phases: [
        { profitTarget: 10, profitTargetUnit: 'pct', minTradingDays: 0, consistencyCapPct: 0 },
        { profitTarget: 0, profitTargetUnit: 'pct', minTradingDays: 0, consistencyCapPct: 0 },
      ],
      evalDrawdown: {
        maxDrawdown: 10,
        maxDrawdownUnit: 'pct',
        drawdownType: 'static',
        trailingLockEnabled: false,
        trailingLockOffset: 0,
        dailyLossLimit: 0,
        dailyLossUnit: 'pct',
        dailyLossMode: 'none',
      },
    });

    const fairCoinStrategy = makeBaseStrategy({
      mode: 'parametric',
      winRatePct: 50,
      avgWinR: 1.0,
      avgLossR: 1.0,
      distributionMode: 'simple',
      avgTradesPerDay: 4,
      tradeFreqMode: 'fixed',
      maxTradesPerDay: 4,
      dailyConsecutiveLossLimit: 0,
      evalRiskUnit: 'pct',
      evalRiskValue: 1.0, // Exact ±1% step -> ±10 steps to absorb
      frictionValue: 0,
      haircutPct: 0,
      streakAutocorrelation: 0,
    });

    const N = 4000;
    let passed = 0;
    for (let i = 0; i < N; i++) {
      const rng = new SeededRNG(10000 + i * 31);
      const sampler = createDailyTradeSampler(
        fairCoinStrategy,
        { tag: 'test', mode: 'parametric' },
        rng
      );
      const life = simulateSingleAccountLifecycle(symmetricFirm, fairCoinStrategy, sampler, 400);
      if (life.passedEval) passed++;
    }

    const passRatePct = (passed / N) * 100;
    // Standard error for p=0.5, N=4000 is 0.79%, so 3-sigma band is [47.6%, 52.4%]
    expect(passRatePct).toBeGreaterThan(47.5);
    expect(passRatePct).toBeLessThan(52.5);
  });

  it('Markov autocorrelación preserva Win Rate incondicional mientras genera rachas agrupadas', () => {
    const strat = makeBaseStrategy({
      winRatePct: 45,
      avgWinR: 1.5,
      avgLossR: 1.0,
      distributionMode: 'simple',
      avgTradesPerDay: 10,
      tradeFreqMode: 'fixed',
      maxTradesPerDay: 10,
      streakAutocorrelation: 0.7,
    });

    const rng = new SeededRNG(777);
    const sampler = createDailyTradeSampler(strat, { tag: 'markov', mode: 'parametric' }, rng);
    const outcomes: number[] = [];
    for (let d = 0; d < 2000; d++) {
      const dayTrades = sampler.nextDayTradesR();
      for (const r of dayTrades) outcomes.push(r > 0 ? 1 : 0);
    }

    const empiricalWr = outcomes.reduce((a, b) => a + b, 0) / outcomes.length;
    expect(empiricalWr).toBeGreaterThan(0.42);
    expect(empiricalWr).toBeLessThan(0.48);

    // Lag-1 autocorrelation must be meaningfully positive (> 0.04)
    let same = 0;
    for (let i = 1; i < outcomes.length; i++) {
      if (outcomes[i] === outcomes[i - 1]) same++;
    }
    const pSame = same / (outcomes.length - 1);
    const iidSame = empiricalWr * empiricalWr + (1 - empiricalWr) * (1 - empiricalWr);
    expect(pSame).toBeGreaterThan(iidSame + 0.03);
  });

  it('Parser CSV, calendario compartido y multiplicador de cuentas en paralelo (Copy Trading x5)', () => {
    const csvA = `fecha,pnl_r\n2025-01-02,1.5\n2025-01-03,-1.0\n2025-01-06,2.0`;
    const csvB = `date,pnl_usd\n2025-01-02,-400\n2025-01-03,800\n2025-01-06,-400`;
    const parsedA = parseHistoricalCsv(csvA, 400);
    const parsedB = parseHistoricalCsv(csvB, 400);

    expect(parsedA.trades).toHaveLength(3);
    expect(parsedB.trades).toHaveLength(3);
    expect(parsedB.detectedUnit).toBe('usd');
    expect(parsedB.trades[1].pnlR).toBeCloseTo(2.0, 2);

    const dsA = { id: 'a', name: 'A', enabled: true, sourceUnit: 'r' as const, usdPerR: 400, trades: parsedA.trades };
    const dsB = { id: 'b', name: 'B', enabled: true, sourceUnit: 'usd' as const, usdPerR: 400, trades: parsedB.trades };
    const cal = buildCalendarDays([dsA, dsB]);
    expect(cal).toHaveLength(3);
    expect(cal[0].tradesR).toEqual([1.5, -1]);

    const corr = computeDailyCorrelationMatrix([dsA, dsB]);
    expect(corr.matrix[0][1]).toBeLessThan(-0.9); // Perfectly anti-correlated sample

    // Copy trading multiplier scales annualNet & worstCashP10 cleanly by x5
    const firm1 = makeBaseFirm({ parallelAccounts: 1, maxParallelAccounts: 5 });
    const firm5 = makeBaseFirm({ parallelAccounts: 5, maxParallelAccounts: 5 });
    const strat = makeBaseStrategy({ evalRiskValue: 400, fundedRiskValue: 300 });
    const settings = { ...DEFAULT_SETTINGS, iterations: 1000 as const, seed: 123, useFixedSeed: true };

    const res1 = simulateFirmStrategy(firm1, strat, { tag: 'P', mode: 'parametric' }, settings, 1);
    const res5 = simulateFirmStrategy(firm5, strat, { tag: 'P', mode: 'parametric' }, settings, 1);

    expect(res5.annualNetMean).toBeCloseTo(res1.annualNetMean * 5, 1);
    expect(res5.worstCashP10).toBeCloseTo(res1.worstCashP10 * 5, 1);
    expect(res5.accountsPerYearMean).toBeCloseTo(res1.accountsPerYearMean * 5, 1);
  });
});
