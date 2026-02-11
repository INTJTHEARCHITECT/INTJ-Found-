import {
  PipelineContext,
  ValidationResult,
  RiskStatus,
  SystemState,
  RiskLimits,
  AccountType,
  TradingViewAlert,
  AlertType,
} from '../types';
import {
  HTFAnalystAgent,
  TradeValidatorAgent,
  LTFExecutionAgent,
  RiskProtectorAgent,
  JournalAgent,
  AlertAgent,
} from '../agents';
import { HTFAnalystInput } from '../agents/htf-analyst';
import { TradeValidatorInput } from '../agents/trade-validator';
import { LTFExecutionInput } from '../agents/ltf-execution';
import { RiskProtectorInput } from '../agents/risk-protector';
import { generateId } from '../utils/helpers';
import { createAgentLogger } from '../utils/logger';
import { NotionClient } from '../integrations/notion/client';
import { DiscordWebhook } from '../integrations/discord/webhook';
import { AppConfig } from '../config/default';

// =====================================================
// CORE ORCHESTRATOR
// Manages the full agent pipeline:
// Alert → HTF Analysis → Validation → Execution → Risk → Journal → Alert
//
// Authority Hierarchy:
// Agent 1 (HTF) → Can VETO any trade
// Agent 2 (Validator) → Can VETO any trade
// Agent 4 (Risk) → Can VETO any trade
// Agent 3 (Execution) → Works only after approval
// Agent 5 (Journal) → Records only
// Agent 6 (Alert) → Communicates only
// =====================================================

export class Orchestrator {
  private htfAnalyst: HTFAnalystAgent;
  private tradeValidator: TradeValidatorAgent;
  private ltfExecution: LTFExecutionAgent;
  private riskProtector: RiskProtectorAgent;
  private journalAgent: JournalAgent;
  private alertAgent: AlertAgent;
  private notionClient: NotionClient;
  private discord: DiscordWebhook;
  private logger = createAgentLogger('ORCHESTRATOR');
  private systemState: SystemState;
  private riskLimits: RiskLimits;
  private accountBalance: number;
  private accountType: AccountType;

  constructor(config: AppConfig) {
    this.htfAnalyst = new HTFAnalystAgent();
    this.tradeValidator = new TradeValidatorAgent();
    this.ltfExecution = new LTFExecutionAgent();
    this.riskProtector = new RiskProtectorAgent();
    this.journalAgent = new JournalAgent();
    this.alertAgent = new AlertAgent();
    this.notionClient = new NotionClient(config.notion);
    this.discord = new DiscordWebhook(config.discord);
    this.riskLimits = config.risk;
    this.accountBalance = 10000; // Default, should be configured per account
    this.accountType = AccountType.PERSONAL;

    this.systemState = {
      isLocked: false,
      dailyPnL: 0,
      weeklyPnL: 0,
      openTrades: [],
      todaysTrades: [],
    };
  }

