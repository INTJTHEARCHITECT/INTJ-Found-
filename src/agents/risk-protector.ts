import { BaseAgent } from '../core/base-agent';
import {
  RiskAssessment,
  RiskStatus,
  RiskLimits,
  SystemState,
  ExecutionPlan,
  AccountType,
  LockReason,
  TradeOutcome,
} from '../types';
import { formatCurrency } from '../utils/helpers';

// =====================================================
// AGENT 4: RISK & CAPITAL PROTECTOR
// Enforces hard risk limits with ZERO exceptions
// Last line of defense before trade execution
// =====================================================

export interface RiskProtectorInput {
  executionPlan: ExecutionPlan;
  systemState: SystemState;
  riskLimits: RiskLimits;
  accountBalance: number;
  accountType: AccountType;
}

export class RiskProtectorAgent extends BaseAgent<RiskProtectorInput, RiskAssessment> {
  constructor() {
    super('RISK_PROTECTOR');
  }

  protected async process(input: RiskProtectorInput): Promise<RiskAssessment> {
    this.logger.info(
      `Assessing risk for ${input.executionPlan.asset} ${input.executionPlan.direction}`
    );

    // Check system lock first
    if (input.systemState.isLocked) {
      return this.buildDenied(input, `System is LOCKED: ${input.systemState.lockReason}`);
    }

    // Check 1: Per-trade risk
    const tradeRiskPercent =
      (input.executionPlan.maxLoss / input.accountBalance) * 100;
    if (tradeRiskPercent > input.riskLimits.maxRiskPerTradePercent) {
      return this.buildDenied(
        input,
        `Trade risk ${tradeRiskPercent.toFixed(1)}% exceeds max ${input.riskLimits.maxRiskPerTradePercent}%`
      );
    }

    // Check 2: Daily loss limit
    const dailyLossSoFar = Math.abs(
      Math.min(0, input.systemState.dailyPnL)
    );
    const potentialDailyLoss = dailyLossSoFar + input.executionPlan.maxLoss;
    if (potentialDailyLoss > input.riskLimits.maxDailyLossDollars) {
      return this.buildLocked(
        input,
        `Potential daily loss ${formatCurrency(potentialDailyLoss)} would exceed limit ${formatCurrency(input.riskLimits.maxDailyLossDollars)}`,
        LockReason.DAILY_LOSS_LIMIT
      );
    }

    // Check 3: Weekly loss limit
    const weeklyLossSoFar = Math.abs(
      Math.min(0, input.systemState.weeklyPnL)
    );
    const potentialWeeklyLoss = weeklyLossSoFar + input.executionPlan.maxLoss;
    if (potentialWeeklyLoss > input.riskLimits.maxWeeklyLossDollars) {
      return this.buildLocked(
        input,
        `Potential weekly loss ${formatCurrency(potentialWeeklyLoss)} would exceed limit ${formatCurrency(input.riskLimits.maxWeeklyLossDollars)}`,
        LockReason.WEEKLY_LOSS_LIMIT
      );
    }

    // Check 4: Open trades limit
    if (input.systemState.openTrades.length >= input.riskLimits.maxOpenTrades) {
      return this.buildDenied(
        input,
        `Open trades (${input.systemState.openTrades.length}) at maximum (${input.riskLimits.maxOpenTrades})`
      );
    }

    // Check 5: Funded account one-and-done
    if (
      input.accountType === AccountType.FUNDED &&
      input.riskLimits.fundedAccountOneAndDone
    ) {
      const todaysLosses = input.systemState.todaysTrades.filter(
        t => t.outcome === TradeOutcome.LOSS
      );
      if (todaysLosses.length > 0) {
        return this.buildLocked(
          input,
          `Funded account: One loss already taken today (${todaysLosses.length} loss(es)). One-and-done rule active.`,
          LockReason.FUNDED_ONE_AND_DONE
        );
      }
    }

    // Check 6: Minimum R:R (final safety net)
    if (input.executionPlan.target1RR < input.riskLimits.minimumRR) {
      return this.buildDenied(
        input,
        `R:R ${input.executionPlan.target1RR} below minimum ${input.riskLimits.minimumRR}`
      );
    }

    // All checks passed
    this.logger.info('Risk APPROVED');
    return this.buildApproved(input, tradeRiskPercent);
  }

