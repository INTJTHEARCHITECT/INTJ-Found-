import { BaseAgent } from '../core/base-agent';
import {
  HTFAnalysis,
  Bias,
  Confidence,
  Zone,
  Timeframe,
  PDArray,
  PDArrayType,
  KeyLevel,
  TradingViewAlert,
} from '../types';
import { generateId, determinePremiumDiscount, calculateOTE } from '../utils/helpers';

// =====================================================
// AGENT 1: HTF STRATEGY ANALYST (Gatekeeper)
// Top-down analysis, bias determination, VETO POWER
// =====================================================

export interface HTFAnalystInput {
  alert: TradingViewAlert;
  currentPrice: number;
  dailyHigh: number;
  dailyLow: number;
  weeklyHigh: number;
  weeklyLow: number;
  recentSwingHighs: number[];
  recentSwingLows: number[];
  structureData?: MarketStructureData;
}

export interface MarketStructureData {
  dailyTrend: 'UP' | 'DOWN' | 'RANGE';
  fourHourTrend: 'UP' | 'DOWN' | 'RANGE';
  oneHourTrend: 'UP' | 'DOWN' | 'RANGE';
  recentBOS: boolean;
  recentCHoCH: boolean;
  equalHighs: number[];
  equalLows: number[];
  recentFVGs: FVGData[];
  recentOrderBlocks: OrderBlockData[];
}

export interface FVGData {
  high: number;
  low: number;
  timeframe: Timeframe;
  isBullish: boolean;
  isFilled: boolean;
}

export interface OrderBlockData {
  high: number;
  low: number;
  timeframe: Timeframe;
  isBullish: boolean;
  isMitigated: boolean;
}

export class HTFAnalystAgent extends BaseAgent<HTFAnalystInput, HTFAnalysis> {
  constructor() {
    super('HTF_STRATEGY_ANALYST');
  }

  protected async process(input: HTFAnalystInput): Promise<HTFAnalysis> {
    this.logger.info(`Analyzing ${input.alert.ticker} on HTF`);

    // Step 1: Determine market structure bias
    const bias = this.determineBias(input);
    this.logger.info(`Bias determined: ${bias}`);

    // Step 2: Determine confidence level
    const confidence = this.assessConfidence(input, bias);
    this.logger.info(`Confidence: ${confidence}`);

    // Step 3: Determine premium/discount zone
    const zone = determinePremiumDiscount(
      input.currentPrice,
      input.dailyHigh,
      input.dailyLow
    );

    // Step 4: Identify draw on liquidity
    const drawOnLiquidity = this.identifyDrawOnLiquidity(input, bias);

    // Step 5: Map PD Arrays
    const pdArrays = this.identifyPDArrays(input);

    // Step 6: Assess stand-down conditions
    const standDownConditions = this.checkStandDownConditions(input, bias, confidence);

    // Step 7: Identify key levels
    const keyLevels = this.mapKeyLevels(input);

    // Step 8: Build analysis summary
    const analysis = this.buildAnalysis(input, bias, confidence, zone, drawOnLiquidity);

    // If stand-down conditions exist, override to NEUTRAL
    const finalBias = standDownConditions.length > 0 ? Bias.NEUTRAL : bias;
    const finalConfidence = standDownConditions.length > 0 ? Confidence.LOW : confidence;

    return {
      id: generateId(),
      timestamp: new Date(),
      asset: input.alert.ticker,
      timeframesAnalyzed: [Timeframe.DAILY, Timeframe.FOUR_HOUR, Timeframe.ONE_HOUR],
      bias: finalBias,
      confidence: finalConfidence,
      drawOnLiquidity,
      currentZone: zone,
      keyPDArrays: pdArrays,
      standDownConditions,
      analysis,
      swingHighs: input.recentSwingHighs,
      swingLows: input.recentSwingLows,
      keyLevels,
    };
  }

  private determineBias(input: HTFAnalystInput): Bias {
    if (!input.structureData) {
      return Bias.NEUTRAL;
    }

    const { dailyTrend, fourHourTrend, oneHourTrend } = input.structureData;

    // All timeframes aligned = strong bias
    if (dailyTrend === 'UP' && fourHourTrend === 'UP' && oneHourTrend === 'UP') {
      return Bias.BULLISH;
    }
    if (dailyTrend === 'DOWN' && fourHourTrend === 'DOWN' && oneHourTrend === 'DOWN') {
      return Bias.BEARISH;
    }

    // Daily + 4H aligned = moderate bias
    if (dailyTrend === 'UP' && fourHourTrend === 'UP') {
      return Bias.BULLISH;
    }
    if (dailyTrend === 'DOWN' && fourHourTrend === 'DOWN') {
      return Bias.BEARISH;
    }

    // CHoCH on 4H against daily = potential reversal, stay neutral
    if (input.structureData.recentCHoCH) {
      return Bias.NEUTRAL;
    }

    // Ranging = neutral
    if (dailyTrend === 'RANGE') {
      return Bias.NEUTRAL;
    }

    // Default: follow daily trend with lower confidence
    if (dailyTrend === 'UP') return Bias.BULLISH;
    if (dailyTrend === 'DOWN') return Bias.BEARISH;

    return Bias.NEUTRAL;
  }

