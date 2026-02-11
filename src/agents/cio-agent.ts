import { BaseAgent } from '../core/base-agent';
import {
  StrategyType,
  StrategyGrade,
  TradeRecord,
  TradeOutcome,
} from '../types';
import {
  OperatingMode,
  StrategyStatus,
  StrategyMetrics,
  AllocationReport,
  PositionSizeUpdate,
  StrategyChange,
  CapitalAllocation,
} from '../types/governance';
import { formatCurrency, formatPercent } from '../utils/helpers';

// =====================================================
// CIO / STRATEGY ALLOCATION AGENT
// Decides which strategies get capital and how much
// Grades strategies based on performance
// Manages strategy lifecycle (probation → active → paused → killed)
//
// Reports to: CEO Agent
// =====================================================

export interface CIOInput {
  action: 'WEEKLY_REVIEW' | 'GRADE_STRATEGIES' | 'REBALANCE' | 'MONTHLY_REVIEW';
  allTrades: TradeRecord[];
  currentMetrics: StrategyMetrics[];
  totalCapital: number;
  operatingMode: OperatingMode;
  maxActiveStrategies: number;
}

export class CIOAgent extends BaseAgent<CIOInput, AllocationReport> {
  constructor() {
    super('CIO_ALLOCATION');
  }

  protected async process(input: CIOInput): Promise<AllocationReport> {
    this.logger.info(`CIO ${input.action} initiated`);

    // Step 1: Calculate fresh strategy metrics
    const updatedMetrics = this.calculateMetrics(input.allTrades, input.currentMetrics);

    // Step 2: Grade each strategy
    const gradedMetrics = updatedMetrics.map(m => ({
      ...m,
      grade: this.gradeStrategy(m),
    }));

    // Step 3: Determine allocations
    const changes = this.determineAllocations(gradedMetrics, input);

    // Step 4: Calculate position sizes
    const positionUpdates = this.calculatePositionSizes(
      gradedMetrics,
      changes,
      input.totalCapital,
      input.operatingMode
    );

    // Step 5: Build allocation
    const allocation = this.buildAllocation(gradedMetrics, changes, input.totalCapital, input.operatingMode);

    const report: AllocationReport = {
      date: new Date(),
      strategyGrades: gradedMetrics,
      capitalAllocation: allocation,
      changes,
      positionSizeUpdates: positionUpdates,
      cioNotes: this.buildNotes(gradedMetrics, changes, input),
      nextReviewDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    };

    this.logger.info(
      `CIO report: ${gradedMetrics.length} strategies graded, ${changes.length} changes`
    );

    return report;
  }

  /**
   * Calculate strategy metrics from trade history
   */
  private calculateMetrics(
    allTrades: TradeRecord[],
    currentMetrics: StrategyMetrics[]
  ): StrategyMetrics[] {
    const strategies = new Set(allTrades.map(t => t.strategyType));

    return [...strategies]
      .filter(s => s !== StrategyType.BOND_PORTFOLIO)
      .map(strategyType => {
        const trades = allTrades.filter(t => t.strategyType === strategyType);
        const closedTrades = trades.filter(t =>
          t.outcome === TradeOutcome.WIN ||
          t.outcome === TradeOutcome.LOSS ||
          t.outcome === TradeOutcome.BREAKEVEN
        );

        const existing = currentMetrics.find(m => m.strategyType === strategyType);

        // Win rates
        const wins = closedTrades.filter(t => t.outcome === TradeOutcome.WIN).length;
        const winRateAllTime = closedTrades.length > 0 ? wins / closedTrades.length : 0;
        const last20 = closedTrades.slice(-20);
        const last20Wins = last20.filter(t => t.outcome === TradeOutcome.WIN).length;
        const winRateLast20 = last20.length > 0 ? last20Wins / last20.length : 0;

        // R-multiple
        const rMultiples = closedTrades
          .filter(t => t.actualRR !== undefined)
          .map(t => t.actualRR || 0);
        const avgRMultiple = rMultiples.length > 0
          ? rMultiples.reduce((a, b) => a + b, 0) / rMultiples.length
          : 0;

        // Profit factor
        const grossProfit = closedTrades
          .filter(t => (t.pnlDollars || 0) > 0)
          .reduce((sum, t) => sum + (t.pnlDollars || 0), 0);
        const grossLoss = Math.abs(
          closedTrades
            .filter(t => (t.pnlDollars || 0) < 0)
            .reduce((sum, t) => sum + (t.pnlDollars || 0), 0)
        );
        const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;

        // Rule adherence
        const rulesFollowed = closedTrades.filter(t => t.rulesFollowed).length;
        const ruleAdherence = closedTrades.length > 0 ? rulesFollowed / closedTrades.length : 1;

        // Consecutive losses
        let consecutiveLosses = 0;
        for (let i = closedTrades.length - 1; i >= 0; i--) {
          if (closedTrades[i].outcome === TradeOutcome.LOSS) {
            consecutiveLosses++;
          } else {
            break;
          }
        }

        // Max drawdown (simplified)
        let peak = 0;
        let maxDD = 0;
        let running = 0;
        for (const t of closedTrades) {
          running += t.pnlDollars || 0;
          if (running > peak) peak = running;
          const dd = peak > 0 ? ((peak - running) / peak) * 100 : 0;
          if (dd > maxDD) maxDD = dd;
        }

        return {
          strategyType,
          winRateAllTime,
          winRateLast20,
          avgRMultiple,
          maxDrawdownPercent: maxDD,
          totalTrades: closedTrades.length,
          profitFactor,
          ruleAdherencePercent: ruleAdherence * 100,
          currentAllocationPercent: existing?.currentAllocationPercent || 0,
          positionSizePerTrade: existing?.positionSizePerTrade || 0,
          status: existing?.status || StrategyStatus.PROBATION,
          grade: existing?.grade || StrategyGrade.C,
          lastGradeDate: new Date(),
          graduationDate: existing?.graduationDate,
          consecutiveLosses,
        };
      });
  }

