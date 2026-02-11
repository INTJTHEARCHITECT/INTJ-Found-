import { BaseAgent } from '../core/base-agent';
import {
  TradeRecord,
  DailyJournal,
  StrategyPerformance,
  MistakeRecord,
  StrategyType,
  StrategyGrade,
  TradeOutcome,
  Session,
} from '../types';
import { generateId, startOfDay, startOfWeek, formatCurrency, formatPercent } from '../utils/helpers';

// =====================================================
// AGENT 5: JOURNAL & MEMORY AGENT
// Logs everything, identifies patterns, feeds learning
// Institutional memory through perfect record-keeping
// =====================================================

export interface JournalInput {
  action: 'LOG_TRADE' | 'DAILY_SUMMARY' | 'WEEKLY_ANALYSIS' | 'LOG_MISTAKE' | 'GRADE_STRATEGIES';
  trade?: TradeRecord;
  trades?: TradeRecord[];
  mistake?: Omit<MistakeRecord, 'id'>;
  period?: { start: Date; end: Date };
}

export interface JournalOutput {
  action: string;
  tradeLogged?: TradeRecord;
  dailyJournal?: DailyJournal;
  weeklyAnalysis?: WeeklyAnalysis;
  strategyGrades?: StrategyPerformance[];
  mistakeLogged?: MistakeRecord;
  insights: string[];
}

export interface WeeklyAnalysis {
  period: { start: Date; end: Date };
  totalTrades: number;
  overallWinRate: number;
  totalPnL: number;
  bestStrategy: string;
  worstStrategy: string;
  mostCommonMistake: string;
  rulesMostViolated: string[];
  capitalAllocationSuggestion: string;
  strategyPerformance: StrategyPerformance[];
}

export class JournalAgent extends BaseAgent<JournalInput, JournalOutput> {
  constructor() {
    super('JOURNAL_MEMORY');
  }

  protected async process(input: JournalInput): Promise<JournalOutput> {
    switch (input.action) {
      case 'LOG_TRADE':
        return this.logTrade(input);
      case 'DAILY_SUMMARY':
        return this.generateDailySummary(input);
      case 'WEEKLY_ANALYSIS':
        return this.generateWeeklyAnalysis(input);
      case 'LOG_MISTAKE':
        return this.logMistake(input);
      case 'GRADE_STRATEGIES':
        return this.gradeStrategies(input);
      default:
        throw new Error(`Unknown journal action: ${input.action}`);
    }
  }

  private async logTrade(input: JournalInput): Promise<JournalOutput> {
    if (!input.trade) throw new Error('Trade record required for LOG_TRADE action');

    const trade = input.trade;
    this.logger.info(
      `Logging trade: ${trade.id} ${trade.asset} ${trade.direction} - ${trade.outcome}`
    );

    const insights: string[] = [];

    // Analyze trade quality
    if (!trade.rulesFollowed) {
      insights.push(`Rule violations detected: ${trade.rulesViolated.join(', ')}`);
    }

    if (trade.outcome === TradeOutcome.WIN && trade.actualRR && trade.actualRR > 3) {
      insights.push(`Excellent R:R achieved (${trade.actualRR}:1). Document this setup pattern.`);
    }

    if (trade.outcome === TradeOutcome.LOSS) {
      insights.push('Review: Was the setup valid? Was the loss due to execution or market conditions?');
    }

    return {
      action: 'LOG_TRADE',
      tradeLogged: trade,
      insights,
    };
  }

  private async generateDailySummary(input: JournalInput): Promise<JournalOutput> {
    const trades = input.trades || [];
    const today = startOfDay();

    const todaysTrades = trades.filter(
      t => t.timestamp >= today
    );

    const wins = todaysTrades.filter(t => t.outcome === TradeOutcome.WIN);
    const losses = todaysTrades.filter(t => t.outcome === TradeOutcome.LOSS);
    const breakevens = todaysTrades.filter(t => t.outcome === TradeOutcome.BREAKEVEN);

    const totalPnL = todaysTrades.reduce((sum, t) => sum + (t.pnlDollars || 0), 0);
    const rulesViolated = todaysTrades.flatMap(t => t.rulesViolated);
    const uniqueViolations = [...new Set(rulesViolated)];

    const insights: string[] = [];
    if (wins.length > losses.length) {
      insights.push('Positive day - more wins than losses. Maintain discipline.');
    } else if (losses.length > wins.length) {
      insights.push('Negative day - review setups for quality issues.');
    }
    if (uniqueViolations.length > 0) {
      insights.push(`Rule violations detected: ${uniqueViolations.join(', ')}. Address these.`);
    }

    const journal: DailyJournal = {
      date: today,
      sessionsReviewed: this.getSessionsFromTrades(todaysTrades),
      setupsIdentified: todaysTrades.length,
      tradesTaken: todaysTrades,
      tradesAvoided: [], // Would come from stand-down logs
      rulesFollowed: todaysTrades.filter(t => t.rulesFollowed).map(t => t.strategyType),
      rulesViolated: uniqueViolations,
      emotionalState: this.assessEmotionalState(todaysTrades),
      lessonsLearned: insights,
      tomorrowsFocus: this.generateFocusItems(todaysTrades),
      dailyPnL: totalPnL,
    };

    this.logger.info(
      `Daily summary: ${todaysTrades.length} trades, ${wins.length}W/${losses.length}L/${breakevens.length}BE, P&L: ${formatCurrency(totalPnL)}`
    );

    return {
      action: 'DAILY_SUMMARY',
      dailyJournal: journal,
      insights,
    };
  }

