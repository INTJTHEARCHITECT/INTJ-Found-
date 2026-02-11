import {
  TradeRecord,
  TradeOutcome,
  StrategyType,
  LockReason,
} from '../types';
import {
  OperatingMode,
  RiskSeverity,
  RiskEventType,
  ViolationSeverity,
  StrategyStatus,
  RiskEvent,
  DrawdownStatus,
  LossStreakStatus,
  ThrottleState,
  ModeHistory,
  RiskCommitteeConfig,
} from '../types/governance';
import { createAgentLogger } from '../utils/logger';
import { generateId } from '../utils/helpers';

// =====================================================
// RISK COMMITTEE AUTOMATED LOGIC
// NOT an agent. HARDCODED rules that run constantly.
// Outranks everyone except CEO.
//
// These rules execute automatically.
// No discussion. No negotiation.
// Only CEO can override (with documentation).
// =====================================================

const logger = createAgentLogger('RISK_COMMITTEE');

export class RiskCommittee {
  private config: RiskCommitteeConfig;
  private currentMode: OperatingMode = OperatingMode.ACTIVE;
  private modeHistory: ModeHistory[] = [];
  private riskEvents: RiskEvent[] = [];
  private peakEquity: number;
  private modeEnteredAt: Date = new Date();

  constructor(initialEquity: number, config?: Partial<RiskCommitteeConfig>) {
    this.peakEquity = initialEquity;
    this.config = {
      // Loss streak thresholds
      defensiveLossStreak: 3,
      standDownLossStreak: 5,      // 5 in 10
      strategyPauseLossStreak: 3,

      // Drawdown thresholds
      alertDrawdown: 5,
      defensiveDrawdown: 10,
      standDownDrawdown: 15,
      emergencyDrawdown: 20,
      strategyKillDrawdown: 25,

      // Volatility thresholds (VIX)
      normalVix: 15,
      monitorVix: 20,
      elevatedVix: 25,
      standDownVix: 30,

      // Throttling
      loss3Multiplier: 0.5,
      loss4Multiplier: 0.25,
      defensiveMaxStrategies: 1,
      normalMaxStrategies: 2,

      // Time restrictions
      preNewsBlackoutMinutes: 15,
      endOfDayBufferMinutes: 30,

      ...config,
    };
  }

  // ==============================
  // CORE EVALUATION
  // ==============================

  /**
   * Main evaluation - runs on every trade event and periodically
   */
  evaluate(
    currentEquity: number,
    recentTrades: TradeRecord[],
    vixLevel: number = 15
  ): {
    mode: OperatingMode;
    throttle: ThrottleState;
    events: RiskEvent[];
    severity: RiskSeverity;
    strategyPauses: StrategyType[];
  } {
    const newEvents: RiskEvent[] = [];
    const strategyPauses: StrategyType[] = [];

    // Update peak equity
    if (currentEquity > this.peakEquity) {
      this.peakEquity = currentEquity;
    }

    // Calculate metrics
    const drawdown = this.calculateDrawdown(currentEquity);
    const lossStreak = this.calculateLossStreak(recentTrades);

    // ---- LOSS STREAK PROTOCOLS ----
    const lossStreakMode = this.evaluateLossStreak(lossStreak, newEvents);

    // ---- DRAWDOWN PROTOCOLS ----
    const drawdownMode = this.evaluateDrawdown(drawdown, newEvents);

    // ---- VOLATILITY PROTOCOLS ----
    const vixMode = this.evaluateVolatility(vixLevel, newEvents);

    // ---- STRATEGY-SPECIFIC PAUSES ----
    const pausedStrategies = this.evaluateStrategyStreaks(lossStreak, newEvents);
    strategyPauses.push(...pausedStrategies);

    // Determine most restrictive mode
    const modes = [lossStreakMode, drawdownMode, vixMode];
    let newMode = OperatingMode.ACTIVE;
    if (modes.includes(OperatingMode.STAND_DOWN)) {
      newMode = OperatingMode.STAND_DOWN;
    } else if (modes.includes(OperatingMode.DEFENSIVE)) {
      newMode = OperatingMode.DEFENSIVE;
    }

    // Log mode change
    if (newMode !== this.currentMode) {
      this.logModeChange(newMode, drawdown, lossStreak, vixLevel);
    }

    // Calculate throttle
    const throttle = this.calculateThrottle(lossStreak, newMode);

    // Determine severity
    const severity = this.determineSeverity(drawdown, lossStreak, vixLevel);

    // Store events
    this.riskEvents.push(...newEvents);

    return {
      mode: newMode,
      throttle,
      events: newEvents,
      severity,
      strategyPauses,
    };
  }

