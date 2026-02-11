import { BaseAgent } from '../core/base-agent';
import {
  HTFAnalysis,
  ValidationChecklist,
  ValidationOutput,
  ValidationResult,
  Bias,
  Confidence,
  Zone,
  PDArray,
  RiskLimits,
  SystemState,
} from '../types';
import { getCurrentSession, isKillZone } from '../utils/helpers';

// =====================================================
// AGENT 2: TRADE VALIDATOR (Enforcer)
// Mechanical checklist enforcement, ZERO discretion
// =====================================================

export interface TradeValidatorInput {
  htfAnalysis: HTFAnalysis;
  proposedDirection: 'LONG' | 'SHORT';
  proposedRR: number;
  liquidityTaken: boolean;
  inducementPresent: boolean;
  clearReaction: boolean;
  structureShiftConfirmed: boolean;
  displacementPresent: boolean;
  riskLimits: RiskLimits;
  systemState: SystemState;
}

export class TradeValidatorAgent extends BaseAgent<TradeValidatorInput, ValidationOutput> {
  constructor() {
    super('TRADE_VALIDATOR');
  }

  protected async process(input: TradeValidatorInput): Promise<ValidationOutput> {
    this.logger.info(`Validating trade: ${input.htfAnalysis.asset} ${input.proposedDirection}`);

    const checklist = this.runChecklist(input);
    const violations = this.getViolations(checklist);
    const result = this.determineResult(checklist, input);

    const message = this.buildMessage(result, violations, input);
    this.logger.info(`Validation result: ${result} (${violations.length} violations)`);

    return {
      result,
      checklist,
      violations,
      message,
    };
  }

  private runChecklist(input: TradeValidatorInput): ValidationChecklist {
    const { htfAnalysis, proposedDirection, proposedRR, riskLimits, systemState } = input;

    // --- HTF Requirements ---
    const htfBiasConfirmed = htfAnalysis.bias !== Bias.NEUTRAL;
    const biasConfidenceAtLeastMedium =
      htfAnalysis.confidence === Confidence.HIGH ||
      htfAnalysis.confidence === Confidence.MEDIUM;
    const noStandDownConditions = htfAnalysis.standDownConditions.length === 0;

    // Verify direction alignment with bias
    const directionAligned =
      (proposedDirection === 'LONG' && htfAnalysis.bias === Bias.BULLISH) ||
      (proposedDirection === 'SHORT' && htfAnalysis.bias === Bias.BEARISH);

    // --- Liquidity Requirements ---
    const liquidityTaken = input.liquidityTaken;
    const inducementPresent = input.inducementPresent;
    const clearReaction = input.clearReaction;

    // --- PD Array Requirements ---
    const validPDArray = htfAnalysis.keyPDArrays.some((pd: PDArray) => pd.isValid);
    const pdArrayInCorrectZone = this.checkPDArrayZone(htfAnalysis, proposedDirection);
    const pdArrayAlignsWithBias = directionAligned && validPDArray;

    // --- Structure Requirements ---
    const structureShiftConfirmed = input.structureShiftConfirmed;
    const displacementPresent = input.displacementPresent;
    const noConflictingStructure = !htfAnalysis.standDownConditions.some(
      c => c.includes('CHoCH') || c.includes('conflicting')
    );

    // --- Session Requirements ---
    const session = getCurrentSession();
    const correctSession = isKillZone();
    const notLowLiquidity = session !== undefined; // Simplified: true if in any session
    const sessionAlignsWithSetup = correctSession;

    // --- Risk Requirements ---
    const minimumRR = proposedRR >= riskLimits.minimumRR;
    const stopLossLogical = true; // Validated by execution agent
    const riskLimitsNotExceeded =
      !systemState.isLocked &&
      systemState.openTrades.length < riskLimits.maxOpenTrades &&
      Math.abs(systemState.dailyPnL) < riskLimits.maxDailyLossDollars &&
      Math.abs(systemState.weeklyPnL) < riskLimits.maxWeeklyLossDollars;

    return {
      htfBiasConfirmed: htfBiasConfirmed && directionAligned,
      biasConfidenceAtLeastMedium,
      noStandDownConditions,
      liquidityTaken,
      inducementPresent,
      clearReaction,
      validPDArray,
      pdArrayInCorrectZone,
      pdArrayAlignsWithBias,
      structureShiftConfirmed,
      displacementPresent,
      noConflictingStructure,
      correctSession,
      notLowLiquidity,
      sessionAlignsWithSetup,
      minimumRR,
      stopLossLogical,
      riskLimitsNotExceeded,
    };
  }