  private async generateWeeklyAnalysis(input: JournalInput): Promise<JournalOutput> {
    const trades = input.trades || [];
    const weekStart = input.period?.start || startOfWeek();
    const weekEnd = input.period?.end || new Date();

    const weekTrades = trades.filter(
      t => t.timestamp >= weekStart && t.timestamp <= weekEnd
    );

    const strategyPerformance = this.calculateStrategyPerformance(weekTrades, weekStart, weekEnd);
    const insights: string[] = [];

    // Overall metrics
    const totalWins = weekTrades.filter(t => t.outcome === TradeOutcome.WIN).length;
    const winRate = weekTrades.length > 0 ? totalWins / weekTrades.length : 0;
    const totalPnL = weekTrades.reduce((sum, t) => sum + (t.pnlDollars || 0), 0);

    // Find best/worst
    const sorted = [...strategyPerformance].sort((a, b) => b.totalPnL - a.totalPnL);
    const best = sorted[0]?.strategyType || 'None';
    const worst = sorted[sorted.length - 1]?.strategyType || 'None';

    // Identify most common mistake
    const allViolations = weekTrades.flatMap(t => t.rulesViolated);
    const violationCounts = this.countOccurrences(allViolations);
    const mostCommon = Object.entries(violationCounts).sort(([, a], [, b]) => b - a)[0];

    // Generate insights
    if (winRate < 0.4) {
      insights.push('Win rate below 40%. Review setup selection criteria and entry timing.');
    }
    if (winRate > 0.6) {
      insights.push('Strong win rate this week. Maintain current approach.');
    }
    if (totalPnL < 0) {
      insights.push(`Net loss of ${formatCurrency(Math.abs(totalPnL))}. Focus on capital preservation.`);
    }

    // Capital allocation suggestion
    const capitalSuggestion = this.generateCapitalSuggestion(strategyPerformance);

    const weeklyAnalysis: WeeklyAnalysis = {
      period: { start: weekStart, end: weekEnd },
      totalTrades: weekTrades.length,
      overallWinRate: winRate,
      totalPnL,
      bestStrategy: best,
      worstStrategy: worst,
      mostCommonMistake: mostCommon?.[0] || 'None',
      rulesMostViolated: Object.keys(violationCounts).slice(0, 3),
      capitalAllocationSuggestion: capitalSuggestion,
      strategyPerformance,
    };

    this.logger.info(
      `Weekly analysis: ${weekTrades.length} trades, WR: ${formatPercent(winRate)}, P&L: ${formatCurrency(totalPnL)}`
    );

    return {
      action: 'WEEKLY_ANALYSIS',
      weeklyAnalysis,
      insights,
    };
  }

  private async logMistake(input: JournalInput): Promise<JournalOutput> {
    if (!input.mistake) throw new Error('Mistake data required for LOG_MISTAKE action');

    const mistake: MistakeRecord = {
      ...input.mistake,
      id: generateId(),
    };

    this.logger.warn(`Mistake logged: ${mistake.ruleViolated} - Cost: ${formatCurrency(mistake.cost)}`);

    const insights = [
      `Rule violated: ${mistake.ruleViolated}`,
      `Cost: ${formatCurrency(mistake.cost)}`,
      `Corrective action: ${mistake.correctiveAction}`,
    ];

    if (mistake.isRecurring) {
      insights.push('⚠️ RECURRING PATTERN: This mistake has happened before. Immediate review required.');
    }

    return {
      action: 'LOG_MISTAKE',
      mistakeLogged: mistake,
      insights,
    };
  }

  private async gradeStrategies(input: JournalInput): Promise<JournalOutput> {
    const trades = input.trades || [];
    const period = input.period || { start: startOfWeek(), end: new Date() };

    const performance = this.calculateStrategyPerformance(trades, period.start, period.end);

    const insights = performance.map(
      p => `${p.strategyType}: Grade ${p.grade} (WR: ${formatPercent(p.winRate)}, P&L: ${formatCurrency(p.totalPnL)})`
    );

    return {
      action: 'GRADE_STRATEGIES',
      strategyGrades: performance,
      insights,
    };
  }

  // ---- Helper Methods ----

