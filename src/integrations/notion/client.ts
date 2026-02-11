import { Client } from '@notionhq/client';
import {
  TradeRecord,
  DailyJournal,
  MistakeRecord,
  BondHolding,
  PipelineContext,
  TradeOutcome,
  StrategyPerformance,
} from '../../types';
import { WeeklyAnalysis } from '../../agents/journal-agent';
import { createAgentLogger } from '../../utils/logger';
import { startOfDay, startOfWeek, formatCurrency } from '../../utils/helpers';

// =====================================================
// NOTION INTEGRATION
// Central database for all system data
// Databases: Trade Log, Strategy Performance,
// Mistake Tracker, Bond Portfolio, Daily Journal,
// Trading Rules, Strategy Playbook
// =====================================================

export interface NotionConfig {
  apiKey: string;
  databases: {
    // Governance Layer
    ceoDashboard: string;
    strategyPerformance: string;
    capitalAllocation: string;
    riskEvents: string;
    modeHistory: string;
    // Trading Operations
    tradeLog: string;
    dailyJournal: string;
    mistakeTracker: string;
    tradingRules: string;
    strategyPlaybook: string;
    bondPortfolio: string;
  };
}

export class NotionClient {
  private client: Client | null = null;
  private config: NotionConfig;
  private logger = createAgentLogger('NOTION');

  constructor(config: NotionConfig) {
    this.config = config;
    if (config.apiKey) {
      this.client = new Client({ auth: config.apiKey });
    } else {
      this.logger.warn('Notion API key not configured. Running in offline mode.');
    }
  }

  // ---- Trade Log ----

  async logTrade(trade: TradeRecord): Promise<string | null> {
    if (!this.client || !this.config.databases.tradeLog) {
      this.logger.info(`[OFFLINE] Trade logged: ${trade.id} ${trade.asset} ${trade.outcome}`);
      return null;
    }

    try {
      const response = await this.client.pages.create({
        parent: { database_id: this.config.databases.tradeLog },
        properties: {
          'Trade ID': { title: [{ text: { content: trade.id } }] },
          'Date': { date: { start: trade.timestamp.toISOString() } },
          'Strategy': { select: { name: trade.strategyType } },
          'Asset': { rich_text: [{ text: { content: trade.asset } }] },
          'Bias': { select: { name: trade.bias } },
          'Session': { select: { name: trade.session } },
          'Direction': { select: { name: trade.direction } },
          'Entry': { number: trade.entryPrice },
          'Stop Loss': { number: trade.stopLoss },
          'Take Profit': { number: trade.takeProfit1 },
          'Planned R:R': { number: trade.plannedRR },
          'Actual R:R': { number: trade.actualRR || 0 },
          'Outcome': { select: { name: trade.outcome } },
          'P&L': { number: trade.pnlDollars || 0 },
          'Rules Followed': { checkbox: trade.rulesFollowed },
          'Notes': { rich_text: [{ text: { content: trade.notes } }] },
        },
      });

      this.logger.info(`Trade logged to Notion: ${trade.id}`);
      return response.id;
    } catch (error) {
      this.logger.error(`Failed to log trade to Notion: ${error}`);
      return null;
    }
  }

  async getTradesForPeriod(period: 'day' | 'week' | 'month'): Promise<TradeRecord[]> {
    if (!this.client || !this.config.databases.tradeLog) {
      this.logger.info(`[OFFLINE] Cannot fetch trades - no Notion connection`);
      return [];
    }

    const startDate =
      period === 'day'
        ? startOfDay()
        : period === 'week'
          ? startOfWeek()
          : new Date(new Date().setDate(1)); // First of month

    try {
      const response = await this.client.databases.query({
        database_id: this.config.databases.tradeLog,
        filter: {
          property: 'Date',
          date: { on_or_after: startDate.toISOString() },
        },
        sorts: [{ property: 'Date', direction: 'descending' }],
      });

      return response.results.map((page: any) => this.mapPageToTradeRecord(page));
    } catch (error) {
      this.logger.error(`Failed to fetch trades: ${error}`);
      return [];
    }
  }