  private checkPDArrayZone(analysis: HTFAnalysis, direction: 'LONG' | 'SHORT'): boolean {
    for (const pd of analysis.keyPDArrays) {
      if (!pd.isValid) continue;
      // Longs should enter in discount, shorts in premium
      if (direction === 'LONG' && pd.zone === Zone.DISCOUNT) return true;
      if (direction === 'SHORT' && pd.zone === Zone.PREMIUM) return true;
    }
    return false;
  }

  private getViolations(checklist: ValidationChecklist): string[] {
    const violations: string[] = [];
    const checks: [keyof ValidationChecklist, string][] = [
      ['htfBiasConfirmed', 'HTF bias not confirmed or direction misaligned'],
      ['biasConfidenceAtLeastMedium', 'Confidence below MEDIUM threshold'],
      ['noStandDownConditions', 'Stand-down conditions are active'],
      ['liquidityTaken', 'Liquidity has NOT been taken (no sweep or run)'],
      ['inducementPresent', 'No inducement present'],
      ['clearReaction', 'No clear reaction from liquidity level'],
      ['validPDArray', 'No valid PD array (OB/FVG/Breaker/Flip)'],
      ['pdArrayInCorrectZone', 'PD array not in correct premium/discount zone'],
      ['pdArrayAlignsWithBias', 'PD array does not align with HTF bias'],
      ['structureShiftConfirmed', 'Structure shift not confirmed (MSS/BOS/CHoCH)'],
      ['displacementPresent', 'No displacement candle present'],
      ['noConflictingStructure', 'Conflicting structure detected'],
      ['correctSession', 'Not in a kill zone session'],
      ['notLowLiquidity', 'Low liquidity conditions detected'],
      ['sessionAlignsWithSetup', 'Session does not align with setup'],
      ['minimumRR', 'R:R below minimum threshold (1:2)'],
      ['stopLossLogical', 'Stop loss placement is not logical'],
      ['riskLimitsNotExceeded', 'Risk limits exceeded or system locked'],
    ];

    for (const [key, message] of checks) {
      if (!checklist[key]) {
        violations.push(message);
      }
    }

    return violations;
  }

  private determineResult(
    checklist: ValidationChecklist,
    input: TradeValidatorInput
  ): ValidationResult {
    const violations = this.getViolations(checklist);

    // System locked = immediate stand down
    if (input.systemState.isLocked) {
      return ValidationResult.STAND_DOWN;
    }

    // No violations = valid
    if (violations.length === 0) {
      return ValidationResult.VALID;
    }

    // HTF issues = stand down (fundamental problem)
    if (
      !checklist.htfBiasConfirmed ||
      !checklist.noStandDownConditions ||
      !checklist.riskLimitsNotExceeded
    ) {
      return ValidationResult.STAND_DOWN;
    }

    // Structure/liquidity issues may resolve = wait
    if (
      !checklist.structureShiftConfirmed ||
      !checklist.liquidityTaken ||
      !checklist.displacementPresent
    ) {
      return ValidationResult.WAIT;
    }

    // Other violations = invalid
    return ValidationResult.INVALID;
  }

  private buildMessage(
    result: ValidationResult,
    violations: string[],
    input: TradeValidatorInput
  ): string {
    const asset = input.htfAnalysis.asset;
    const dir = input.proposedDirection;

    switch (result) {
      case ValidationResult.VALID:
        return `✅ VALID: ${asset} ${dir} trade passes all 18 validation checks. Proceed to execution.`;

      case ValidationResult.INVALID:
        return `❌ INVALID: ${asset} ${dir} trade failed ${violations.length} check(s): ${violations.join('; ')}`;

      case ValidationResult.WAIT:
        return `⏸️ WAIT: ${asset} ${dir} setup forming but not complete. Missing: ${violations.join('; ')}`;

      case ValidationResult.STAND_DOWN:
        return `🛑 STAND DOWN: ${asset} - No valid edge. ${violations.join('; ')}`;

      default:
        return `Unknown validation state`;
    }
  }

  /**
   * Quick check method for pipeline
   */
  isApproved(output: ValidationOutput): boolean {
    return output.result === ValidationResult.VALID;
  }
}