  /**
   * Main pipeline: Process a TradingView alert through all agents
   */
  async processAlert(
    alert: TradingViewAlert,
    marketData: HTFAnalystInput
  ): Promise<PipelineContext> {
    const context: PipelineContext = {
      requestId: generateId(),
      alert,
      alerts: [],
      startedAt: new Date(),
    };

    this.logger.info(`Pipeline started: ${context.requestId} for ${alert.ticker}`);

    try {
      // ---- STAGE 1: HTF Analysis (Agent 1 - Gatekeeper) ----
      this.logger.info('Stage 1: HTF Analysis');
      const htfResponse = await this.htfAnalyst.execute(marketData);

      if (!htfResponse.success || !htfResponse.data) {
        this.logger.error(`HTF Analysis failed: ${htfResponse.error}`);
        await this.sendStandDownAlert(context, 'HTF Analysis failed');
        context.completedAt = new Date();
        return context;
      }

      context.htfAnalysis = htfResponse.data;

      // Check HTF veto
      const vetoCheck = this.htfAnalyst.canVeto(htfResponse.data);
      if (vetoCheck.vetoed) {
        this.logger.warn(`HTF VETO: ${vetoCheck.reason}`);
        await this.sendStandDownAlert(context, vetoCheck.reason);
        context.completedAt = new Date();
        return context;
      }

      // Send setup forming alert
      const formingAlert = await this.alertAgent.execute({
        action: 'SETUP_FORMING',
        htfAnalysis: htfResponse.data,
      });
      if (formingAlert.data) {
        context.alerts.push(formingAlert.data.alert);
        await this.discord.sendAlert(formingAlert.data.formatted);
      }

      // ---- STAGE 2: Trade Validation (Agent 2 - Enforcer) ----
      this.logger.info('Stage 2: Trade Validation');
      const direction =
        htfResponse.data.bias === 'BULLISH' ? 'LONG' : 'SHORT';

      const validationInput: TradeValidatorInput = {
        htfAnalysis: htfResponse.data,
        proposedDirection: direction as 'LONG' | 'SHORT',
        proposedRR: 2.0, // Minimum, will be refined by execution agent
        liquidityTaken: true, // Should come from market data
        inducementPresent: true, // Should come from market data
        clearReaction: true, // Should come from market data
        structureShiftConfirmed: true, // Should come from market data
        displacementPresent: true, // Should come from market data
        riskLimits: this.riskLimits,
        systemState: this.systemState,
      };

      const validationResponse = await this.tradeValidator.execute(validationInput);

      if (!validationResponse.success || !validationResponse.data) {
        this.logger.error(`Validation failed: ${validationResponse.error}`);
        await this.sendInvalidAlert(context);
        context.completedAt = new Date();
        return context;
      }

      context.validation = validationResponse.data;

      // Check validation result
      if (!this.tradeValidator.isApproved(validationResponse.data)) {
        this.logger.warn(`Validation result: ${validationResponse.data.result}`);

        if (
          validationResponse.data.result === ValidationResult.STAND_DOWN
        ) {
          await this.sendStandDownAlert(
            context,
            validationResponse.data.message
          );
        } else {
          await this.sendInvalidAlert(context);
        }

        context.completedAt = new Date();
        return context;
      }

      // ---- STAGE 3: LTF Execution Planning (Agent 3) ----
      this.logger.info('Stage 3: LTF Execution Planning');
      const executionInput: LTFExecutionInput = {
        htfAnalysis: htfResponse.data,
        validation: validationResponse.data,
        currentPrice: alert.price,
        accountBalance: this.accountBalance,
        riskPercent: this.riskLimits.maxRiskPerTradePercent,
        ltfMSSConfirmed: true,
        ltfEntryLevel: alert.price,
        ltfSwingHigh: marketData.dailyHigh,
        ltfSwingLow: marketData.dailyLow,
        nearTermLiquidity: marketData.recentSwingHighs[0] || alert.price * 1.005,
        extendedLiquidity: marketData.recentSwingHighs[1] || alert.price * 1.01,
        isJPYPair: alert.ticker.includes('JPY'),
      };

      const executionResponse = await this.ltfExecution.execute(executionInput);

      if (!executionResponse.success || !executionResponse.data) {
        this.logger.error(`Execution planning failed: ${executionResponse.error}`);
        await this.sendInvalidAlert(context);
        context.completedAt = new Date();
        return context;
      }

      context.executionPlan = executionResponse.data;

      // ---- STAGE 4: Risk Assessment (Agent 4 - Last line of defense) ----
      this.logger.info('Stage 4: Risk Assessment');
      const riskInput: RiskProtectorInput = {
        executionPlan: executionResponse.data,
        systemState: this.systemState,
        riskLimits: this.riskLimits,
        accountBalance: this.accountBalance,
        accountType: this.accountType,
      };

      const riskResponse = await this.riskProtector.execute(riskInput);

      if (!riskResponse.success || !riskResponse.data) {
        this.logger.error(`Risk assessment failed: ${riskResponse.error}`);
        context.completedAt = new Date();
        return context;
      }

      context.riskAssessment = riskResponse.data;

      if (riskResponse.data.status === RiskStatus.DENIED) {
        this.logger.warn(`Risk DENIED: ${riskResponse.data.reason}`);
        await this.sendInvalidAlert(context);
        context.completedAt = new Date();
        return context;
      }

      if (riskResponse.data.status === RiskStatus.SYSTEM_LOCKED) {
        this.logger.error(`System LOCKED: ${riskResponse.data.reason}`);
        this.systemState.isLocked = true;
        this.systemState.lockReason = riskResponse.data.lockReason;
        this.systemState.lockTimestamp = new Date();

        const lockAlert = await this.alertAgent.execute({
          action: 'SYSTEM_LOCKED',
          riskAssessment: riskResponse.data,
        });
        if (lockAlert.data) {
          context.alerts.push(lockAlert.data.alert);
          await this.discord.sendAlert(lockAlert.data.formatted);
        }

        context.completedAt = new Date();
        return context;
      }

      // ---- STAGE 5: Send Confirmed Alert (Agent 6) ----
      this.logger.info('Stage 5: Sending confirmed trade alert');
      const confirmedAlert = await this.alertAgent.execute({
        action: 'SETUP_CONFIRMED',
        htfAnalysis: htfResponse.data,
        executionPlan: executionResponse.data,
        riskAssessment: riskResponse.data,
      });

      if (confirmedAlert.data) {
        context.alerts.push(confirmedAlert.data.alert);
        await this.discord.sendAlert(confirmedAlert.data.formatted);
      }

      // ---- STAGE 6: Journal Logging (Agent 5) ----
      this.logger.info('Stage 6: Logging to journal');
      // Trade record will be created when the trade is manually executed
      // For now, log the analysis pipeline completion
      await this.notionClient.logPipelineCompletion(context);

      context.completedAt = new Date();
      this.logger.info(
        `Pipeline completed: ${context.requestId} in ${context.completedAt.getTime() - context.startedAt.getTime()}ms`
      );

      return context;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Pipeline error: ${errorMsg}`);
      context.completedAt = new Date();
      return context;
    }
  }

  /**
   * Process end-of-day journal
   */
  async runDailyJournal(): Promise<void> {
    this.logger.info('Running daily journal');

    const journalResponse = await this.journalAgent.execute({
      action: 'DAILY_SUMMARY',
      trades: this.systemState.todaysTrades,
    });

    if (journalResponse.success && journalResponse.data?.dailyJournal) {
      // Log to Notion
      await this.notionClient.logDailyJournal(journalResponse.data.dailyJournal);

      // Send to Discord
      const alertResponse = await this.alertAgent.execute({
        action: 'DAILY_SUMMARY',
        dailyJournal: journalResponse.data.dailyJournal,
      });

      if (alertResponse.data) {
        await this.discord.sendJournal(alertResponse.data.formatted);
      }
    }
  }

  /**
   * Process weekly performance analysis
   */
  async runWeeklyAnalysis(): Promise<void> {
    this.logger.info('Running weekly analysis');

    const allTrades = await this.notionClient.getTradesForPeriod('week');

    const analysisResponse = await this.journalAgent.execute({
      action: 'WEEKLY_ANALYSIS',
      trades: allTrades,
    });

    if (analysisResponse.success && analysisResponse.data?.weeklyAnalysis) {
      await this.notionClient.logWeeklyAnalysis(analysisResponse.data.weeklyAnalysis);

      const alertResponse = await this.alertAgent.execute({
        action: 'WEEKLY_REPORT',
        customMessage: analysisResponse.data.insights.join('\n'),
      });

      if (alertResponse.data) {
        await this.discord.sendJournal(alertResponse.data.formatted);
      }
    }
  }

  /**
   * Manually unlock system (requires explicit action)
   */
  unlockSystem(reason: string): void {
    this.logger.warn(`System manually unlocked. Reason: ${reason}`);
    this.systemState.isLocked = false;
    this.systemState.lockReason = undefined;
    this.systemState.lockTimestamp = undefined;
  }

  /**
   * Update account configuration
   */
  setAccountConfig(balance: number, type: AccountType): void {
    this.accountBalance = balance;
    this.accountType = type;
  }

  /**
   * Get current system state
   */
  getSystemState(): SystemState {
    return { ...this.systemState };
  }

  // ---- Private Helpers ----

  private async sendStandDownAlert(
    context: PipelineContext,
    reason: string
  ): Promise<void> {
    const alertResponse = await this.alertAgent.execute({
      action: 'STAND_DOWN',
      htfAnalysis: context.htfAnalysis,
      customMessage: reason,
    });

    if (alertResponse.data) {
      context.alerts.push(alertResponse.data.alert);
      await this.discord.sendAlert(alertResponse.data.formatted);
    }
  }

  private async sendInvalidAlert(context: PipelineContext): Promise<void> {
    const alertResponse = await this.alertAgent.execute({
      action: 'SETUP_INVALIDATED',
      htfAnalysis: context.htfAnalysis,
      validation: context.validation,
    });

    if (alertResponse.data) {
      context.alerts.push(alertResponse.data.alert);
      await this.discord.sendAlert(alertResponse.data.formatted);
    }
  }
}