  // ---- Daily Journal ----

  async logDailyJournal(journal: DailyJournal): Promise<string | null> {
    if (!this.client || !this.config.databases.dailyJournal) {
      this.logger.info(`[OFFLINE] Daily journal logged for ${journal.date.toISOString().split('T')[0]}`);
      return null;
    }

    try {
      const response = await this.client.pages.create({
        parent: { database_id: this.config.databases.dailyJournal },
        properties: {
          'Date': { title: [{ text: { content: journal.date.toISOString().split('T')[0] } }] },
          'Sessions Reviewed': {
            multi_select: journal.sessionsReviewed.map(s => ({ name: s })),
          },
          'Setups Identified': { number: journal.setupsIdentified },
          'Trades Taken': { number: journal.tradesTaken.length },
          'Daily P&L': { number: journal.dailyPnL },
          'Emotional State': {
            rich_text: [{ text: { content: journal.emotionalState } }],
          },
          'Lessons Learned': {
            rich_text: [{ text: { content: journal.lessonsLearned.join('\n') } }],
          },
          'Tomorrow Focus': {
            rich_text: [{ text: { content: journal.tomorrowsFocus.join('\n') } }],
          },
        },
      });

      this.logger.info(`Daily journal logged to Notion`);
      return response.id;
    } catch (error) {
      this.logger.error(`Failed to log daily journal: ${error}`);
      return null;
    }
  }

  // ---- Mistake Tracker ----

  async logMistake(mistake: MistakeRecord): Promise<string | null> {
    if (!this.client || !this.config.databases.mistakeTracker) {
      this.logger.info(`[OFFLINE] Mistake logged: ${mistake.ruleViolated}`);
      return null;
    }

    try {
      const response = await this.client.pages.create({
        parent: { database_id: this.config.databases.mistakeTracker },
        properties: {
          'Rule Violated': { title: [{ text: { content: mistake.ruleViolated } }] },
          'Date': { date: { start: mistake.date.toISOString() } },
          'Why': { rich_text: [{ text: { content: mistake.reason } }] },
          'Cost': { number: mistake.cost },
          'Recurring': { checkbox: mistake.isRecurring },
          'Corrective Action': {
            rich_text: [{ text: { content: mistake.correctiveAction } }],
          },
        },
      });

      this.logger.info(`Mistake logged to Notion: ${mistake.ruleViolated}`);
      return response.id;
    } catch (error) {
      this.logger.error(`Failed to log mistake: ${error}`);
      return null;
    }
  }

  // ---- Strategy Performance ----

  async updateStrategyPerformance(performance: StrategyPerformance): Promise<void> {
    if (!this.client || !this.config.databases.strategyPerformance) {
      this.logger.info(
        `[OFFLINE] Strategy performance: ${performance.strategyType} Grade ${performance.grade}`
      );
      return;
    }

    try {
      await this.client.pages.create({
        parent: { database_id: this.config.databases.strategyPerformance },
        properties: {
          'Strategy': { title: [{ text: { content: performance.strategyType } }] },
          'Period': { select: { name: performance.period } },
          'Total Trades': { number: performance.totalTrades },
          'Win Rate': { number: performance.winRate },
          'Avg R:R': { number: performance.avgRR },
          'Total P&L': { number: performance.totalPnL },
          'Grade': { select: { name: performance.grade } },
          'Start Date': { date: { start: performance.startDate.toISOString() } },
          'End Date': { date: { start: performance.endDate.toISOString() } },
        },
      });

      this.logger.info(`Strategy performance updated: ${performance.strategyType}`);
    } catch (error) {
      this.logger.error(`Failed to update strategy performance: ${error}`);
    }
  }

  // ---- Bond Portfolio ----

