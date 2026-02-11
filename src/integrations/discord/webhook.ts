import axios from 'axios';
import { createAgentLogger } from '../../utils/logger';
import { DiscordEmbed } from '../../agents/alert-agent';

// =====================================================
// DISCORD WEBHOOK INTEGRATION
// Sends alerts, journal summaries, and system messages
// NEVER sends trade commands - informational only
// =====================================================

export interface DiscordConfig {
  alertsWebhook: string;
  journalWebhook: string;
  systemWebhook: string;
}

export class DiscordWebhook {
  private config: DiscordConfig;
  private logger = createAgentLogger('DISCORD');
  private rateLimitDelay = 1000; // 1 second between messages

  constructor(config: DiscordConfig) {
    this.config = config;
  }

  /**
   * Send trade alert to alerts channel
   */
  async sendAlert(embed: DiscordEmbed): Promise<boolean> {
    return this.send(this.config.alertsWebhook, embed, 'ALERT');
  }

  /**
   * Send journal entry to journal channel
   */
  async sendJournal(embed: DiscordEmbed): Promise<boolean> {
    return this.send(this.config.journalWebhook, embed, 'JOURNAL');
  }

  /**
   * Send system message (locks, errors, status)
   */
  async sendSystemMessage(embed: DiscordEmbed): Promise<boolean> {
    return this.send(this.config.systemWebhook, embed, 'SYSTEM');
  }

  /**
   * Send a plain text message
   */
  async sendText(
    channel: 'alerts' | 'journal' | 'system',
    message: string
  ): Promise<boolean> {
    const webhookUrl = this.getWebhookUrl(channel);
    const payload = { content: message };

    return this.sendPayload(webhookUrl, payload, channel.toUpperCase());
  }

  // ---- Private ----

  private async send(
    webhookUrl: string,
    embed: DiscordEmbed,
    label: string
  ): Promise<boolean> {
    if (!webhookUrl) {
      this.logger.info(`[OFFLINE] ${label} message: ${embed.embeds?.[0]?.title || 'No title'}`);
      return false;
    }

    return this.sendPayload(webhookUrl, embed, label);
  }

  private async sendPayload(
    webhookUrl: string,
    payload: unknown,
    label: string
  ): Promise<boolean> {
    if (!webhookUrl) {
      this.logger.info(`[OFFLINE] ${label}: No webhook URL configured`);
      return false;
    }

    try {
      await axios.post(webhookUrl, payload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 10000,
      });

      this.logger.info(`${label} message sent to Discord`);

      // Rate limiting
      await this.delay(this.rateLimitDelay);
      return true;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 429) {
          // Rate limited - wait and retry
          const retryAfter = error.response.headers['retry-after'];
          const waitMs = retryAfter ? parseInt(retryAfter) * 1000 : 5000;
          this.logger.warn(`Rate limited. Retrying after ${waitMs}ms`);
          await this.delay(waitMs);
          return this.sendPayload(webhookUrl, payload, label);
        }
        this.logger.error(
          `Discord ${label} error: ${error.response?.status} ${error.response?.statusText}`
        );
      } else {
        this.logger.error(`Discord ${label} error: ${error}`);
      }
      return false;
    }
  }

  private getWebhookUrl(channel: 'alerts' | 'journal' | 'system'): string {
    switch (channel) {
      case 'alerts':
        return this.config.alertsWebhook;
      case 'journal':
        return this.config.journalWebhook;
      case 'system':
        return this.config.systemWebhook;
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
