import { BaseAgent } from '../core/base-agent';
import {
  Alert,
  AlertType,
  HTFAnalysis,
  ValidationOutput,
  ExecutionPlan,
  RiskAssessment,
  DailyJournal,
  TradeRecord,
  ValidationResult,
  RiskStatus,
  Bias,
} from '../types';
import { formatCurrency } from '../utils/helpers';

// =====================================================
// AGENT 6: ALERT & COMMUNICATION AGENT
// Sends alerts via Discord. NEVER sends trade commands.
// Informs, never commands. Trader makes final decision.
// =====================================================

export interface AlertInput {
  action:
    | 'SETUP_FORMING'
    | 'SETUP_CONFIRMED'
    | 'SETUP_INVALIDATED'
    | 'STAND_DOWN'
    | 'SYSTEM_LOCKED'
    | 'TRADE_LOGGED'
    | 'DAILY_SUMMARY'
    | 'WEEKLY_REPORT';
  htfAnalysis?: HTFAnalysis;
  validation?: ValidationOutput;
  executionPlan?: ExecutionPlan;
  riskAssessment?: RiskAssessment;
  trade?: TradeRecord;
  dailyJournal?: DailyJournal;
  customMessage?: string;
}

export interface AlertOutput {
  alert: Alert;
  discordMessage: string;
  formatted: DiscordEmbed;
}

export interface DiscordEmbed {
  content: string;
  embeds: Array<{
    title: string;
    description: string;
    color: number;
    fields: Array<{
      name: string;
      value: string;
      inline: boolean;
    }>;
    footer: { text: string };
    timestamp: string;
  }>;
}

export class AlertAgent extends BaseAgent<AlertInput, AlertOutput> {
  // Discord embed colors
  private static readonly COLORS = {
    GREEN: 0x00ff00,
    RED: 0xff0000,
    YELLOW: 0xffff00,
    BLUE: 0x0099ff,
    ORANGE: 0xff9900,
    GRAY: 0x808080,
    PURPLE: 0x9900ff,
  };

  constructor() {
    super('ALERT_AGENT');
  }

  protected async process(input: AlertInput): Promise<AlertOutput> {
    this.logger.info(`Generating ${input.action} alert`);

    switch (input.action) {
      case 'SETUP_FORMING':
        return this.buildSetupFormingAlert(input);
      case 'SETUP_CONFIRMED':
        return this.buildSetupConfirmedAlert(input);
      case 'SETUP_INVALIDATED':
        return this.buildSetupInvalidatedAlert(input);
      case 'STAND_DOWN':
        return this.buildStandDownAlert(input);
      case 'SYSTEM_LOCKED':
        return this.buildSystemLockedAlert(input);
      case 'TRADE_LOGGED':
        return this.buildTradeLoggedAlert(input);
      case 'DAILY_SUMMARY':
        return this.buildDailySummaryAlert(input);
      case 'WEEKLY_REPORT':
        return this.buildWeeklyReportAlert(input);
      default:
        throw new Error(`Unknown alert action: ${input.action}`);
    }
  }

  private buildSetupFormingAlert(input: AlertInput): AlertOutput {
    const analysis = input.htfAnalysis;
    const asset = analysis?.asset || 'Unknown';
    const bias = analysis?.bias || 'Unknown';
    const confidence = analysis?.confidence || 'Unknown';

    const message = [
      `**SETUP FORMING**`,
      `Asset: ${asset}`,
      `Type: ICT ${bias === Bias.BULLISH ? 'Bullish' : bias === Bias.BEARISH ? 'Bearish' : 'Neutral'}`,
      `HTF Bias: ${bias} (${confidence})`,
      `Status: Waiting for confirmation`,
      `Action: Monitor LTF for MSS`,
    ].join('\n');

    const embed = this.createEmbed(
      `SETUP FORMING - ${asset}`,
      message,
      AlertAgent.COLORS.BLUE,
      [
        { name: 'Asset', value: asset, inline: true },
        { name: 'Bias', value: String(bias), inline: true },
        { name: 'Confidence', value: String(confidence), inline: true },
        { name: 'Zone', value: String(analysis?.currentZone || 'N/A'), inline: true },
        { name: 'Draw on Liquidity', value: analysis?.drawOnLiquidity || 'N/A', inline: false },
      ]
    );

    return {
      alert: this.createAlertRecord(AlertType.SETUP_FORMING, asset, message, 'MEDIUM'),
      discordMessage: message,
      formatted: embed,
    };
  }

