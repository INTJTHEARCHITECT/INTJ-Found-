import {
  SystemState,
  RiskLimits,
  TradeRecord,
  TradeOutcome,
  AccountType,
  LockReason,
} from '../types';
import { createAgentLogger } from '../utils/logger';
import { startOfDay, startOfWeek, formatCurrency } from '../utils/helpers';

// =====================================================
// RISK MANAGEMENT ENGINE
// Centralized state management for risk tracking
// Maintains system lock state, P&L tracking,
// and enforces hard limits
// =====================================================

const logger = createAgentLogger('RISK_ENGINE');

export class RiskEngine {
  private state: SystemState;
  private limits: RiskLimits;
  private allTrades: TradeRecord[] = [];

  constructor(limits: RiskLimits) {
    this.limits = limits;
    this.state = {
      isLocked: false,
      dailyPnL: 0,
      weeklyPnL: 0,
      openTrades: [],
      todaysTrades: [],
    };
  }

  /**
   * Record a completed trade and update state
   */
  recordTrade(trade: TradeRecord): void {
    this.allTrades.push(trade);

    if (trade.outcome !== TradeOutcome.OPEN) {
      // Update P&L
      const pnl = trade.pnlDollars || 0;
      this.state.dailyPnL += pnl;
      this.state.weeklyPnL += pnl;
      this.state.todaysTrades.push(trade);

      // Remove from open trades
      this.state.openTrades = this.state.openTrades.filter(t => t.id !== trade.id);

      logger.info(
        `Trade recorded: ${trade.id} ${trade.outcome} ${formatCurrency(pnl)}. ` +
        `Daily P&L: ${formatCurrency(this.state.dailyPnL)}`
      );

      // Check lock conditions
      this.checkAndApplyLocks(AccountType.PERSONAL);
    } else {
      // Add to open trades
      this.state.openTrades.push(trade);
      logger.info(`Open trade added: ${trade.id} ${trade.asset}`);
    }
  }

  /**
   * Check if the system should be locked and apply if needed
   */
  checkAndApplyLocks(accountType: AccountType): LockReason | null {
    // Check daily loss
    if (this.state.dailyPnL <= -this.limits.maxDailyLossDollars) {
      this.lockSystem(LockReason.DAILY_LOSS_LIMIT);
      return LockReason.DAILY_LOSS_LIMIT;
    }

    // Check weekly loss
    if (this.state.weeklyPnL <= -this.limits.maxWeeklyLossDollars) {
      this.lockSystem(LockReason.WEEKLY_LOSS_LIMIT);
      return LockReason.WEEKLY_LOSS_LIMIT;
    }

    // Check funded one-and-done
    if (accountType === AccountType.FUNDED && this.limits.fundedAccountOneAndDone) {
      const todaysLosses = this.state.todaysTrades.filter(
        t => t.outcome === TradeOutcome.LOSS
      );
      if (todaysLosses.length > 0) {
        this.lockSystem(LockReason.FUNDED_ONE_AND_DONE);
        return LockReason.FUNDED_ONE_AND_DONE;
      }
    }

    return null;
  }

  /**
   * Lock the system
   */
  lockSystem(reason: LockReason): void {
    this.state.isLocked = true;
    this.state.lockReason = reason;
    this.state.lockTimestamp = new Date();
    logger.error(`SYSTEM LOCKED: ${reason}`);
  }

  /**
   * Unlock the system (manual override)
   */
  unlockSystem(reason: string): void {
    logger.warn(`System unlocked by manual override: ${reason}`);
    this.state.isLocked = false;
    this.state.lockReason = undefined;
    this.state.lockTimestamp = undefined;
  }

