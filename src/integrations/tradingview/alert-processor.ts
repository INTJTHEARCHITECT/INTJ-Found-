import { TradingViewAlert } from '../../types';
import { createAgentLogger } from '../../utils/logger';
import { generateId } from '../../utils/helpers';

// =====================================================
// TRADINGVIEW ALERT PROCESSOR
// Parses incoming alerts from TradingView webhooks
// Validates format and authenticates with secret
// =====================================================

const logger = createAgentLogger('TRADINGVIEW');

export interface RawTradingViewAlert {
  ticker?: string;
  exchange?: string;
  timeframe?: string;
  alert_type?: string;
  price?: number | string;
  volume?: number | string;
  message?: string;
  time?: string;
  secret?: string;
  // TradingView also sends these standard fields
  interval?: string;
  timenow?: string;
  close?: number | string;
  open?: number | string;
  high?: number | string;
  low?: number | string;
}

export class TradingViewAlertProcessor {
  private webhookSecret: string;

  constructor(webhookSecret: string) {
    this.webhookSecret = webhookSecret;
  }

  /**
   * Parse and validate a raw TradingView alert
   */
  parse(raw: RawTradingViewAlert): TradingViewAlert | null {
    logger.info(`Parsing alert for ${raw.ticker || 'unknown'}`);

    // Validate secret if configured
    if (this.webhookSecret && raw.secret !== this.webhookSecret) {
      logger.warn('Alert rejected: invalid webhook secret');
      return null;
    }

    // Validate required fields
    if (!raw.ticker) {
      logger.warn('Alert rejected: missing ticker');
      return null;
    }

    const price = typeof raw.price === 'string' ? parseFloat(raw.price) : raw.price;
    if (!price || isNaN(price)) {
      logger.warn('Alert rejected: invalid price');
      return null;
    }

    const alert: TradingViewAlert = {
      ticker: raw.ticker.toUpperCase(),
      exchange: raw.exchange || 'UNKNOWN',
      timeframe: raw.timeframe || raw.interval || '15',
      alertType: raw.alert_type || 'CUSTOM',
      price,
      volume: raw.volume ? (typeof raw.volume === 'string' ? parseFloat(raw.volume) : raw.volume) : undefined,
      message: raw.message || '',
      timestamp: raw.time ? new Date(raw.time) : new Date(),
      secret: raw.secret,
    };

    logger.info(`Alert parsed: ${alert.ticker} @ ${alert.price} on ${alert.exchange}`);
    return alert;
  }

  /**
   * Build a TradingView alert message template for use in TradingView
   * Users can copy this template into their TradingView alert message field
   */
  static getAlertTemplate(webhookSecret: string): string {
    return JSON.stringify(
      {
        ticker: '{{ticker}}',
        exchange: '{{exchange}}',
        timeframe: '{{interval}}',
        alert_type: 'PRICE_ACTION',
        price: '{{close}}',
        volume: '{{volume}}',
        time: '{{timenow}}',
        message: 'Alert triggered on {{ticker}} at {{close}}',
        secret: webhookSecret,
      },
      null,
      2
    );
  }

  /**
   * Build a TradingView alert message for specific strategy types
   */
  static getStrategyAlertTemplate(
    strategy: 'MSS' | 'FVG' | 'OB' | 'LIQUIDITY_SWEEP' | 'CHOCH',
    webhookSecret: string
  ): string {
    return JSON.stringify(
      {
        ticker: '{{ticker}}',
        exchange: '{{exchange}}',
        timeframe: '{{interval}}',
        alert_type: strategy,
        price: '{{close}}',
        volume: '{{volume}}',
        time: '{{timenow}}',
        high: '{{high}}',
        low: '{{low}}',
        open: '{{open}}',
        message: `${strategy} detected on {{ticker}} at {{close}}`,
        secret: webhookSecret,
      },
      null,
      2
    );
  }
}