  private buildSetupConfirmedAlert(input: AlertInput): AlertOutput {
    const plan = input.executionPlan;
    const risk = input.riskAssessment;

    if (!plan) throw new Error('Execution plan required for SETUP_CONFIRMED');

    const message = [
      `**TRADE VALIDATED**`,
      `Asset: ${plan.asset}`,
      `Type: ${plan.strategyType} ${plan.direction}`,
      `Entry: ${plan.entryPrice}`,
      `SL: ${plan.stopLoss} (${plan.stopLossPips} pips)`,
      `TP1: ${plan.target1} (R:R ${plan.target1RR})`,
      `TP2: ${plan.target2} (R:R ${plan.target2RR})`,
      `Position: ${plan.positionSize} lots`,
      `Risk: ${formatCurrency(plan.maxLoss)}`,
      ``,
      `**Awaiting manual execution**`,
    ].join('\n');

    const embed = this.createEmbed(
      `TRADE VALIDATED - ${plan.asset} ${plan.direction}`,
      'All validation checks passed. Ready for manual execution.',
      AlertAgent.COLORS.GREEN,
      [
        { name: 'Strategy', value: plan.strategyType, inline: true },
        { name: 'Direction', value: plan.direction, inline: true },
        { name: 'Entry', value: String(plan.entryPrice), inline: true },
        { name: 'Stop Loss', value: `${plan.stopLoss} (${plan.stopLossPips} pips)`, inline: true },
        { name: 'Target 1', value: `${plan.target1} (${plan.target1RR}R)`, inline: true },
        { name: 'Target 2', value: `${plan.target2} (${plan.target2RR}R)`, inline: true },
        { name: 'Position Size', value: `${plan.positionSize} lots`, inline: true },
        { name: 'Max Loss', value: formatCurrency(plan.maxLoss), inline: true },
        {
          name: 'Remaining Daily Risk',
          value: risk ? formatCurrency(risk.remainingDailyRisk) : 'N/A',
          inline: true,
        },
      ]
    );

    return {
      alert: this.createAlertRecord(AlertType.SETUP_CONFIRMED, plan.asset, message, 'HIGH'),
      discordMessage: message,
      formatted: embed,
    };
  }

  private buildSetupInvalidatedAlert(input: AlertInput): AlertOutput {
    const validation = input.validation;
    const asset = input.htfAnalysis?.asset || 'Unknown';

    const reasons = validation?.violations.join('\n- ') || 'Unknown';

    const message = [
      `**SETUP INVALID**`,
      `Asset: ${asset}`,
      `Reason(s):`,
      `- ${reasons}`,
      `Action: Stand down`,
    ].join('\n');

    const embed = this.createEmbed(
      `SETUP INVALID - ${asset}`,
      `Setup failed validation checks.`,
      AlertAgent.COLORS.RED,
      [
        { name: 'Asset', value: asset, inline: true },
        {
          name: 'Result',
          value: String(validation?.result || ValidationResult.INVALID),
          inline: true,
        },
        { name: 'Violations', value: reasons, inline: false },
      ]
    );

    return {
      alert: this.createAlertRecord(AlertType.SETUP_INVALIDATED, asset, message, 'MEDIUM'),
      discordMessage: message,
      formatted: embed,
    };
  }

  private buildStandDownAlert(input: AlertInput): AlertOutput {
    const analysis = input.htfAnalysis;
    const asset = analysis?.asset || 'Market';
    const conditions = analysis?.standDownConditions.join('\n- ') || 'Bias unclear';

    const message = [
      `**STAND DOWN**`,
      `Asset: ${asset}`,
      `Reason(s):`,
      `- ${conditions}`,
      `Action: Wait for structure clarity`,
      `Next review: Next 4H close`,
    ].join('\n');

    const embed = this.createEmbed(
      `STAND DOWN - ${asset}`,
      'No valid edge. Waiting for clarity.',
      AlertAgent.COLORS.ORANGE,
      [
        { name: 'Asset', value: asset, inline: true },
        { name: 'Conditions', value: conditions, inline: false },
      ]
    );

    return {
      alert: this.createAlertRecord(AlertType.STAND_DOWN, asset, message, 'LOW'),
      discordMessage: message,
      formatted: embed,
    };
  }

  private buildSystemLockedAlert(input: AlertInput): AlertOutput {
    const risk = input.riskAssessment;
    const reason = risk?.reason || input.customMessage || 'Risk limits reached';

    const message = [
      `**SYSTEM LOCKED**`,
      `Reason: ${reason}`,
      `Remaining trades: 0`,
      `Reset: Manual override required`,
    ].join('\n');

    const embed = this.createEmbed(
      'SYSTEM LOCKED',
      'Trading halted. Risk limits reached.',
      AlertAgent.COLORS.RED,
      [
        { name: 'Reason', value: reason, inline: false },
        { name: 'Daily P&L', value: formatCurrency(risk?.currentDailyPnL || 0), inline: true },
        { name: 'Weekly P&L', value: formatCurrency(risk?.currentWeeklyPnL || 0), inline: true },
        { name: 'Open Trades', value: String(risk?.openTradeCount || 0), inline: true },
      ]
    );

    return {
      alert: this.createAlertRecord(AlertType.SYSTEM_LOCKED, 'SYSTEM', message, 'HIGH'),
      discordMessage: message,
      formatted: embed,
    };
  }