  // ==============================
  // LOSS STREAK PROTOCOLS
  // ==============================

  private evaluateLossStreak(
    streak: LossStreakStatus,
    events: RiskEvent[]
  ): OperatingMode {
    // 5 losses in 10 trades → STAND-DOWN
    if (streak.lossesInLast10 >= this.config.standDownLossStreak) {
      events.push(this.createEvent(
        RiskEventType.LOSS_STREAK,
        ViolationSeverity.CRITICAL,
        `${streak.lossesInLast10} losses in last 10 trades`,
        'STAND-DOWN MODE activated. System locked.'
      ));
      logger.error(`STAND-DOWN: ${streak.lossesInLast10} losses in last 10 trades`);
      return OperatingMode.STAND_DOWN;
    }

    // 3 consecutive losses → DEFENSIVE
    if (streak.overallStreak >= this.config.defensiveLossStreak) {
      events.push(this.createEvent(
        RiskEventType.LOSS_STREAK,
        ViolationSeverity.MAJOR,
        `${streak.overallStreak} consecutive losses`,
        'DEFENSIVE MODE activated. Position sizes cut 50%.'
      ));
      logger.warn(`DEFENSIVE: ${streak.overallStreak} consecutive losses`);
      return OperatingMode.DEFENSIVE;
    }

    return OperatingMode.ACTIVE;
  }

  // ==============================
  // DRAWDOWN PROTOCOLS
  // ==============================

  private evaluateDrawdown(
    drawdown: DrawdownStatus,
    events: RiskEvent[]
  ): OperatingMode {
    const pct = drawdown.currentPercent;

    // 20%+ → Emergency
    if (pct >= this.config.emergencyDrawdown) {
      events.push(this.createEvent(
        RiskEventType.DRAWDOWN,
        ViolationSeverity.CRITICAL,
        `Drawdown at ${pct.toFixed(1)}% - EMERGENCY`,
        'Emergency protocols. Full system review. CEO + Owner intervention required.'
      ));
      logger.error(`EMERGENCY DRAWDOWN: ${pct.toFixed(1)}%`);
      return OperatingMode.STAND_DOWN;
    }

    // 15%+ → STAND-DOWN
    if (pct >= this.config.standDownDrawdown) {
      events.push(this.createEvent(
        RiskEventType.DRAWDOWN,
        ViolationSeverity.CRITICAL,
        `Drawdown at ${pct.toFixed(1)}%`,
        'STAND-DOWN. Close all positions. 7-day cooling period.'
      ));
      logger.error(`STAND-DOWN DRAWDOWN: ${pct.toFixed(1)}%`);
      return OperatingMode.STAND_DOWN;
    }

    // 10%+ → DEFENSIVE
    if (pct >= this.config.defensiveDrawdown) {
      events.push(this.createEvent(
        RiskEventType.DRAWDOWN,
        ViolationSeverity.MAJOR,
        `Drawdown at ${pct.toFixed(1)}%`,
        'DEFENSIVE MODE. Reduce position sizes 50%. Limit to best strategy.'
      ));
      logger.warn(`DEFENSIVE DRAWDOWN: ${pct.toFixed(1)}%`);
      return OperatingMode.DEFENSIVE;
    }

    // 5%+ → Alert only
    if (pct >= this.config.alertDrawdown) {
      events.push(this.createEvent(
        RiskEventType.DRAWDOWN,
        ViolationSeverity.MINOR,
        `Drawdown at ${pct.toFixed(1)}% - monitoring`,
        'Alert CEO. Daily review required. No action yet.'
      ));
      logger.info(`DRAWDOWN ALERT: ${pct.toFixed(1)}%`);
    }

    return OperatingMode.ACTIVE;
  }

