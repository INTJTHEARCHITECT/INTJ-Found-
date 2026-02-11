import { AgentResponse } from '../types';
import { createAgentLogger } from '../utils/logger';
import winston from 'winston';

export abstract class BaseAgent<TInput, TOutput> {
  protected readonly name: string;
  protected readonly logger: winston.Logger;

  constructor(name: string) {
    this.name = name;
    this.logger = createAgentLogger(name);
  }

  async execute(input: TInput): Promise<AgentResponse<TOutput>> {
    const startTime = Date.now();
    this.logger.info(`Processing started`);

    try {
      const result = await this.process(input);
      const processingTimeMs = Date.now() - startTime;

      this.logger.info(`Processing completed in ${processingTimeMs}ms`);

      return {
        agentName: this.name,
        timestamp: new Date(),
        success: true,
        data: result,
        processingTimeMs,
      };
    } catch (error) {
      const processingTimeMs = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : String(error);

      this.logger.error(`Processing failed: ${errorMessage}`);

      return {
        agentName: this.name,
        timestamp: new Date(),
        success: false,
        error: errorMessage,
        processingTimeMs,
      };
    }
  }

  protected abstract process(input: TInput): Promise<TOutput>;

  getName(): string {
    return this.name;
  }
}
