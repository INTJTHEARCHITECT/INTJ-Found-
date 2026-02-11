import { HTFAnalystAgent, HTFAnalystInput } from '../../src/agents/htf-analyst';
import { Bias, Confidence, Zone, Timeframe, TradingViewAlert } from '../../src/types';

describe('HTFAnalystAgent', () => {
  let agent: HTFAnalystAgent;

  beforeEach(() => {
    agent = new HTFAnalystAgent();
  });

  const createMockAlert = (): TradingViewAlert => ({
    ticker: 'EURUSD',
    exchange: 'OANDA',
    timeframe: '15',
    alertType: 'PRICE_ACTION',
    price: 1.085,
    message: 'Test alert',
    timestamp: new Date(),
  });

  const createBullishInput = (): HTFAnalystInput => ({
    alert: createMockAlert(),
    currentPrice: 1.085,
    dailyHigh: 1.095,
    dailyLow: 1.075,
    weeklyHigh: 1.1,
    weeklyLow: 1.07,
    recentSwingHighs: [1.095, 1.1],
    recentSwingLows: [1.075, 1.07],
    structureData: {
      dailyTrend: 'UP',
      fourHourTrend: 'UP',
      oneHourTrend: 'UP',
      recentBOS: true,
      recentCHoCH: false,
      equalHighs: [1.095],
      equalLows: [],
      recentFVGs: [
        {
          high: 1.083,
          low: 1.08,
          timeframe: Timeframe.FOUR_HOUR,
          isBullish: true,
          isFilled: false,
        },
      ],
      recentOrderBlocks: [
        {
          high: 1.078,
          low: 1.076,
          timeframe: Timeframe.FOUR_HOUR,
          isBullish: true,
          isMitigated: false,
        },
      ],
    },
  });

  const createNeutralInput = (): HTFAnalystInput => ({
    alert: createMockAlert(),
    currentPrice: 1.085,
    dailyHigh: 1.09,
    dailyLow: 1.08,
    weeklyHigh: 1.1,
    weeklyLow: 1.07,
    recentSwingHighs: [],
    recentSwingLows: [],
  });

  test('should return BULLISH bias when all timeframes aligned up', async () => {
    const input = createBullishInput();
    const response = await agent.execute(input);

    expect(response.success).toBe(true);
    expect(response.data?.bias).toBe(Bias.BULLISH);
    expect(response.data?.confidence).not.toBe(Confidence.LOW);
  });

  test('should return NEUTRAL bias when no structure data', async () => {
    const input = createNeutralInput();
    const response = await agent.execute(input);

    expect(response.success).toBe(true);
    expect(response.data?.bias).toBe(Bias.NEUTRAL);
  });

  test('should identify stand-down conditions for neutral bias', async () => {
    const input = createNeutralInput();
    const response = await agent.execute(input);

    expect(response.data?.standDownConditions.length).toBeGreaterThan(0);
  });

  test('should veto when bias is neutral', () => {
    const analysis = {
      id: 'test',
      timestamp: new Date(),
      asset: 'EURUSD',
      timeframesAnalyzed: [Timeframe.DAILY],
      bias: Bias.NEUTRAL,
      confidence: Confidence.LOW,
      drawOnLiquidity: 'None',
      currentZone: Zone.EQUILIBRIUM,
      keyPDArrays: [],
      standDownConditions: ['Bias unclear'],
      analysis: 'Test',
      swingHighs: [],
      swingLows: [],
      keyLevels: [],
    };

    const veto = agent.canVeto(analysis);
    expect(veto.vetoed).toBe(true);
  });

  test('should not veto when bias is bullish with high confidence', () => {
    const analysis = {
      id: 'test',
      timestamp: new Date(),
      asset: 'EURUSD',
      timeframesAnalyzed: [Timeframe.DAILY],
      bias: Bias.BULLISH,
      confidence: Confidence.HIGH,
      drawOnLiquidity: 'Swing high at 1.095',
      currentZone: Zone.DISCOUNT,
      keyPDArrays: [],
      standDownConditions: [],
      analysis: 'Test',
      swingHighs: [1.095],
      swingLows: [1.075],
      keyLevels: [],
    };

    const veto = agent.canVeto(analysis);
    expect(veto.vetoed).toBe(false);
  });

  test('should identify PD arrays from structure data', async () => {
    const input = createBullishInput();
    const response = await agent.execute(input);

    expect(response.data?.keyPDArrays.length).toBeGreaterThan(0);
  });

  test('should identify draw on liquidity for bullish bias', async () => {
    const input = createBullishInput();
    const response = await agent.execute(input);

    expect(response.data?.drawOnLiquidity).toContain('1.095');
  });
});