  /**
   * Grade a strategy based on performance metrics
   */
  private gradeStrategy(metrics: StrategyMetrics): StrategyGrade {
    if (metrics.totalTrades < 20) {
      // Not enough data for definitive grade, use conservative estimate
      if (metrics.winRateLast20 >= 0.7) return StrategyGrade.B;
      if (metrics.winRateLast20 >= 0.5) return StrategyGrade.C;
      return StrategyGrade.D;
    }

    // Scoring system
    let score = 0;

    // Win rate (50% weight)
    if (metrics.winRateLast20 >= 0.9) score += 50;
    else if (metrics.winRateLast20 >= 0.8) score += 45;
    else if (metrics.winRateLast20 >= 0.7) score += 40;
    else if (metrics.winRateLast20 >= 0.6) score += 30;
    else if (metrics.winRateLast20 >= 0.5) score += 20;
    else score += 10;

    // R-multiple (30% weight)
    if (metrics.avgRMultiple > 3.0) score += 30;
    else if (metrics.avgRMultiple >= 2.0) score += 25;
    else if (metrics.avgRMultiple >= 1.5) score += 20;
    else if (metrics.avgRMultiple >= 1.0) score += 15;
    else score += 5;

    // Rule adherence (20% weight)
    if (metrics.ruleAdherencePercent >= 100) score += 20;
    else if (metrics.ruleAdherencePercent >= 95) score += 15;
    else if (metrics.ruleAdherencePercent >= 90) score += 10;
    else score += 0;

    if (score >= 90) return StrategyGrade.A;
    if (score >= 70) return StrategyGrade.B;
    if (score >= 50) return StrategyGrade.C;
    if (score >= 40) return StrategyGrade.D;
    return StrategyGrade.F;
  }

  /**
   * Determine allocation changes based on grades
   */
  private determineAllocations(
    metrics: StrategyMetrics[],
    input: CIOInput
  ): StrategyChange[] {
    const changes: StrategyChange[] = [];

    for (const m of metrics) {
      let newStatus = m.status;
      let newAllocation = m.currentAllocationPercent;

      // Determine new status based on grade
      if (m.status === StrategyStatus.KILLED) {
        continue; // Dead strategies stay dead
      }

      if (m.status === StrategyStatus.PROBATION) {
        if (m.totalTrades >= 20) {
          if (m.grade === StrategyGrade.A || m.grade === StrategyGrade.B) {
            newStatus = StrategyStatus.ACTIVE;
            this.logger.info(`Strategy ${m.strategyType} GRADUATED from probation with Grade ${m.grade}`);
          } else if (m.grade === StrategyGrade.F) {
            newStatus = StrategyStatus.PAUSED;
          }
        }
        newAllocation = 5; // Probation always 5%
      } else {
        // Active strategies - grade-based allocation
        switch (m.grade) {
          case StrategyGrade.A: newAllocation = 40; newStatus = StrategyStatus.ACTIVE; break;
          case StrategyGrade.B: newAllocation = 30; newStatus = StrategyStatus.ACTIVE; break;
          case StrategyGrade.C: newAllocation = 15; newStatus = StrategyStatus.REDUCED; break;
          case StrategyGrade.D: newAllocation = 5; newStatus = StrategyStatus.PROBATION; break;
          case StrategyGrade.F: newAllocation = 0; newStatus = StrategyStatus.PAUSED; break;
        }
      }

      // Check consecutive losses
      if (m.consecutiveLosses >= 3) {
        newStatus = StrategyStatus.PAUSED;
        newAllocation = 0;
      }

      // Kill check
      if (m.grade === StrategyGrade.F && m.totalTrades >= 40) {
        newStatus = StrategyStatus.KILLED;
        newAllocation = 0;
      }

      if (newStatus !== m.status || newAllocation !== m.currentAllocationPercent) {
        changes.push({
          strategyType: m.strategyType,
          previousStatus: m.status,
          newStatus,
          previousAllocation: m.currentAllocationPercent,
          newAllocation,
          reason: `Grade ${m.grade}: ${this.getReasonText(m, newStatus)}`,
        });
      }
    }

    return changes;
  }