  private calculateStrategyPerformance(
    trades: TradeRecord[],
    startDate: Date,
    endDate: Date
  ): StrategyPerformance[] {
    const strategies: StrategyType[] = Object.values(StrategyType).filter(
      s => s !== StrategyType.BOND_PORTFOLIO
    );

    const results: StrategyPerformance[] = [];

    for (const strategy of strategies) {
      const stratTrades = trades.filter(t => t.strategyType === strategy);
      if (stratTrades.length === 0) continue;

      const wins = stratTrades.filter(t => t.outcome === TradeOutcome.WIN).length;
      const losses = stratTrades.filter(t => t.outcome === TradeOutcome.LOSS).length;
      const breakevens = stratTrades.filter(t => t.outcome === TradeOutcome.BREAKEVEN).length;
      const winRate = stratTrades.length > 0 ? wins / stratTrades.length : 0;
      const avgRR =
        stratTrades.reduce((sum, t) => sum + (t.actualRR || 0), 0) / stratTrades.length || 0;
      const totalPnL = stratTrades.reduce((sum, t) => sum + (t.pnlDollars || 0), 0);

      results.push({
        strategyType: strategy,
        totalTrades: stratTrades.length,
        wins,
        losses,
        breakevens,
        winRate,
        avgRR,
        totalPnL,
        bestSetup: this.findBestSetup(stratTrades),
        worstSetup: this.findWorstSetup(stratTrades),
        grade: this.calculateGrade(winRate, avgRR, totalPnL, stratTrades.length),
        period: 'WEEKLY' as const,
        startDate,
        endDate,
      });
    }

    return results;
  }

  private calculateGrade(
    winRate: number,
    avgRR: number,
    totalPnL: number,
    totalTrades: number
  ): StrategyGrade {
    let score = 0;

    // Win rate scoring (0-4)
    if (winRate >= 0.6) score += 4;
    else if (winRate >= 0.5) score += 3;
    else if (winRate >= 0.4) score += 2;
    else if (winRate >= 0.3) score += 1;

    // Average R:R scoring (0-3)
    if (avgRR >= 3) score += 3;
    else if (avgRR >= 2) score += 2;
    else if (avgRR >= 1.5) score += 1;

    // Profitability scoring (0-3)
    if (totalPnL > 0) score += 2;
    if (totalPnL > 500) score += 1;

    // Sample size bonus
    if (totalTrades >= 10) score += 1;

    if (score >= 9) return StrategyGrade.A;
    if (score >= 7) return StrategyGrade.B;
    if (score >= 5) return StrategyGrade.C;
    if (score >= 3) return StrategyGrade.D;
    return StrategyGrade.F;
  }

  private findBestSetup(trades: TradeRecord[]): string {
    const best = trades.reduce(
      (max, t) => ((t.pnlDollars || 0) > (max.pnlDollars || 0) ? t : max),
      trades[0]
    );
    return best ? `${best.asset} ${best.direction} on ${best.timestamp.toISOString().split('T')[0]}` : 'None';
  }

  private findWorstSetup(trades: TradeRecord[]): string {
    const worst = trades.reduce(
      (min, t) => ((t.pnlDollars || 0) < (min.pnlDollars || 0) ? t : min),
      trades[0]
    );
    return worst ? `${worst.asset} ${worst.direction} on ${worst.timestamp.toISOString().split('T')[0]}` : 'None';
  }

  private getSessionsFromTrades(trades: TradeRecord[]): Session[] {
    return [...new Set(trades.map(t => t.session))];
  }

  private assessEmotionalState(trades: TradeRecord[]): string {
    const violations = trades.flatMap(t => t.rulesViolated);
    if (violations.length === 0 && trades.length > 0) return 'Disciplined - Rules followed';
    if (violations.length > 2) return 'Undisciplined - Multiple rule violations';
    if (trades.filter(t => t.outcome === TradeOutcome.LOSS).length > 2)
      return 'Potentially tilted - Multiple consecutive losses';
    return 'Neutral';
  }

  private generateFocusItems(trades: TradeRecord[]): string[] {
    const items: string[] = [];
    const violations = trades.flatMap(t => t.rulesViolated);

    if (violations.length > 0) {
      items.push(`Address rule violations: ${[...new Set(violations)].join(', ')}`);
    }
    items.push('Wait for clear HTF bias before taking setups');
    items.push('Focus on A+ setups only');

    return items;
  }

  private generateCapitalSuggestion(performance: StrategyPerformance[]): string {
    const profitable = performance.filter(p => p.totalPnL > 0);
    const unprofitable = performance.filter(p => p.totalPnL < 0);

    if (profitable.length === 0) {
      return 'All strategies unprofitable this period. Reduce position sizes and review playbook.';
    }

    const suggestions: string[] = [];
    for (const p of profitable) {
      if (p.grade === StrategyGrade.A || p.grade === StrategyGrade.B) {
        suggestions.push(`Increase allocation to ${p.strategyType} (Grade ${p.grade})`);
      }
    }
    for (const p of unprofitable) {
      if (p.grade === StrategyGrade.F) {
        suggestions.push(`Suspend ${p.strategyType} (Grade F) until reviewed`);
      } else {
        suggestions.push(`Reduce allocation to ${p.strategyType} (Grade ${p.grade})`);
      }
    }

    return suggestions.join('. ') || 'Maintain current allocation.';
  }

  private countOccurrences(arr: string[]): Record<string, number> {
    return arr.reduce(
      (acc, item) => {
        acc[item] = (acc[item] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>
    );
  }
}