  async logBondHolding(bond: BondHolding): Promise<string | null> {
    if (!this.client || !this.config.databases.bondPortfolio) {
      this.logger.info(`[OFFLINE] Bond logged: ${bond.ticker}`);
      return null;
    }

    try {
      const response = await this.client.pages.create({
        parent: { database_id: this.config.databases.bondPortfolio },
        properties: {
          'Ticker': { title: [{ text: { content: bond.ticker } }] },
          'Bond Type': { select: { name: bond.bondType } },
          'Purchase Date': { date: { start: bond.purchaseDate.toISOString() } },
          'Maturity Date': { date: { start: bond.maturityDate.toISOString() } },
          'Yield': { number: bond.yieldPercent },
          'Allocation %': { number: bond.allocationPercent },
          'Rebalance Date': { date: { start: bond.rebalanceDate.toISOString() } },
          'Status': { select: { name: bond.status } },
        },
      });

      return response.id;
    } catch (error) {
      this.logger.error(`Failed to log bond holding: ${error}`);
      return null;
    }
  }

  // ---- Pipeline Completion ----

  async logPipelineCompletion(context: PipelineContext): Promise<void> {
    this.logger.info(
      `Pipeline ${context.requestId} completed. ` +
      `HTF: ${context.htfAnalysis?.bias || 'N/A'}, ` +
      `Validation: ${context.validation?.result || 'N/A'}, ` +
      `Execution: ${context.executionPlan ? 'Ready' : 'N/A'}, ` +
      `Risk: ${context.riskAssessment?.status || 'N/A'}`
    );
  }

  // ---- Weekly Analysis ----

  async logWeeklyAnalysis(analysis: WeeklyAnalysis): Promise<void> {
    for (const perf of analysis.strategyPerformance) {
      await this.updateStrategyPerformance(perf);
    }
    this.logger.info(`Weekly analysis logged. ${analysis.totalTrades} trades analyzed.`);
  }

  // ---- Trading Rules ----

  async getTradingRules(): Promise<any[]> {
    if (!this.client || !this.config.databases.tradingRules) {
      this.logger.info('[OFFLINE] Cannot fetch trading rules');
      return [];
    }

    try {
      const response = await this.client.databases.query({
        database_id: this.config.databases.tradingRules,
      });
      return response.results;
    } catch (error) {
      this.logger.error(`Failed to fetch trading rules: ${error}`);
      return [];
    }
  }

  // ---- Helpers ----

  private mapPageToTradeRecord(page: any): TradeRecord {
    const props = page.properties;
    return {
      id: this.getText(props['Trade ID']),
      timestamp: new Date(props['Date']?.date?.start || Date.now()),
      strategyType: props['Strategy']?.select?.name || 'ICT_SMART_MONEY',
      asset: this.getRichText(props['Asset']),
      bias: props['Bias']?.select?.name || 'NEUTRAL',
      session: props['Session']?.select?.name || 'NEW_YORK',
      direction: props['Direction']?.select?.name || 'LONG',
      entryPrice: props['Entry']?.number || 0,
      stopLoss: props['Stop Loss']?.number || 0,
      takeProfit1: props['Take Profit']?.number || 0,
      plannedRR: props['Planned R:R']?.number || 0,
      actualRR: props['Actual R:R']?.number || 0,
      outcome: (props['Outcome']?.select?.name as TradeOutcome) || TradeOutcome.OPEN,
      pnlDollars: props['P&L']?.number || 0,
      notes: this.getRichText(props['Notes']),
      rulesFollowed: props['Rules Followed']?.checkbox || false,
      rulesViolated: [],
      htfAnalysisId: '',
      validationId: '',
      executionPlanId: '',
      screenshotUrls: [],
    };
  }

  private getText(prop: any): string {
    return prop?.title?.[0]?.text?.content || '';
  }

  private getRichText(prop: any): string {
    return prop?.rich_text?.[0]?.text?.content || '';
  }
}