  private buildTradeLoggedAlert(input: AlertInput): AlertOutput {
    const trade = input.trade;
    if (!trade) throw new Error('Trade required for TRADE_LOGGED alert');

    const message = [
      `**TRADE LOGGED**`,
      `${trade.asset} ${trade.direction}`,
      `Outcome: ${trade.outcome}`,
      `P&L: ${formatCurrency(trade.pnlDollars || 0)}`,
      `R:R: ${trade.actualRR || 'N/A'}`,
    ].join('\n');

    const color =
      trade.outcome === 'WIN'
        ? AlertAgent.COLORS.GREEN
        : trade.outcome === 'LOSS'
          ? AlertAgent.COLORS.RED
          : AlertAgent.COLORS.GRAY;

    const embed = this.createEmbed(
      `TRADE LOGGED - ${trade.asset}`,
      `${trade.outcome}: ${formatCurrency(trade.pnlDollars || 0)}`,
      color,
      [
        { name: 'Asset', value: trade.asset, inline: true },
        { name: 'Direction', value: trade.direction, inline: true },
        { name: 'Outcome', value: trade.outcome, inline: true },
        { name: 'P&L', value: formatCurrency(trade.pnlDollars || 0), inline: true },
        { name: 'R:R', value: String(trade.actualRR || 'N/A'), inline: true },
        { name: 'Strategy', value: trade.strategyType, inline: true },
      ]
    );

    return {
      alert: this.createAlertRecord(AlertType.TRADE_LOGGED, trade.asset, message, 'LOW'),
      discordMessage: message,
      formatted: embed,
    };
  }

  private buildDailySummaryAlert(input: AlertInput): AlertOutput {
    const journal = input.dailyJournal;
    if (!journal) throw new Error('Daily journal required for DAILY_SUMMARY');

    const tradeCount = journal.tradesTaken.length;
    const wins = journal.tradesTaken.filter(t => t.outcome === 'WIN').length;
    const losses = journal.tradesTaken.filter(t => t.outcome === 'LOSS').length;

    const message = [
      `**DAILY SUMMARY**`,
      `Date: ${journal.date.toISOString().split('T')[0]}`,
      `Trades: ${tradeCount} (${wins}W / ${losses}L)`,
      `P&L: ${formatCurrency(journal.dailyPnL)}`,
      `Rules Violated: ${journal.rulesViolated.length > 0 ? journal.rulesViolated.join(', ') : 'None'}`,
      `Emotional State: ${journal.emotionalState}`,
      ``,
      `**Lessons:** ${journal.lessonsLearned.join('; ') || 'None recorded'}`,
      `**Tomorrow's Focus:** ${journal.tomorrowsFocus.join('; ')}`,
    ].join('\n');

    const color = journal.dailyPnL >= 0 ? AlertAgent.COLORS.GREEN : AlertAgent.COLORS.RED;

    const embed = this.createEmbed(
      `DAILY SUMMARY - ${journal.date.toISOString().split('T')[0]}`,
      `${tradeCount} trades | ${formatCurrency(journal.dailyPnL)}`,
      color,
      [
        { name: 'Trades', value: `${tradeCount} total`, inline: true },
        { name: 'Win/Loss', value: `${wins}W / ${losses}L`, inline: true },
        { name: 'P&L', value: formatCurrency(journal.dailyPnL), inline: true },
        {
          name: 'Violations',
          value: journal.rulesViolated.length > 0 ? journal.rulesViolated.join('\n') : 'None',
          inline: false,
        },
      ]
    );

    return {
      alert: this.createAlertRecord(AlertType.DAILY_SUMMARY, 'DAILY', message, 'LOW'),
      discordMessage: message,
      formatted: embed,
    };
  }

  private buildWeeklyReportAlert(input: AlertInput): AlertOutput {
    const message = input.customMessage || 'Weekly report generated. Check Notion for details.';

    const embed = this.createEmbed(
      'WEEKLY PERFORMANCE REPORT',
      message,
      AlertAgent.COLORS.PURPLE,
      []
    );

    return {
      alert: this.createAlertRecord(AlertType.WEEKLY_REPORT, 'WEEKLY', message, 'LOW'),
      discordMessage: message,
      formatted: embed,
    };
  }

  // ---- Utility Methods ----

  private createAlertRecord(
    type: AlertType,
    asset: string,
    message: string,
    priority: 'HIGH' | 'MEDIUM' | 'LOW'
  ): Alert {
    return {
      type,
      asset,
      message,
      details: {},
      timestamp: new Date(),
      priority,
    };
  }

  private createEmbed(
    title: string,
    description: string,
    color: number,
    fields: Array<{ name: string; value: string; inline: boolean }>
  ): DiscordEmbed {
    return {
      content: '',
      embeds: [
        {
          title,
          description,
          color,
          fields,
          footer: { text: 'Love Yours Trading Desk' },
          timestamp: new Date().toISOString(),
        },
      ],
    };
  }
}