  // ==============================
  // VOLATILITY PROTOCOLS
  // ==============================

  private evaluateVolatility(
    vixLevel: number,
    events: RiskEvent[]
  ): OperatingMode {
    // VIX > 30 → Consider STAND-DOWN
    if (vixLevel > this.config.standDownVix) {
      events.push(this.createEvent(
        RiskEventType.VOLATILITY_SPIKE,
        ViolationSeverity.CRITICAL,
        `VIX at ${vixLevel}`,
        'Extreme volatility. Consider STAND-DOWN.'
      ));
      return OperatingMode.STAND_DOWN;
    }

    // VIX > 25 → DEFENSIVE
    if (vixLevel > this.config.elevatedVix) {
      events.push(this.createEvent(
        RiskEventType.VOLATILITY_SPIKE,
        ViolationSeverity.MAJOR,
        `VIX at ${vixLevel}`,
        'DEFENSIVE MODE. Pause LTF strategies. HTF only with confirmation.'
      ));
      return OperatingMode.DEFENSIVE;
    }

    // VIX > 20 → Monitor
    if (vixLevel > this.config.monitorVix) {
      events.push(this.createEvent(
        RiskEventType.VOLATILITY_SPIKE,
        ViolationSeverity.MINOR,
        `VIX at ${vixLevel}`,
        'Reduce LTF trading. Prefer HTF setups.'
      ));
    }

    return OperatingMode.ACTIVE;
  }

  // ==============================
  // STRATEGY-SPECIFIC PAUSES
  // ==============================

  private evaluateStrategyStreaks(
    streak: LossStreakStatus,
    events: RiskEvent[]
  ): StrategyType[] {
    const paused: StrategyType[] = [];

    for (const [strategy, count] of streak.strategyStreaks) {
      if (count >= this.config.strategyPauseLossStreak) {
        paused.push(strategy);
        events.push(this.createEvent(
          RiskEventType.STRATEGY_PAUSE,
          ViolationSeverity.MAJOR,
          `${strategy}: ${count} consecutive losses`,
          `Strategy ${strategy} PAUSED. Review required before restart.`
        ));
        logger.warn(`Strategy PAUSED: ${strategy} (${count} consecutive losses)`);
      }
    }

    return paused;
  }

  // ==============================
  // THROTTLING SYSTEM
  // ==============================

  /**
   * Position size throttling based on loss count
   * Loss #1-2: Normal (1.0x)
   * Loss #3: 50% size (0.5x)
   * Loss #4: 25% size (0.25x)
   * Loss #5: System locked (0x)
   */
  private calculateThrottle(
    streak: LossStreakStatus,
    mode: OperatingMode
  ): ThrottleState {
    let multiplier = 1.0;
    let maxStrategies = this.config.normalMaxStrategies;
    let maxOpenTrades = 3;
    let enhancedValidation = false;
    let reason = 'Normal operations';

    // Mode-based throttle
    if (mode === OperatingMode.STAND_DOWN) {
      return {
        positionSizeMultiplier: 0,
        maxStrategies: 0,
        maxOpenTrades: 0,
        enhancedValidation: true,
        reason: 'STAND-DOWN: All trading halted',
      };
    }

    if (mode === OperatingMode.DEFENSIVE) {
      multiplier = 0.5;
      maxStrategies = this.config.defensiveMaxStrategies;
      maxOpenTrades = 1;
      enhancedValidation = true;
      reason = 'DEFENSIVE: Reduced activity';
    }

    // Loss-based throttle (stacks with mode)
    if (streak.overallStreak >= 4) {
      multiplier *= this.config.loss4Multiplier;
      reason = `${streak.overallStreak} losses: Position size at 25%`;
    } else if (streak.overallStreak >= 3) {
      multiplier *= this.config.loss3Multiplier;
      reason = `${streak.overallStreak} losses: Position size at 50%`;
    }

    return {
      positionSizeMultiplier: multiplier,
      maxStrategies,
      maxOpenTrades,
      enhancedValidation,
      reason,
    };
  }

