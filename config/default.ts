import { RiskLimits, AccountType } from '../src/types';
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
      tradeLog: string;
      strategyPerformance: string;
      mistakeTracker: string;
      bondPortfolio: string;
      dailyJournal: string;
      tradingRules: string;
      strategyPlaybook: string;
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
      apiKey: process.env.CLAUDE_API_KEY || '',
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
    },
    notion: {
      apiKey: process.env.NOTION_API_KEY || '',
      databases: {
        tradeLog: process.env.NOTION_TRADE_LOG_DB || '',
        strategyPerformance: process.env.NOTION_STRATEGY_PERFORMANCE_DB || '',
        mistakeTracker: process.env.NOTION_MISTAKE_TRACKER_DB || '',
        bondPortfolio: process.env.NOTION_BOND_PORTFOLIO_DB || '',
        dailyJournal: process.env.NOTION_DAILY_JOURNAL_DB || '',
        tradingRules: process.env.NOTION_TRADING_RULES_DB || '',
        strategyPlaybook: process.env.NOTION_STRATEGY_PLAYBOOK_DB || '',
      },
    },
    discord: {
      alertsWebhook: process.env.DISCORD_ALERTS_WEBHOOK || '',
      journalWebhook: process.env.DISCORD_JOURNAL_WEBHOOK || '',
      systemWebhook: process.env.DISCORD_SYSTEM_WEBHOOK || '',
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
    server: {
      port: Number(process.env.PORT) || 3000,
      env: process.env.NODE_ENV || 'development',
    },
    accounts: [],
  };
}