  /**
   * Calculate position sizes based on allocations
   */
  private calculatePositionSizes(
    metrics: StrategyMetrics[],
    changes: StrategyChange[],
    totalCapital: number,
    mode: OperatingMode
  ): PositionSizeUpdate[] {
    const updates: PositionSizeUpdate[] = [];
    const modeMultiplier = mode === OperatingMode.DEFENSIVE ? 0.5 : 1;
    const activeTradingCapital = totalCapital * (mode === OperatingMode.DEFENSIVE ? 0.5 : 0.7);

    for (const m of metrics) {
      const change = changes.find(c => c.strategyType === m.strategyType);
      const allocation = change ? change.newAllocation : m.currentAllocationPercent;

      if (allocation === 0) continue;

      const strategyCapital = activeTradingCapital * (allocation / 100);
      const riskPerTrade = m.status === StrategyStatus.PROBATION ? 0.005 : 0.02;
      const maxLossPerTrade = strategyCapital * riskPerTrade * modeMultiplier;

      updates.push({
        strategyType: m.strategyType,
        previousSize: m.positionSizePerTrade,
        newSize: maxLossPerTrade,
        maxLossPerTrade,
        reason: `${allocation}% of active capital, ${mode} mode`,
      });
    }

    return updates;
  }

  /**
   * Build capital allocation summary
   */
  private buildAllocation(
    metrics: StrategyMetrics[],
    changes: StrategyChange[],
    totalCapital: number,
    mode: OperatingMode
  ): CapitalAllocation {
    const activePct = mode === OperatingMode.DEFENSIVE ? 50 : 70;
    const bondPct = mode === OperatingMode.DEFENSIVE ? 25 : 20;
    const cashPct = mode === OperatingMode.DEFENSIVE ? 25 : 10;

    const stratAllocations = metrics
      .filter(m => {
        const change = changes.find(c => c.strategyType === m.strategyType);
        const status = change ? change.newStatus : m.status;
        return status !== StrategyStatus.PAUSED && status !== StrategyStatus.KILLED;
      })
      .map(m => {
        const change = changes.find(c => c.strategyType === m.strategyType);
        return {
          strategyType: m.strategyType,
          grade: m.grade,
          allocationPercent: change ? change.newAllocation : m.currentAllocationPercent,
          status: change ? change.newStatus : m.status,
          maxRiskPerTrade: m.status === StrategyStatus.PROBATION ? 0.5 : 2,
          positionSizeMultiplier: mode === OperatingMode.DEFENSIVE ? 0.5 : 1,
        };
      });

    return {
      totalCapital,
      activeTradingPercent: activePct,
      activeTradingDollars: totalCapital * (activePct / 100),
      bondPortfolioPercent: bondPct,
      bondPortfolioDollars: totalCapital * (bondPct / 100),
      cashReservesPercent: cashPct,
      cashReservesDollars: totalCapital * (cashPct / 100),
      strategyAllocations: stratAllocations,
    };
  }

  private buildNotes(
    metrics: StrategyMetrics[],
    changes: StrategyChange[],
    input: CIOInput
  ): string {
    const parts: string[] = [];
    parts.push(`Mode: ${input.operatingMode}`);
    parts.push(`${metrics.length} strategies tracked, ${changes.length} changes this period`);

    const graduated = changes.filter(c => c.previousStatus === StrategyStatus.PROBATION && c.newStatus === StrategyStatus.ACTIVE);
    if (graduated.length > 0) {
      parts.push(`Graduated: ${graduated.map(c => c.strategyType).join(', ')}`);
    }

    const paused = changes.filter(c => c.newStatus === StrategyStatus.PAUSED);
    if (paused.length > 0) {
      parts.push(`Paused: ${paused.map(c => `${c.strategyType} (${c.reason})`).join(', ')}`);
    }

    return parts.join('. ');
  }

  private getReasonText(metrics: StrategyMetrics, newStatus: StrategyStatus): string {
    if (newStatus === StrategyStatus.KILLED) return 'Strategy killed due to sustained poor performance';
    if (newStatus === StrategyStatus.PAUSED && metrics.consecutiveLosses >= 3) return `${metrics.consecutiveLosses} consecutive losses`;
    if (newStatus === StrategyStatus.PAUSED) return 'Below minimum performance threshold';
    if (newStatus === StrategyStatus.ACTIVE) return 'Meeting performance targets';
    if (newStatus === StrategyStatus.REDUCED) return 'Reduced allocation due to moderate performance';
    if (newStatus === StrategyStatus.PROBATION) return 'Under evaluation';
    return '';
  }
}
