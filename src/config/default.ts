import { RiskLimits, AccountType } from '../types';
import { RiskCommitteeConfig } from '../types/governance';
import * as dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  claude: {
    apiKey: string;
    model: string;
  };
  notion: {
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
  };
  discord: {
    alertsWebhook: string;
    journalWebhook: string;
    systemWebhook: string;
  };
  tradingView: {
    webhookSecret: string;
  };
  risk: RiskLimits;
  riskCommittee: Partial<RiskCommitteeConfig>;
  server: {
    port: number;
    env: string;
  };
  accounts: AccountConfig[];
}

export interface AccountConfig {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  broker: string;
  riskOverrides?: Partial<RiskLimits>;
}

export function loadConfig(): AppConfig {
  return {
    claude: {
      apiKey: process.env.TRADING_CLAUDE_API_KEY || process.env.CLAUDE_API_KEY || '',
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
    },
    notion: {
      apiKey: process.env.TRADING_NOTION_TOKEN || process.env.NOTION_API_KEY || '',
      databases: {
        // Governance Layer
        ceoDashboard: process.env.CEO_DASHBOARD_ID || '',
        strategyPerformance: process.env.STRATEGY_PERFORMANCE_ID || '',
        capitalAllocation: process.env.CAPITAL_ALLOCATION_ID || '',
        riskEvents: process.env.RISK_EVENTS_ID || '',
        modeHistory: process.env.MODE_HISTORY_ID || '',
        // Trading Operations
        tradeLog: process.env.TRADE_LOG_ID || '',
        dailyJournal: process.env.DAILY_JOURNAL_ID || '',
        mistakeTracker: process.env.MISTAKE_TRACKER_ID || '',
        tradingRules: process.env.TRADING_RULES_ID || '',
        strategyPlaybook: process.env.STRATEGY_PLAYBOOK_ID || '',
        bondPortfolio: process.env.BOND_PORTFOLIO_ID || '',
      },
    },
    discord: {
      alertsWebhook: process.env.TRADING_DISCORD_WEBHOOK || process.env.DISCORD_ALERTS_WEBHOOK || '',
      journalWebhook: process.env.TRADING_DISCORD_JOURNAL_WEBHOOK || process.env.DISCORD_JOURNAL_WEBHOOK || '',
      systemWebhook: process.env.TRADING_DISCORD_SYSTEM_WEBHOOK || process.env.DISCORD_SYSTEM_WEBHOOK || '',
    },
    tradingView: {
      webhookSecret: process.env.TRADINGVIEW_WEBHOOK_SECRET || '',
    },
    risk: {
      maxRiskPerTradePercent: Number(process.env.MAX_RISK_PER_TRADE_PERCENT) || 2,
      maxDailyLossDollars: Number(process.env.MAX_DAILY_LOSS_DOLLARS) || 500,
      maxWeeklyLossDollars: Number(process.env.MAX_WEEKLY_LOSS_DOLLARS) || 1500,
      maxOpenTrades: Number(process.env.MAX_OPEN_TRADES) || 3,
      fundedAccountOneAndDone: process.env.FUNDED_ACCOUNT_ONE_AND_DONE === 'true',
      minimumRR: 2,
    },
    riskCommittee: {
      defensiveLossStreak: Number(process.env.DEFENSIVE_LOSS_STREAK) || 3,
      standDownLossStreak: Number(process.env.STAND_DOWN_LOSS_STREAK) || 5,
      alertDrawdown: Number(process.env.ALERT_DRAWDOWN_PERCENT) || 5,
      defensiveDrawdown: Number(process.env.DEFENSIVE_DRAWDOWN_PERCENT) || 10,
      standDownDrawdown: Number(process.env.STAND_DOWN_DRAWDOWN_PERCENT) || 15,
      emergencyDrawdown: Number(process.env.EMERGENCY_DRAWDOWN_PERCENT) || 20,
    },
    server: {
      port: Number(process.env.PORT) || 3000,
      env: process.env.NODE_ENV || 'development',
    },
    accounts: [],
  };
}