  private assessConfidence(input: HTFAnalystInput, bias: Bias): Confidence {
    if (bias === Bias.NEUTRAL) return Confidence.LOW;
    if (!input.structureData) return Confidence.LOW;

    let score = 0;
    const { dailyTrend, fourHourTrend, oneHourTrend, recentBOS, recentCHoCH } = input.structureData;

    // All timeframes aligned (+3)
    const biasDirection = bias === Bias.BULLISH ? 'UP' : 'DOWN';
    if (dailyTrend === biasDirection) score += 3;
    if (fourHourTrend === biasDirection) score += 2;
    if (oneHourTrend === biasDirection) score += 1;

    // Recent BOS in direction (+2)
    if (recentBOS) score += 2;

    // CHoCH against bias (-3)
    if (recentCHoCH) score -= 3;

    // Price in correct zone for bias (+2)
    const zone = determinePremiumDiscount(input.currentPrice, input.dailyHigh, input.dailyLow);
    if (bias === Bias.BULLISH && zone === Zone.DISCOUNT) score += 2;
    if (bias === Bias.BEARISH && zone === Zone.PREMIUM) score += 2;

    // Clear liquidity targets (+1)
    if (bias === Bias.BULLISH && input.recentSwingHighs.length > 0) score += 1;
    if (bias === Bias.BEARISH && input.recentSwingLows.length > 0) score += 1;

    if (score >= 8) return Confidence.HIGH;
    if (score >= 4) return Confidence.MEDIUM;
    return Confidence.LOW;
  }

  private identifyDrawOnLiquidity(input: HTFAnalystInput, bias: Bias): string {
    if (bias === Bias.BULLISH) {
      // Draw is toward sell-side liquidity above (swing highs, equal highs)
      const targets = [...input.recentSwingHighs].sort((a, b) => a - b);
      const equalHighs = input.structureData?.equalHighs || [];

      if (equalHighs.length > 0) {
        return `Equal highs at ${equalHighs[0]} (primary draw)`;
      }
      if (targets.length > 0) {
        const nextTarget = targets.find(t => t > input.currentPrice);
        if (nextTarget) return `Swing high liquidity at ${nextTarget}`;
      }
      return 'No clear bullish draw identified';
    }

    if (bias === Bias.BEARISH) {
      // Draw is toward buy-side liquidity below (swing lows, equal lows)
      const targets = [...input.recentSwingLows].sort((a, b) => b - a);
      const equalLows = input.structureData?.equalLows || [];

      if (equalLows.length > 0) {
        return `Equal lows at ${equalLows[0]} (primary draw)`;
      }
      if (targets.length > 0) {
        const nextTarget = targets.find(t => t < input.currentPrice);
        if (nextTarget) return `Swing low liquidity at ${nextTarget}`;
      }
      return 'No clear bearish draw identified';
    }

    return 'No clear draw - bias is neutral';
  }

  private identifyPDArrays(input: HTFAnalystInput): PDArray[] {
    const pdArrays: PDArray[] = [];

    if (!input.structureData) return pdArrays;

    // Map FVGs to PD Arrays
    for (const fvg of input.structureData.recentFVGs) {
      if (!fvg.isFilled) {
        const midpoint = (fvg.high + fvg.low) / 2;
        const zone = determinePremiumDiscount(midpoint, input.dailyHigh, input.dailyLow);
        pdArrays.push({
          type: PDArrayType.FAIR_VALUE_GAP,
          price: midpoint,
          zone,
          timeframe: fvg.timeframe,
          description: `${fvg.isBullish ? 'Bullish' : 'Bearish'} FVG at ${fvg.low}-${fvg.high}`,
          isValid: !fvg.isFilled,
        });
      }
    }

    // Map Order Blocks to PD Arrays
    for (const ob of input.structureData.recentOrderBlocks) {
      if (!ob.isMitigated) {
        const midpoint = (ob.high + ob.low) / 2;
        const zone = determinePremiumDiscount(midpoint, input.dailyHigh, input.dailyLow);
        pdArrays.push({
          type: PDArrayType.ORDER_BLOCK,
          price: midpoint,
          zone,
          timeframe: ob.timeframe,
          description: `${ob.isBullish ? 'Bullish' : 'Bearish'} OB at ${ob.low}-${ob.high}`,
          isValid: !ob.isMitigated,
        });
      }
    }

    // Calculate OTE zone as a reference
    if (input.recentSwingHighs.length > 0 && input.recentSwingLows.length > 0) {
      const recentHigh = Math.max(...input.recentSwingHighs);
      const recentLow = Math.min(...input.recentSwingLows);
      const ote = calculateOTE(recentHigh, recentLow);

      pdArrays.push({
        type: PDArrayType.FLIP_ZONE,
        price: (ote.low + ote.high) / 2,
        zone: Zone.DISCOUNT,
        timeframe: Timeframe.FOUR_HOUR,
        description: `OTE zone: ${ote.low.toFixed(5)}-${ote.high.toFixed(5)} (62-79% retracement)`,
        isValid: true,
      });
    }

    return pdArrays;
  }

