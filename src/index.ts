import * as dotenv from 'dotenv';
import http from 'http';
import { loadConfig, AppConfig } from './config/default';
import { Orchestrator } from './core/orchestrator';
import { TradingViewAlertProcessor, RawTradingViewAlert } from './integrations/tradingview/alert-processor';
import { RiskEngine } from './risk/engine';
import { createAgentLogger } from './utils/logger';

// =====================================================
// INTJ-FOUND AI PORTFOLIO SYSTEM
// Main Entry Point
//
// Starts HTTP server for TradingView webhook reception
// Initializes all agents and the orchestrator pipeline
// =====================================================

dotenv.config();

const logger = createAgentLogger('MAIN');
const config = loadConfig();
const orchestrator = new Orchestrator(config);
const alertProcessor = new TradingViewAlertProcessor(config.tradingView.webhookSecret);
const riskEngine = new RiskEngine(config.risk);

// ---- HTTP Server for Webhook Reception ----

const server = http.createServer(async (req, res) => {
  // Health check
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'ok',
      system: orchestrator.getSystemState(),
      risk: riskEngine.getSummary(),
      timestamp: new Date().toISOString(),
    }));
    return;
  }

  // System status
  if (req.method === 'GET' && req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      systemState: orchestrator.getSystemState(),
      riskSummary: riskEngine.getSummary(),
      riskLimits: riskEngine.getLimits(),
    }));
    return;
  }

  // TradingView webhook
  if (req.method === 'POST' && req.url === '/webhook/tradingview') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const raw: RawTradingViewAlert = JSON.parse(body);
        const alert = alertProcessor.parse(raw);

        if (!alert) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid alert format' }));
          return;
        }

        logger.info(`Webhook received: ${alert.ticker} @ ${alert.price}`);

        // Check if system can accept trades
        const canTrade = riskEngine.canOpenTrade();
        if (!canTrade.allowed) {
          logger.warn(`Trade blocked: ${canTrade.reason}`);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'blocked', reason: canTrade.reason }));
          return;
        }

        // Process through the pipeline (non-blocking)
        orchestrator
          .processAlert(alert, {
            alert,
            currentPrice: alert.price,
            dailyHigh: alert.price * 1.005,   // Placeholder - replace with real data
            dailyLow: alert.price * 0.995,     // Placeholder - replace with real data
            weeklyHigh: alert.price * 1.015,   // Placeholder - replace with real data
            weeklyLow: alert.price * 0.985,    // Placeholder - replace with real data
            recentSwingHighs: [],              // To be populated from market data
            recentSwingLows: [],               // To be populated from market data
          })
          .then(context => {
            logger.info(`Pipeline completed for ${alert.ticker}: ${context.requestId}`);
          })
          .catch(error => {
            logger.error(`Pipeline error: ${error}`);
          });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'processing', ticker: alert.ticker }));
      } catch (error) {
        logger.error(`Webhook parse error: ${error}`);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  // Manual system unlock
  if (req.method === 'POST' && req.url === '/system/unlock') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const { reason } = JSON.parse(body);
        orchestrator.unlockSystem(reason || 'Manual unlock');
        riskEngine.unlockSystem(reason || 'Manual unlock');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'unlocked' }));
      } catch {
        res.writeHead(400);
        res.end('Invalid request');
      }
    });
    return;
  }

  // Daily reset
  if (req.method === 'POST' && req.url === '/system/reset-daily') {
    riskEngine.resetDaily();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'daily_reset_complete' }));
    return;
  }

  // Trigger daily journal
  if (req.method === 'POST' && req.url === '/journal/daily') {
    orchestrator.runDailyJournal().catch(e => logger.error(`Daily journal error: ${e}`));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'daily_journal_triggered' }));
    return;
  }

  // Trigger weekly analysis
  if (req.method === 'POST' && req.url === '/journal/weekly') {
    orchestrator.runWeeklyAnalysis().catch(e => logger.error(`Weekly analysis error: ${e}`));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'weekly_analysis_triggered' }));
    return;
  }

  // Get TradingView alert template
  if (req.method === 'GET' && req.url === '/template/tradingview') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(TradingViewAlertProcessor.getAlertTemplate(config.tradingView.webhookSecret));
    return;
  }

  // 404
  res.writeHead(404);
  res.end('Not found');
});

const PORT = config.server.port;

server.listen(PORT, () => {
  logger.info(`==============================================`);
  logger.info(`  Love Yours Trading Desk`);
  logger.info(`  Love Yours Luxury - AI Trading Company`);
  logger.info(`  Server running on port ${PORT}`);
  logger.info(`  Environment: ${config.server.env}`);
  logger.info(`==============================================`);
  logger.info(`Endpoints:`);
  logger.info(`  GET  /health                   - Health check`);
  logger.info(`  GET  /status                   - System status`);
  logger.info(`  POST /webhook/tradingview       - TradingView alerts`);
  logger.info(`  POST /system/unlock             - Manual unlock`);
  logger.info(`  POST /system/reset-daily        - Reset daily state`);
  logger.info(`  POST /journal/daily             - Trigger daily journal`);
  logger.info(`  POST /journal/weekly            - Trigger weekly analysis`);
  logger.info(`  GET  /template/tradingview       - Get TV alert template`);
  logger.info(`==============================================`);
  logger.info(`Risk Limits:`);
  logger.info(`  Max risk/trade: ${config.risk.maxRiskPerTradePercent}%`);
  logger.info(`  Max daily loss: $${config.risk.maxDailyLossDollars}`);
  logger.info(`  Max weekly loss: $${config.risk.maxWeeklyLossDollars}`);
  logger.info(`  Max open trades: ${config.risk.maxOpenTrades}`);
  logger.info(`  Funded one-and-done: ${config.risk.fundedAccountOneAndDone}`);
  logger.info(`==============================================`);
});

export { server, orchestrator, riskEngine };
