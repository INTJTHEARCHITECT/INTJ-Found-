import { BaseAgent } from '../core/base-agent';
import {
  ExecutionPlan,
  HTFAnalysis,
  ValidationOutput,
  StrategyType,
  Bias,
  PDArrayType,
} from '../types';
import {
  generateId,
  calculateRR,
  calculatePositionSize,
  pipsDistance,
} from '../utils/helpers';

// =====================================================
// AGENT 3: LTF EXECUTION ANALYST
// Entry precision, stop/target calculation
// Works ONLY after Agent 2 (Validator) approval
// =====================================================

export interface LTFExecutionInput {
  htfAnalysis: HTFAnalysis;
  validation: ValidationOutput;
  currentPrice: number;
  accountBalance: number;
  riskPercent: number;
  ltfMSSConfirmed: boolean;
  ltfEntryLevel: number;
  ltfSwingHigh: number;
  ltfSwingLow: number;
  nearTermLiquidity: number;
  extendedLiquidity: number;
  isJPYPair: boolean;
  pipValue?: number;
}

export class LTFExecutionAgent extends BaseAgent<LTFExecutionInput, ExecutionPlan> {
  constructor() {
    super('LTF_EXECUTION_ANALYST');
  }

  protected async process(input: LTFExecutionInput): Promise<ExecutionPlan> {
    // Gate: Only work if validation passed
    if (input.validation.result !== 'VALID') {
      throw new Error(
        `Cannot execute: Validation result is ${input.validation.result}. ` +
        `Execution agent requires VALID status from Trade Validator.`
      );
    }

    this.logger.info(`Calculating execution plan for ${input.htfAnalysis.asset}`);

    const direction = this.determineDirection(input.htfAnalysis);
    const strategyType = this.determineStrategy(input.htfAnalysis);
    const { entry, stopLoss, target1, target2 } = this.calculateLevels(input, direction);

    // Calculate R:R ratios
    const rr1 = calculateRR(entry, stopLoss, target1);
    const rr2 = calculateRR(entry, stopLoss, target2);

    // Enforce minimum R:R
    if (rr1 < 2) {
      throw new Error(
        `R:R of ${rr1} is below minimum 1:2. Entry: ${entry}, SL: ${stopLoss}, TP: ${target1}. ` +
        `Rejecting execution plan.`
      );
    }

    // Calculate position size
    const stopLossPipsVal = pipsDistance(entry, stopLoss, input.isJPYPair);
    const positionSize = calculatePositionSize(
      input.accountBalance,
      input.riskPercent,
      entry,
      stopLoss,
      input.pipValue || 10
    );
    const maxLoss = input.accountBalance * (input.riskPercent / 100);

    const reasoning = this.buildReasoning(
      input,
      direction,
      strategyType,
      entry,
      stopLoss,
      target1,
      rr1
    );

    this.logger.info(
      `Execution plan: ${direction} ${input.htfAnalysis.asset} @ ${entry}, ` +
      `SL: ${stopLoss} (${stopLossPipsVal} pips), TP1: ${target1} (R:R ${rr1})`
    );

    return {
      id: generateId(),
      timestamp: new Date(),
      strategyType,
      asset: input.htfAnalysis.asset,
      direction,
      entryPrice: entry,
      stopLoss,
      stopLossPips: stopLossPipsVal,
      target1,
      target1RR: rr1,
      target2,
      target2RR: rr2,
      positionSize,
      maxLoss,
      reasoning,
    };
  }

  private determineDirection(analysis: HTFAnalysis): 'LONG' | 'SHORT' {
    return analysis.bias === Bias.BULLISH ? 'LONG' : 'SHORT';
  }

  private determineStrategy(analysis: HTFAnalysis): StrategyType {
    if (analysis.keyPDArrays.length === 0) return StrategyType.ICT_SMART_MONEY;

    const primaryPD = analysis.keyPDArrays[0];
    switch (primaryPD.type) {
      case PDArrayType.ORDER_BLOCK:
        return StrategyType.ORDER_BLOCK;
      case PDArrayType.FAIR_VALUE_GAP:
        return StrategyType.FAIR_VALUE_GAP;
      case PDArrayType.BREAKER_BLOCK:
        return StrategyType.BREAKER_BLOCK;
      default:
        return StrategyType.ICT_SMART_MONEY;
    }
  }

  private calculateLevels(
    input: LTFExecutionInput,
    direction: 'LONG' | 'SHORT'
  ): { entry: number; stopLoss: number; target1: number; target2: number } {
    if (direction === 'LONG') {
      return {
        entry: input.ltfEntryLevel,
        stopLoss: input.ltfSwingLow,
        target1: input.nearTermLiquidity,
        target2: input.extendedLiquidity,
      };
    } else {
      return {
        entry: input.ltfEntryLevel,
        stopLoss: input.ltfSwingHigh,
        target1: input.nearTermLiquidity,
        target2: input.extendedLiquidity,
      };
    }
  }

  private buildReasoning(
    input: LTFExecutionInput,
    direction: 'LONG' | 'SHORT',
    strategy: StrategyType,
    entry: number,
    sl: number,
    tp: number,
    rr: number
  ): string {
    const asset = input.htfAnalysis.asset;
    const bias = input.htfAnalysis.bias;
    const confidence = input.htfAnalysis.confidence;
    const zone = input.htfAnalysis.currentZone;

    return (
      `${strategy} ${direction} on ${asset}. HTF bias ${bias} (${confidence}). ` +
      `Price in ${zone} zone. LTF MSS ${input.ltfMSSConfirmed ? 'confirmed' : 'pending'}. ` +
      `Entry ${entry}, SL ${sl}, TP ${tp}. R:R ${rr}:1. ` +
      `Risk: $${input.accountBalance * (input.riskPercent / 100)} ` +
      `(${input.riskPercent}% of $${input.accountBalance}).`
    );
  }
}