  private checkStandDownConditions(
    input: HTFAnalystInput,
    bias: Bias,
    confidence: Confidence
  ): string[] {
    const conditions: string[] = [];

    // Bias unclear
    if (bias === Bias.NEUTRAL) {
      conditions.push('HTF bias is NEUTRAL - no directional edge');
    }

    // Low confidence
    if (confidence === Confidence.LOW) {
      conditions.push('Confidence is LOW - insufficient alignment across timeframes');
    }

    // Price at equilibrium with no clear draw
    if (input.structureData) {
      const zone = determinePremiumDiscount(input.currentPrice, input.dailyHigh, input.dailyLow);
      if (zone === Zone.EQUILIBRIUM) {
        conditions.push('Price at EQUILIBRIUM - no premium/discount edge');
      }
    }

    // Conflicting structure (CHoCH against trend)
    if (input.structureData?.recentCHoCH) {
      conditions.push('Recent CHoCH detected - potential structure change, wait for clarity');
    }

    // No clear liquidity target
    if (
      input.recentSwingHighs.length === 0 &&
      input.recentSwingLows.length === 0
    ) {
      conditions.push('No clear liquidity targets identified');
    }

    return conditions;
  }

  private mapKeyLevels(input: HTFAnalystInput): KeyLevel[] {
    const levels: KeyLevel[] = [];

    // Map swing highs as liquidity
    for (const high of input.recentSwingHighs) {
      levels.push({
        price: high,
        label: `Swing High (Buy-side liquidity)`,
        type: 'liquidity',
        timeframe: Timeframe.FOUR_HOUR,
      });
    }

    // Map swing lows as liquidity
    for (const low of input.recentSwingLows) {
      levels.push({
        price: low,
        label: `Swing Low (Sell-side liquidity)`,
        type: 'liquidity',
        timeframe: Timeframe.FOUR_HOUR,
      });
    }

    // Map equal highs/lows
    if (input.structureData) {
      for (const eh of input.structureData.equalHighs) {
        levels.push({
          price: eh,
          label: 'Equal Highs (high-probability target)',
          type: 'liquidity',
          timeframe: Timeframe.DAILY,
        });
      }
      for (const el of input.structureData.equalLows) {
        levels.push({
          price: el,
          label: 'Equal Lows (high-probability target)',
          type: 'liquidity',
          timeframe: Timeframe.DAILY,
        });
      }
    }

    return levels.sort((a, b) => b.price - a.price);
  }

  private buildAnalysis(
    input: HTFAnalystInput,
    bias: Bias,
    confidence: Confidence,
    zone: Zone,
    draw: string
  ): string {
    const asset = input.alert.ticker;
    const parts: string[] = [];

    parts.push(`${asset} shows ${bias} bias with ${confidence} confidence.`);
    parts.push(`Price is in ${zone} zone relative to daily range.`);
    parts.push(`Draw on liquidity: ${draw}.`);

    if (input.structureData) {
      parts.push(
        `Structure: D=${input.structureData.dailyTrend}, 4H=${input.structureData.fourHourTrend}, 1H=${input.structureData.oneHourTrend}.`
      );
    }

    return parts.join(' ');
  }

  /**
   * VETO POWER: Returns true if trade should be blocked
   */
  canVeto(analysis: HTFAnalysis): { vetoed: boolean; reason: string } {
    if (analysis.bias === Bias.NEUTRAL) {
      return { vetoed: true, reason: 'HTF bias is NEUTRAL - no trading allowed' };
    }
    if (analysis.confidence === Confidence.LOW) {
      return { vetoed: true, reason: 'HTF confidence is LOW - insufficient edge' };
    }
    if (analysis.standDownConditions.length > 0) {
      return {
        vetoed: true,
        reason: `Stand-down conditions active: ${analysis.standDownConditions.join('; ')}`,
      };
    }
    return { vetoed: false, reason: '' };
  }
}
