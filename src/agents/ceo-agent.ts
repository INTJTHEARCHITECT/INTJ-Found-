import { BaseAgent } from '../core/base-agent';
import {
  StrategyType,
  StrategyGrade,
  TradeRecord,
  TradeOutcome,
} from '../types';
import {
  OperatingMode,
  RiskSeverity,
  StrategyStatus,
  CEODashboard,
  CEODecision,
  StrategyAllocation,
  PausedStrategy,
  CapitalAllocation,
  StrategyChange,
  CapitalChange,
  StrategyMetrics,
  DrawdownStatus,
  LossStreakStatus,
} from '../types/governance';
import { generateId, formatCurrency } from '../utils/helpers';

// =====================================================
// CEO GOVERNANCE AGENT
// Chief Executive of the trading operation
// Governs operating mode, strategy enablement,
// capital deployment, and system-wide kill switches
//
// AUTHORITY: Outranks ALL other agents
// Answers ONLY to the owner
// =====================================================

export interface CEOInput {
  action: 'DAILY_REVIEW' | 'MODE_CHECK' | 'WEEKLY_REVIEW' | 'MONTHLY_REVIEW' | 'EMERGENCY';
  strategyMetrics: StrategyMetrics[];
  drawdown: DrawdownStatus;
  lossStreak: LossStreakStatus;
  vixLevel: number;
  totalCapital: number;
  currentMode: OperatingMode;
  recentTrades: TradeRecord[];
  ruleViolations: number;
}

export class CEOAgent extends BaseAgent<CEOInput, CEODecision> {
  constructor() {
    super('CEO_GOVERNANCE');
  }

  protected async process(input: CEOInput): Promise<CEODecision> {
    this.logger.info(`CEO ${input.action} review initiated`);

    // Step 1: Determine operating mode
    const newMode = this.determineOperatingMode(input);

    // Step 2: Grade and manage strategies
    const strategyChanges = this.manageStrategies(input, newMode);

    // Step 3: Allocate capital
    const capitalChanges = this.allocateCapital(input, newMode, strategyChanges);

    // Step 4: Risk adjustments
    const riskAdjustments = this.determineRiskAdjustments(input, newMode);

    const decision: CEODecision = {
      timestamp: new Date(),
      previousMode: input.currentMode,
      newMode,
      reason: this.buildModeReason(input, newMode),
      strategyChanges,
      capitalChanges,
      riskAdjustments,
    };

    if (newMode !== input.currentMode) {
      this.logger.warn(
        `MODE CHANGE: ${input.currentMode} → ${newMode}. ` +
        `Reason: ${decision.reason}`
      );
    }

    this.logger.info(
      `CEO decision: Mode=${newMode}, ${strategyChanges.length} strategy changes, ` +
      `${capitalChanges.length} capital changes`
    );

    return decision;
  }

  /**
   * Core operating mode determination
   */
  private determineOperatingMode(input: CEOInput): OperatingMode {
    // STAND DOWN checks (highest priority)
    if (input.drawdown.currentPercent > 15) {
      return OperatingMode.STAND_DOWN;
    }
    if (input.lossStreak.lossesInLast10 >= 5) {
      return OperatingMode.STAND_DOWN;
    }
    if (input.ruleViolations > 0) {
      // Major rule violations trigger stand-down
      return OperatingMode.STAND_DOWN;
    }

    // DEFENSIVE checks
    if (input.drawdown.currentPercent >= 10) {
      return OperatingMode.DEFENSIVE;
    }
    if (input.lossStreak.overallStreak >= 3) {
      return OperatingMode.DEFENSIVE;
    }
    if (this.calculateRollingWinRate(input.recentTrades, 20) < 0.40) {
      return OperatingMode.DEFENSIVE;
    }
    if (input.vixLevel > 25) {
      return OperatingMode.DEFENSIVE;
    }

    // ACTIVE mode (all clear)
    return OperatingMode.ACTIVE;
  }

  /**
   * Strategy management - enable, pause, kill
   */
  private manageStrategies(
    input: CEOInput,
    mode: OperatingMode
  ): StrategyChange[] {
    const changes: StrategyChange[] = [];

    for (const metrics of input.strategyMetrics) {
      const currentStatus = metrics.status;
      let newStatus = currentStatus;
      let newAllocation = metrics.currentAllocationPercent;

      // Mode-based restrictions
      if (mode === OperatingMode.STAND_DOWN) {
        newStatus = StrategyStatus.PAUSED;
        newAllocation = 0;
      } else if (mode === OperatingMode.DEFENSIVE) {
        // Only keep the best-graded strategy active
        const bestStrategy = this.findBestStrategy(input.strategyMetrics);
        if (metrics.strategyType !== bestStrategy?.strategyType) {
          newStatus = StrategyStatus.PAUSED;
          newAllocation = 0;
        } else {
          newAllocation = Math.min(newAllocation, 50); // Cap at 50% in defensive
        }
      } else {
        // ACTIVE mode - grade-based management
        newStatus = this.getStatusFromGrade(metrics.grade, currentStatus);
        newAllocation = this.getAllocationFromGrade(metrics.grade);
      }

      // Strategy-specific loss streak check
      if (metrics.consecutiveLosses >= 3 && newStatus !== StrategyStatus.PAUSED) {
        newStatus = StrategyStatus.PAUSED;
        newAllocation = 0;
      }

      // Strategy kill check - Grade F or extreme drawdown
      if (metrics.grade === StrategyGrade.F && metrics.totalTrades >= 20) {
        newStatus = StrategyStatus.KILLED;
        newAllocation = 0;
      }

      if (newStatus !== currentStatus || newAllocation !== metrics.currentAllocationPercent) {
        changes.push({
          strategyType: metrics.strategyType,
          previousStatus: currentStatus,
          newStatus,
          previousAllocation: metrics.currentAllocationPercent,
          newAllocation,
          reason: this.getChangeReason(currentStatus, newStatus, metrics, mode),
        });
      }
    }

    return changes;
  }