  // ==============================
  // TIME-BASED RESTRICTIONS
  // ==============================

  /**
   * Check if trading is allowed based on time restrictions
   */
  checkTimeRestrictions(): {
    allowed: boolean;
    reason: string;
  } {
    const now = new Date();
    const utcHour = now.getUTCHours();
    const utcDay = now.getUTCDay();

    // Weekend check (forex closed)
    if (utcDay === 6) {
      return { allowed: false, reason: 'Market closed (Saturday)' };
    }
    if (utcDay === 0 && utcHour < 22) {
      return { allowed: false, reason: 'Market closed (Sunday before 22:00 UTC)' };
    }
    if (utcDay === 5 && utcHour >= 22) {
      return { allowed: false, reason: 'Market closing (Friday after 22:00 UTC)' };
    }

    return { allowed: true, reason: 'Trading hours' };
  }

  /**
   * Check for pre-news blackout
   */
  checkNewsBlackout(newsTimestamp: Date): {
    inBlackout: boolean;
    minutesUntilClear: number;
  } {
    const now = Date.now();
    const newsTime = newsTimestamp.getTime();
    const blackoutStart = newsTime - this.config.preNewsBlackoutMinutes * 60 * 1000;
    const blackoutEnd = newsTime + this.config.preNewsBlackoutMinutes * 60 * 1000;

    if (now >= blackoutStart && now <= blackoutEnd) {
      const minutesRemaining = Math.ceil((blackoutEnd - now) / 60000);
      return { inBlackout: true, minutesUntilClear: minutesRemaining };
    }

    return { inBlackout: false, minutesUntilClear: 0 };
  }

  // ==============================
  // EXPOSURE LIMITS
  // ==============================

  /**
   * Check if total exposure is within limits
   */
  checkExposureLimits(
    openTrades: TradeRecord[],
    proposedRiskDollars: number,
    totalCapital: number
  ): { allowed: boolean; reason: string; currentExposure: number } {
    const currentRisk = openTrades.reduce(
      (sum, t) => sum + Math.abs(t.entryPrice - t.stopLoss) * 10000, // Simplified
      0
    );

    const maxExposure = this.currentMode === OperatingMode.DEFENSIVE
      ? totalCapital * 0.02  // 2% in defensive
      : totalCapital * 0.04; // 4% normal

    const totalExposure = currentRisk + proposedRiskDollars;

    if (totalExposure > maxExposure) {
      return {
        allowed: false,
        reason: `Total exposure $${totalExposure.toFixed(0)} exceeds max $${maxExposure.toFixed(0)}`,
        currentExposure: currentRisk,
      };
    }

    // Max 2 open trades check
    const maxOpen = this.currentMode === OperatingMode.DEFENSIVE ? 1 : 2;
    if (openTrades.length >= maxOpen) {
      return {
        allowed: false,
        reason: `Max ${maxOpen} open trades reached`,
        currentExposure: currentRisk,
      };
    }

    return { allowed: true, reason: 'Within limits', currentExposure: currentRisk };
  }

  // ==============================
  // CALCULATIONS
  // ==============================

  calculateDrawdown(currentEquity: number): DrawdownStatus {
    const ddPercent = this.peakEquity > 0
      ? ((this.peakEquity - currentEquity) / this.peakEquity) * 100
      : 0;

    let level: DrawdownStatus['level'] = 'NORMAL';
    if (ddPercent >= this.config.emergencyDrawdown) level = 'EMERGENCY';
    else if (ddPercent >= this.config.standDownDrawdown) level = 'CRITICAL';
    else if (ddPercent >= this.config.defensiveDrawdown) level = 'DANGER';
    else if (ddPercent >= this.config.alertDrawdown) level = 'WARNING';

    return {
      currentPercent: Math.max(0, ddPercent),
      peakEquity: this.peakEquity,
      currentEquity,
      level,
    };
  }

