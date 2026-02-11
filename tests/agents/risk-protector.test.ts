import { RiskProtectorAgent, RiskProtectorInput } from '../../src/agents/risk-protector';
import {
  RiskStatus,
  AccountType,
  LockReason,
  TradeOutcome,
  ExecutionPlan,
  SystemState,
  RiskLimits,
  StrategyType,
} from '../../src/types';

describe('RiskProtectorAgent', () => {
  let agent: RiskProtectorAgent;

  beforeEach(() => {
    agent = new RiskProtectorAgent();
  });

  const createMockExecutionPlan = (overrides?: Partial<ExecutionPlan>): ExecutionPlan => ({
    id: 'test-plan',
    timestamp: new Date(),
    strategyType: StrategyType.ICT_SMART_MONEY,
    asset: 'EURUSD',
    direction: 'LONG',
    entryPrice: 1.085,
    stopLoss: 1.082,
    stopLossPips: 30,
    target1: 1.092,
    target1RR: 2.3,
    target2: 1.098,
    target2RR: 4.3,
    positionSize: 0.5,
    maxLoss: 100,
    reasoning: 'Test execution plan',
    ...overrides,
  });

  const createDefaultState = (): SystemState => ({
    isLocked: false,
    dailyPnL: 0,
    weeklyPnL: 0,
    openTrades: [],
    todaysTrades: [],
  });

  const createDefaultLimits = (): RiskLimits => ({
    maxRiskPerTradePercent: 2,
    maxDailyLossDollars: 500,
    maxWeeklyLossDollars: 1500,
    maxOpenTrades: 3,
    fundedAccountOneAndDone: false,
    minimumRR: 2,
  });

  test('should APPROVE trade within limits', async () => {
    const input: RiskProtectorInput = {
      executionPlan: createMockExecutionPlan(),
      systemState: createDefaultState(),
      riskLimits: createDefaultLimits(),
      accountBalance: 10000,
      accountType: AccountType.PERSONAL,
    };

    const response = await agent.execute(input);
    expect(response.success).toBe(true);
    expect(response.data?.status).toBe(RiskStatus.APPROVED);
  });

  test('should DENY when trade risk exceeds per-trade limit', async () => {
    const input: RiskProtectorInput = {
      executionPlan: createMockExecutionPlan({ maxLoss: 300 }),
      systemState: createDefaultState(),
      riskLimits: createDefaultLimits(),
      accountBalance: 10000, // 300/10000 = 3%, exceeds 2% limit
      accountType: AccountType.PERSONAL,
    };

    const response = await agent.execute(input);
    expect(response.data?.status).toBe(RiskStatus.DENIED);
  });

  test('should LOCK when daily loss limit would be exceeded', async () => {
    const state = createDefaultState();
    state.dailyPnL = -450; // Already down $450

    const input: RiskProtectorInput = {
      executionPlan: createMockExecutionPlan({ maxLoss: 100 }),
      systemState: state,
      riskLimits: createDefaultLimits(), // $500 daily limit
      accountBalance: 10000,
      accountType: AccountType.PERSONAL,
    };

    const response = await agent.execute(input);
    expect(response.data?.status).toBe(RiskStatus.SYSTEM_LOCKED);
    expect(response.data?.lockReason).toBe(LockReason.DAILY_LOSS_LIMIT);
  });

  test('should LOCK funded account after one loss (one-and-done)', async () => {
    const state = createDefaultState();
    state.todaysTrades = [
      {
        id: 'prev-trade',
        timestamp: new Date(),
        strategyType: StrategyType.ICT_SMART_MONEY,
        asset: 'GBPUSD',
        bias: 'BULLISH' as any,
        session: 'LONDON' as any,
        direction: 'LONG',
        entryPrice: 1.26,
        stopLoss: 1.257,
        takeProfit1: 1.268,
        plannedRR: 2.5,
        outcome: TradeOutcome.LOSS,
        pnlDollars: -80,
        notes: '',
        rulesFollowed: true,
        rulesViolated: [],
        htfAnalysisId: '',
        validationId: '',
        executionPlanId: '',
        screenshotUrls: [],
      },
    ];

    const limits = createDefaultLimits();
    limits.fundedAccountOneAndDone = true;

    const input: RiskProtectorInput = {
      executionPlan: createMockExecutionPlan(),
      systemState: state,
      riskLimits: limits,
      accountBalance: 50000,
      accountType: AccountType.FUNDED,
    };

    const response = await agent.execute(input);
    expect(response.data?.status).toBe(RiskStatus.SYSTEM_LOCKED);
    expect(response.data?.lockReason).toBe(LockReason.FUNDED_ONE_AND_DONE);
  });

  test('should DENY when max open trades reached', async () => {
    const state = createDefaultState();
    state.openTrades = [
      { id: '1' } as any,
      { id: '2' } as any,
      { id: '3' } as any,
    ];

    const input: RiskProtectorInput = {
      executionPlan: createMockExecutionPlan(),
      systemState: state,
      riskLimits: createDefaultLimits(),
      accountBalance: 10000,
      accountType: AccountType.PERSONAL,
    };

    const response = await agent.execute(input);
    expect(response.data?.status).toBe(RiskStatus.DENIED);
  });

  test('should DENY when system is locked', async () => {
    const state = createDefaultState();
    state.isLocked = true;
    state.lockReason = LockReason.MANUAL_LOCK;

    const input: RiskProtectorInput = {
      executionPlan: createMockExecutionPlan(),
      systemState: state,
      riskLimits: createDefaultLimits(),
      accountBalance: 10000,
      accountType: AccountType.PERSONAL,
    };

    const response = await agent.execute(input);
    expect(response.data?.status).toBe(RiskStatus.DENIED);
  });

  test('shouldLockSystem detects daily loss limit breach', () => {
    const state = createDefaultState();
    state.dailyPnL = -600;

    const result = agent.shouldLockSystem(state, createDefaultLimits(), AccountType.PERSONAL);
    expect(result.lock).toBe(true);
    expect(result.reason).toBe(LockReason.DAILY_LOSS_LIMIT);
  });
});