  /**
   * Capital allocation across buckets
   */
  private allocateCapital(
    input: CEOInput,
    mode: OperatingMode,
    _strategyChanges: StrategyChange[]
  ): CapitalChange[] {
    const changes: CapitalChange[] = [];

    let activePct: number;
    let bondPct: number;
    let cashPct: number;

    switch (mode) {
      case OperatingMode.ACTIVE:
        activePct = 70;
        bondPct = 20;
        cashPct = 10;
        break;
      case OperatingMode.DEFENSIVE:
        activePct = 50;
        bondPct = 25;
        cashPct = 25;
        break;
      case OperatingMode.STAND_DOWN:
        activePct = 0;
        bondPct = 30;
        cashPct = 70;
        break;
    }

    // Only log changes if they differ from expected
    changes.push({
      bucket: 'ACTIVE_TRADING',
      previousPercent: 0, // Will be filled by orchestrator
      newPercent: activePct,
      reason: `${mode} mode allocation`,
    });
    changes.push({
      bucket: 'BOND_PORTFOLIO',
      previousPercent: 0,
      newPercent: bondPct,
      reason: `${mode} mode allocation`,
    });
    changes.push({
      bucket: 'CASH_RESERVES',
      previousPercent: 0,
      newPercent: cashPct,
      reason: `${mode} mode allocation`,
    });

    return changes;
  }

  /**
   * Risk adjustments based on current conditions
   */
  private determineRiskAdjustments(
    input: CEOInput,
    mode: OperatingMode
  ): string[] {
    const adjustments: string[] = [];

    if (mode === OperatingMode.DEFENSIVE) {
      adjustments.push('Position sizes cut 50%');
      adjustments.push('Maximum 1 active strategy');
      adjustments.push('Enhanced validation required');
      adjustments.push('Daily performance review mandatory');
    }

    if (mode === OperatingMode.STAND_DOWN) {
      adjustments.push('ALL trading halted');
      adjustments.push('Exit existing positions');
      adjustments.push('System locked - manual restart required');
      adjustments.push('7-day cooling period before restart');
    }

    if (input.vixLevel > 20) {
      adjustments.push(`Elevated VIX (${input.vixLevel}) - reduce LTF trading`);
    }

    if (input.drawdown.currentPercent > 5) {
      adjustments.push(`Drawdown at ${input.drawdown.currentPercent.toFixed(1)}% - no size increases`);
    }

    return adjustments;
  }

  // ---- Helper Methods ----

  private calculateRollingWinRate(trades: TradeRecord[], window: number): number {
    const recent = trades.slice(-window);
    if (recent.length === 0) return 0;
    const wins = recent.filter(t => t.outcome === TradeOutcome.WIN).length;
    return wins / recent.length;
  }

  private findBestStrategy(metrics: StrategyMetrics[]): StrategyMetrics | undefined {
    const gradeOrder = { A: 5, B: 4, C: 3, D: 2, F: 1 };
    return [...metrics]
      .filter(m => m.status !== StrategyStatus.KILLED && m.status !== StrategyStatus.PAUSED)
      .sort((a, b) => (gradeOrder[b.grade] || 0) - (gradeOrder[a.grade] || 0))[0];
  }

  private getStatusFromGrade(grade: StrategyGrade, current: StrategyStatus): StrategyStatus {
    if (current === StrategyStatus.KILLED) return StrategyStatus.KILLED;
    if (current === StrategyStatus.PROBATION && grade !== StrategyGrade.F) return StrategyStatus.PROBATION;

    switch (grade) {
      case StrategyGrade.A:
      case StrategyGrade.B:
        return StrategyStatus.ACTIVE;
      case StrategyGrade.C:
        return StrategyStatus.REDUCED;
      case StrategyGrade.D:
        return StrategyStatus.PROBATION;
      case StrategyGrade.F:
        return StrategyStatus.PAUSED;
    }
  }

  private getAllocationFromGrade(grade: StrategyGrade): number {
    switch (grade) {
      case StrategyGrade.A: return 40;
      case StrategyGrade.B: return 30;
      case StrategyGrade.C: return 15;
      case StrategyGrade.D: return 5;
      case StrategyGrade.F: return 0;
    }
  }