  calculateLossStreak(trades: TradeRecord[]): LossStreakStatus {
    const closedTrades = trades.filter(
      t => t.outcome === TradeOutcome.WIN ||
           t.outcome === TradeOutcome.LOSS ||
           t.outcome === TradeOutcome.BREAKEVEN
    );

    // Overall consecutive losses
    let overallStreak = 0;
    for (let i = closedTrades.length - 1; i >= 0; i--) {
      if (closedTrades[i].outcome === TradeOutcome.LOSS) {
        overallStreak++;
      } else {
        break;
      }
    }

    // Strategy-specific streaks
    const strategyStreaks = new Map<StrategyType, number>();
    const strategies = [...new Set(closedTrades.map(t => t.strategyType))];
    for (const strategy of strategies) {
      const stratTrades = closedTrades.filter(t => t.strategyType === strategy);
      let streak = 0;
      for (let i = stratTrades.length - 1; i >= 0; i--) {
        if (stratTrades[i].outcome === TradeOutcome.LOSS) {
          streak++;
        } else {
          break;
        }
      }
      strategyStreaks.set(strategy, streak);
    }

    // Last 10 outcomes
    const last10 = closedTrades.slice(-10).map(t => {
      if (t.outcome === TradeOutcome.WIN) return 'WIN' as const;
      if (t.outcome === TradeOutcome.LOSS) return 'LOSS' as const;
      return 'BREAKEVEN' as const;
    });
    const lossesInLast10 = last10.filter(o => o === 'LOSS').length;

    return {
      overallStreak,
      strategyStreaks,
      last10Outcomes: last10,
      lossesInLast10,
    };
  }

  // ==============================
  // HELPERS
  // ==============================

  private determineSeverity(
    drawdown: DrawdownStatus,
    streak: LossStreakStatus,
    vix: number
  ): RiskSeverity {
    if (
      drawdown.currentPercent >= this.config.standDownDrawdown ||
      streak.lossesInLast10 >= 5 ||
      vix > this.config.standDownVix
    ) {
      return RiskSeverity.CRITICAL;
    }

    if (
      drawdown.currentPercent >= this.config.alertDrawdown ||
      streak.overallStreak >= 2 ||
      vix > this.config.monitorVix
    ) {
      return RiskSeverity.ELEVATED;
    }

    return RiskSeverity.NORMAL;
  }

  private logModeChange(
    newMode: OperatingMode,
    drawdown: DrawdownStatus,
    streak: LossStreakStatus,
    vix: number
  ): void {
    const entry: ModeHistory = {
      timestamp: new Date(),
      fromMode: this.currentMode,
      toMode: newMode,
      reason: `DD:${drawdown.currentPercent.toFixed(1)}% Streak:${streak.overallStreak} VIX:${vix}`,
      keyMetrics: {
        drawdown: drawdown.currentPercent,
        winRate: 0, // Calculated externally
        lossStreak: streak.overallStreak,
        vix,
      },
      duration: Date.now() - this.modeEnteredAt.getTime(),
    };

    this.modeHistory.push(entry);
    this.currentMode = newMode;
    this.modeEnteredAt = new Date();

    logger.warn(
      `MODE CHANGE: ${entry.fromMode} → ${entry.toMode} | ${entry.reason}`
    );
  }

  private createEvent(
    type: RiskEventType,
    severity: ViolationSeverity,
    triggerValue: string,
    actionTaken: string
  ): RiskEvent {
    return {
      id: generateId(),
      timestamp: new Date(),
      eventType: type,
      severity,
      triggerValue,
      actionTaken,
    };
  }

  // ==============================
  // GETTERS
  // ==============================

  getCurrentMode(): OperatingMode {
    return this.currentMode;
  }

  getModeHistory(): ModeHistory[] {
    return [...this.modeHistory];
  }

  getRecentEvents(limit: number = 20): RiskEvent[] {
    return this.riskEvents.slice(-limit);
  }

  getConfig(): RiskCommitteeConfig {
    return { ...this.config };
  }

  setPeakEquity(peak: number): void {
    this.peakEquity = peak;
  }
}