  /**
   * Reset daily state (call at start of new day)
   */
  resetDaily(): void {
    this.state.dailyPnL = 0;
    this.state.todaysTrades = [];

    // Only unlock if locked due to daily reason
    if (
      this.state.lockReason === LockReason.DAILY_LOSS_LIMIT ||
      this.state.lockReason === LockReason.FUNDED_ONE_AND_DONE
    ) {
      this.state.isLocked = false;
      this.state.lockReason = undefined;
      this.state.lockTimestamp = undefined;
    }

    logger.info('Daily state reset');
  }

  /**
   * Reset weekly state (call at start of new week)
   */
  resetWeekly(): void {
    this.state.weeklyPnL = 0;

    if (this.state.lockReason === LockReason.WEEKLY_LOSS_LIMIT) {
      this.state.isLocked = false;
      this.state.lockReason = undefined;
      this.state.lockTimestamp = undefined;
    }

    logger.info('Weekly state reset');
  }

  /**
   * Check if a new trade can be opened
   */
  canOpenTrade(): { allowed: boolean; reason: string } {
    if (this.state.isLocked) {
      return { allowed: false, reason: `System locked: ${this.state.lockReason}` };
    }

    if (this.state.openTrades.length >= this.limits.maxOpenTrades) {
      return {
        allowed: false,
        reason: `Max open trades reached: ${this.state.openTrades.length}/${this.limits.maxOpenTrades}`,
      };
    }

    return { allowed: true, reason: 'OK' };
  }

  /**
   * Calculate maximum position size for given risk
   */
  getMaxPositionRisk(): number {
    const dailyRemaining = this.limits.maxDailyLossDollars + this.state.dailyPnL;
    const weeklyRemaining = this.limits.maxWeeklyLossDollars + this.state.weeklyPnL;
    return Math.max(0, Math.min(dailyRemaining, weeklyRemaining));
  }

  /**
   * Get summary of current risk state
   */
  getSummary(): RiskSummary {
    const dailyLoss = Math.abs(Math.min(0, this.state.dailyPnL));
    const weeklyLoss = Math.abs(Math.min(0, this.state.weeklyPnL));

    return {
      isLocked: this.state.isLocked,
      lockReason: this.state.lockReason || null,
      dailyPnL: this.state.dailyPnL,
      dailyLossUsed: dailyLoss,
      dailyLossRemaining: Math.max(0, this.limits.maxDailyLossDollars - dailyLoss),
      dailyLossPercent: (dailyLoss / this.limits.maxDailyLossDollars) * 100,
      weeklyPnL: this.state.weeklyPnL,
      weeklyLossUsed: weeklyLoss,
      weeklyLossRemaining: Math.max(0, this.limits.maxWeeklyLossDollars - weeklyLoss),
      weeklyLossPercent: (weeklyLoss / this.limits.maxWeeklyLossDollars) * 100,
      openTradeCount: this.state.openTrades.length,
      maxOpenTrades: this.limits.maxOpenTrades,
      todaysTradeCount: this.state.todaysTrades.length,
      todaysWins: this.state.todaysTrades.filter(t => t.outcome === TradeOutcome.WIN).length,
      todaysLosses: this.state.todaysTrades.filter(t => t.outcome === TradeOutcome.LOSS).length,
    };
  }

  getState(): SystemState {
    return { ...this.state };
  }

  getLimits(): RiskLimits {
    return { ...this.limits };
  }

  updateLimits(newLimits: Partial<RiskLimits>): void {
    this.limits = { ...this.limits, ...newLimits };
    logger.info(`Risk limits updated: ${JSON.stringify(newLimits)}`);
  }
}

export interface RiskSummary {
  isLocked: boolean;
  lockReason: LockReason | null;
  dailyPnL: number;
  dailyLossUsed: number;
  dailyLossRemaining: number;
  dailyLossPercent: number;
  weeklyPnL: number;
  weeklyLossUsed: number;
  weeklyLossRemaining: number;
  weeklyLossPercent: number;
  openTradeCount: number;
  maxOpenTrades: number;
  todaysTradeCount: number;
  todaysWins: number;
  todaysLosses: number;
}