  private getChangeReason(
    prev: StrategyStatus,
    next: StrategyStatus,
    metrics: StrategyMetrics,
    mode: OperatingMode
  ): string {
    if (mode === OperatingMode.STAND_DOWN) return 'System in STAND-DOWN mode';
    if (mode === OperatingMode.DEFENSIVE && next === StrategyStatus.PAUSED) {
      return 'DEFENSIVE mode - only best strategy active';
    }
    if (metrics.consecutiveLosses >= 3) return `${metrics.consecutiveLosses} consecutive losses`;
    if (metrics.grade === StrategyGrade.F) return 'Grade F - strategy paused';
    return `Grade ${metrics.grade} - allocation adjusted`;
  }

  private buildModeReason(input: CEOInput, mode: OperatingMode): string {
    if (mode === OperatingMode.STAND_DOWN) {
      const reasons: string[] = [];
      if (input.drawdown.currentPercent > 15) reasons.push(`Drawdown ${input.drawdown.currentPercent.toFixed(1)}%`);
      if (input.lossStreak.lossesInLast10 >= 5) reasons.push('5+ losses in last 10 trades');
      if (input.ruleViolations > 0) reasons.push('Major rule violations');
      return `STAND-DOWN: ${reasons.join(', ')}`;
    }

    if (mode === OperatingMode.DEFENSIVE) {
      const reasons: string[] = [];
      if (input.drawdown.currentPercent >= 10) reasons.push(`Drawdown ${input.drawdown.currentPercent.toFixed(1)}%`);
      if (input.lossStreak.overallStreak >= 3) reasons.push(`${input.lossStreak.overallStreak} consecutive losses`);
      if (input.vixLevel > 25) reasons.push(`VIX at ${input.vixLevel}`);
      return `DEFENSIVE: ${reasons.join(', ')}`;
    }

    return 'All conditions normal - ACTIVE mode';
  }

  /**
   * Build CEO Dashboard for Notion
   */
  buildDashboard(input: CEOInput, decision: CEODecision): CEODashboard {
    const enabledStrategies = input.strategyMetrics
      .filter(m => {
        const change = decision.strategyChanges.find(c => c.strategyType === m.strategyType);
        const status = change ? change.newStatus : m.status;
        return status === StrategyStatus.ACTIVE || status === StrategyStatus.REDUCED;
      })
      .map(m => {
        const change = decision.strategyChanges.find(c => c.strategyType === m.strategyType);
        return {
          strategyType: m.strategyType,
          grade: m.grade,
          allocationPercent: change ? change.newAllocation : m.currentAllocationPercent,
          status: change ? change.newStatus : m.status,
          maxRiskPerTrade: decision.newMode === OperatingMode.DEFENSIVE ? 1 : 2,
          positionSizeMultiplier: decision.newMode === OperatingMode.DEFENSIVE ? 0.5 : 1,
        };
      });

    const pausedStrategies = input.strategyMetrics
      .filter(m => {
        const change = decision.strategyChanges.find(c => c.strategyType === m.strategyType);
        const status = change ? change.newStatus : m.status;
        return status === StrategyStatus.PAUSED || status === StrategyStatus.KILLED;
      })
      .map(m => ({
        strategyType: m.strategyType,
        reason: decision.strategyChanges.find(c => c.strategyType === m.strategyType)?.reason || 'Performance',
        pausedDate: new Date(),
        reviewDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      }));

    const activePct = decision.capitalChanges.find(c => c.bucket === 'ACTIVE_TRADING')?.newPercent || 70;
    const bondPct = decision.capitalChanges.find(c => c.bucket === 'BOND_PORTFOLIO')?.newPercent || 20;
    const cashPct = decision.capitalChanges.find(c => c.bucket === 'CASH_RESERVES')?.newPercent || 10;

    return {
      date: new Date(),
      operatingMode: decision.newMode,
      enabledStrategies,
      pausedStrategies,
      totalDrawdownPercent: input.drawdown.currentPercent,
      winRateRolling20: this.calculateRollingWinRate(input.recentTrades, 20),
      currentLossStreak: input.lossStreak.overallStreak,
      riskStatus: this.getRiskSeverity(input),
      vixLevel: input.vixLevel,
      capitalAllocation: {
        totalCapital: input.totalCapital,
        activeTradingPercent: activePct,
        activeTradingDollars: input.totalCapital * (activePct / 100),
        bondPortfolioPercent: bondPct,
        bondPortfolioDollars: input.totalCapital * (bondPct / 100),
        cashReservesPercent: cashPct,
        cashReservesDollars: input.totalCapital * (cashPct / 100),
        strategyAllocations: enabledStrategies,
      },
      ceoNotes: decision.reason,
      nextReviewDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    };
  }

  private getRiskSeverity(input: CEOInput): RiskSeverity {
    if (input.drawdown.currentPercent > 10 || input.lossStreak.overallStreak >= 3) {
      return RiskSeverity.CRITICAL;
    }
    if (input.drawdown.currentPercent > 5 || input.lossStreak.overallStreak >= 2) {
      return RiskSeverity.ELEVATED;
    }
    return RiskSeverity.NORMAL;
  }
}