  private buildApproved(
    input: RiskProtectorInput,
    tradeRiskPercent: number
  ): RiskAssessment {
    const dailyLoss = Math.abs(Math.min(0, input.systemState.dailyPnL));
    const weeklyLoss = Math.abs(Math.min(0, input.systemState.weeklyPnL));

    return {
      status: RiskStatus.APPROVED,
      reason: 'All risk checks passed',
      tradeRiskPercent,
      tradeRiskDollars: input.executionPlan.maxLoss,
      currentDailyPnL: input.systemState.dailyPnL,
      remainingDailyRisk:
        input.riskLimits.maxDailyLossDollars - dailyLoss - input.executionPlan.maxLoss,
      currentWeeklyPnL: input.systemState.weeklyPnL,
      remainingWeeklyRisk:
        input.riskLimits.maxWeeklyLossDollars - weeklyLoss - input.executionPlan.maxLoss,
      openTradeCount: input.systemState.openTrades.length,
      maxOpenTrades: input.riskLimits.maxOpenTrades,
      accountType: input.accountType,
      isLocked: false,
    };
  }

  private buildDenied(
    input: RiskProtectorInput,
    reason: string
  ): RiskAssessment {
    this.logger.warn(`Risk DENIED: ${reason}`);
    const dailyLoss = Math.abs(Math.min(0, input.systemState.dailyPnL));
    const weeklyLoss = Math.abs(Math.min(0, input.systemState.weeklyPnL));

    return {
      status: RiskStatus.DENIED,
      reason,
      tradeRiskPercent: (input.executionPlan.maxLoss / input.accountBalance) * 100,
      tradeRiskDollars: input.executionPlan.maxLoss,
      currentDailyPnL: input.systemState.dailyPnL,
      remainingDailyRisk: input.riskLimits.maxDailyLossDollars - dailyLoss,
      currentWeeklyPnL: input.systemState.weeklyPnL,
      remainingWeeklyRisk: input.riskLimits.maxWeeklyLossDollars - weeklyLoss,
      openTradeCount: input.systemState.openTrades.length,
      maxOpenTrades: input.riskLimits.maxOpenTrades,
      accountType: input.accountType,
      isLocked: false,
    };
  }

  private buildLocked(
    input: RiskProtectorInput,
    reason: string,
    lockReason: LockReason
  ): RiskAssessment {
    this.logger.error(`System LOCKED: ${reason}`);
    const dailyLoss = Math.abs(Math.min(0, input.systemState.dailyPnL));
    const weeklyLoss = Math.abs(Math.min(0, input.systemState.weeklyPnL));

    return {
      status: RiskStatus.SYSTEM_LOCKED,
      reason,
      tradeRiskPercent: (input.executionPlan.maxLoss / input.accountBalance) * 100,
      tradeRiskDollars: input.executionPlan.maxLoss,
      currentDailyPnL: input.systemState.dailyPnL,
      remainingDailyRisk: 0,
      currentWeeklyPnL: input.systemState.weeklyPnL,
      remainingWeeklyRisk: 0,
      openTradeCount: input.systemState.openTrades.length,
      maxOpenTrades: input.riskLimits.maxOpenTrades,
      accountType: input.accountType,
      isLocked: true,
      lockReason,
    };
  }

  /**
   * Check if system should be locked based on current state
   */
  shouldLockSystem(
    systemState: SystemState,
    riskLimits: RiskLimits,
    accountType: AccountType
  ): { lock: boolean; reason: LockReason | null } {
    // Daily loss limit
    if (Math.abs(Math.min(0, systemState.dailyPnL)) >= riskLimits.maxDailyLossDollars) {
      return { lock: true, reason: LockReason.DAILY_LOSS_LIMIT };
    }

    // Weekly loss limit
    if (Math.abs(Math.min(0, systemState.weeklyPnL)) >= riskLimits.maxWeeklyLossDollars) {
      return { lock: true, reason: LockReason.WEEKLY_LOSS_LIMIT };
    }

    // Funded one-and-done
    if (accountType === AccountType.FUNDED && riskLimits.fundedAccountOneAndDone) {
      const hasLoss = systemState.todaysTrades.some(t => t.outcome === TradeOutcome.LOSS);
      if (hasLoss) {
        return { lock: true, reason: LockReason.FUNDED_ONE_AND_DONE };
      }
    }

    return { lock: false, reason: null };
  }
}
