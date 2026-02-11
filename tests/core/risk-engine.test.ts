import { RiskEngine } from '../../src/risk/engine';
import {
  RiskLimits,
  TradeRecord,
  TradeOutcome,
  AccountType,
  LockReason,
  StrategyType,
  Bias,
  Session,
} from '../../src/types';

describe('RiskEngine', () => {
  let engine: RiskEngine;
  const defaultLimits: RiskLimits = {
    maxRiskPerTradePercent: 2,
    maxDailyLossDollars: 500,
    maxWeeklyLossDollars: 1500,
    maxOpenTrades: 3,
    fundedAccountOneAndDone: false,
    minimumRR: 2,
  };

  beforeEach(() => {
    engine = new RiskEngine(defaultLimits);
  });

  const createTrade = (overrides?: Partial<TradeRecord>): TradeRecord => ({
    id: 'trade-1',
    timestamp: new Date(),
    strategyType: StrategyType.ICT_SMART_MONEY,
    asset: 'EURUSD',
    bias: Bias.BULLISH,
    session: Session.LONDON,
    direction: 'LONG',
    entryPrice: 1.085,
    stopLoss: 1.082,
    takeProfit1: 1.092,
    plannedRR: 2.3,
    actualRR: 2.3,
    outcome: TradeOutcome.WIN,
    pnlDollars: 100,
    notes: '',
    rulesFollowed: true,
    rulesViolated: [],
    htfAnalysisId: '',
    validationId: '',
    executionPlanId: '',
    screenshotUrls: [],
    ...overrides,
  });

  test('should start with clean state', () => {
    const state = engine.getState();
    expect(state.isLocked).toBe(false);
    expect(state.dailyPnL).toBe(0);
    expect(state.weeklyPnL).toBe(0);
    expect(state.openTrades).toHaveLength(0);
  });

  test('should track winning trade P&L', () => {
    engine.recordTrade(createTrade({ pnlDollars: 200 }));

    const state = engine.getState();
    expect(state.dailyPnL).toBe(200);
    expect(state.weeklyPnL).toBe(200);
    expect(state.todaysTrades).toHaveLength(1);
  });

  test('should track losing trade P&L', () => {
    engine.recordTrade(createTrade({ outcome: TradeOutcome.LOSS, pnlDollars: -150 }));

    const state = engine.getState();
    expect(state.dailyPnL).toBe(-150);
    expect(state.weeklyPnL).toBe(-150);
  });

  test('should lock system when daily loss limit exceeded', () => {
    engine.recordTrade(createTrade({ outcome: TradeOutcome.LOSS, pnlDollars: -300 }));
    engine.recordTrade(createTrade({ id: 't2', outcome: TradeOutcome.LOSS, pnlDollars: -250 }));

    const state = engine.getState();
    expect(state.isLocked).toBe(true);
    expect(state.lockReason).toBe(LockReason.DAILY_LOSS_LIMIT);
  });

  test('should track open trades', () => {
    engine.recordTrade(createTrade({ outcome: TradeOutcome.OPEN }));

    const state = engine.getState();
    expect(state.openTrades).toHaveLength(1);
  });

  test('should prevent new trades when max open trades reached', () => {
    engine.recordTrade(createTrade({ id: 't1', outcome: TradeOutcome.OPEN }));
    engine.recordTrade(createTrade({ id: 't2', outcome: TradeOutcome.OPEN }));
    engine.recordTrade(createTrade({ id: 't3', outcome: TradeOutcome.OPEN }));

    const result = engine.canOpenTrade();
    expect(result.allowed).toBe(false);
  });

  test('should reset daily state', () => {
    engine.recordTrade(createTrade({ outcome: TradeOutcome.LOSS, pnlDollars: -200 }));
    engine.resetDaily();

    const state = engine.getState();
    expect(state.dailyPnL).toBe(0);
    expect(state.todaysTrades).toHaveLength(0);
  });

  test('should reset weekly state', () => {
    engine.recordTrade(createTrade({ outcome: TradeOutcome.LOSS, pnlDollars: -200 }));
    engine.resetWeekly();

    const state = engine.getState();
    expect(state.weeklyPnL).toBe(0);
  });

  test('should unlock system on manual override', () => {
    engine.lockSystem(LockReason.DAILY_LOSS_LIMIT);
    expect(engine.getState().isLocked).toBe(true);

    engine.unlockSystem('Manual override for testing');
    expect(engine.getState().isLocked).toBe(false);
  });

  test('should provide accurate risk summary', () => {
    engine.recordTrade(createTrade({ outcome: TradeOutcome.WIN, pnlDollars: 150 }));
    engine.recordTrade(createTrade({ id: 't2', outcome: TradeOutcome.LOSS, pnlDollars: -80 }));

    const summary = engine.getSummary();
    expect(summary.dailyPnL).toBe(70);
    expect(summary.todaysTradeCount).toBe(2);
    expect(summary.todaysWins).toBe(1);
    expect(summary.todaysLosses).toBe(1);
    expect(summary.isLocked).toBe(false);
  });
});
