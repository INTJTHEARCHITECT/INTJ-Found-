// ==============================================
// Governance Layer Types
// CEO, CIO, and Risk Committee
// ==============================================

import { StrategyType, StrategyGrade, LockReason } from './index';

// ---- Operating Modes ----

export enum OperatingMode {
  ACTIVE = 'ACTIVE',
  DEFENSIVE = 'DEFENSIVE',
  STAND_DOWN = 'STAND_DOWN',
}

export enum RiskSeverity {
  NORMAL = 'NORMAL',
  ELEVATED = 'ELEVATED',
  CRITICAL = 'CRITICAL',
}

export enum StrategyStatus {
  PROBATION = 'PROBATION',
  ACTIVE = 'ACTIVE',
  REDUCED = 'REDUCED',
  PAUSED = 'PAUSED',
  KILLED = 'KILLED',
}

export enum RiskEventType {
  LOSS_STREAK = 'LOSS_STREAK',
  DRAWDOWN = 'DRAWDOWN',
  RULE_VIOLATION = 'RULE_VIOLATION',
  VOLATILITY_SPIKE = 'VOLATILITY_SPIKE',
  MODE_CHANGE = 'MODE_CHANGE',
  STRATEGY_PAUSE = 'STRATEGY_PAUSE',
  SYSTEM_LOCK = 'SYSTEM_LOCK',
  EMERGENCY = 'EMERGENCY',
}

export enum ViolationSeverity {
  MINOR = 'MINOR',
  MAJOR = 'MAJOR',
  CRITICAL = 'CRITICAL',
}

// ---- CEO Agent Types ----

export interface CEODashboard {
  date: Date;
  operatingMode: OperatingMode;
  enabledStrategies: StrategyAllocation[];
  pausedStrategies: PausedStrategy[];
  totalDrawdownPercent: number;
  winRateRolling20: number;
  currentLossStreak: number;
  riskStatus: RiskSeverity;
  vixLevel: number;
  capitalAllocation: CapitalAllocation;
  ceoNotes: string;
  nextReviewDate: Date;
}

export interface StrategyAllocation {
  strategyType: StrategyType;
  grade: StrategyGrade;
  allocationPercent: number;
  status: StrategyStatus;
  maxRiskPerTrade: number;
  positionSizeMultiplier: number;
}

export interface PausedStrategy {
  strategyType: StrategyType;
  reason: string;
  pausedDate: Date;
  reviewDate: Date;
}

export interface CapitalAllocation {
  totalCapital: number;
  activeTradingPercent: number;
  activeTradingDollars: number;
  bondPortfolioPercent: number;
  bondPortfolioDollars: number;
  cashReservesPercent: number;
  cashReservesDollars: number;
  strategyAllocations: StrategyAllocation[];
}

export interface CEODecision {
  timestamp: Date;
  previousMode: OperatingMode;
  newMode: OperatingMode;
  reason: string;
  strategyChanges: StrategyChange[];
  capitalChanges: CapitalChange[];
  riskAdjustments: string[];
}

export interface StrategyChange {
  strategyType: StrategyType;
  previousStatus: StrategyStatus;
  newStatus: StrategyStatus;
  previousAllocation: number;
  newAllocation: number;
  reason: string;
}

export interface CapitalChange {
  bucket: 'ACTIVE_TRADING' | 'BOND_PORTFOLIO' | 'CASH_RESERVES';
  previousPercent: number;
  newPercent: number;
  reason: string;
}

// ---- CIO Agent Types ----

export interface StrategyMetrics {
  strategyType: StrategyType;
  winRateAllTime: number;
  winRateLast20: number;
  avgRMultiple: number;
  maxDrawdownPercent: number;
  totalTrades: number;
  profitFactor: number;
  ruleAdherencePercent: number;
  currentAllocationPercent: number;
  positionSizePerTrade: number;
  status: StrategyStatus;
  grade: StrategyGrade;
  lastGradeDate: Date;
  graduationDate?: Date;
  consecutiveLosses: number;
}

export interface AllocationReport {
  date: Date;
  strategyGrades: StrategyMetrics[];
  capitalAllocation: CapitalAllocation;
  changes: StrategyChange[];
  positionSizeUpdates: PositionSizeUpdate[];
  cioNotes: string;
  nextReviewDate: Date;
}

export interface PositionSizeUpdate {
  strategyType: StrategyType;
  previousSize: number;
  newSize: number;
  maxLossPerTrade: number;
  reason: string;
}

// ---- Risk Committee Types ----

export interface RiskEvent {
  id: string;
  timestamp: Date;
  eventType: RiskEventType;
  severity: ViolationSeverity;
  triggerValue: string;
  actionTaken: string;
  resolution?: string;
  preventionStrategy?: string;
}

export interface DrawdownStatus {
  currentPercent: number;
  peakEquity: number;
  currentEquity: number;
  level: 'NORMAL' | 'WARNING' | 'DANGER' | 'CRITICAL' | 'EMERGENCY';
}

export interface LossStreakStatus {
  overallStreak: number;
  strategyStreaks: Map<StrategyType, number>;
  last10Outcomes: ('WIN' | 'LOSS' | 'BREAKEVEN')[];
  lossesInLast10: number;
}

export interface ThrottleState {
  positionSizeMultiplier: number;
  maxStrategies: number;
  maxOpenTrades: number;
  enhancedValidation: boolean;
  reason: string;
}

export interface ModeHistory {
  timestamp: Date;
  fromMode: OperatingMode;
  toMode: OperatingMode;
  reason: string;
  keyMetrics: {
    drawdown: number;
    winRate: number;
    lossStreak: number;
    vix: number;
  };
  duration?: number; // ms in previous mode
}

// ---- Risk Committee Rules ----

export interface RiskCommitteeConfig {
  // Loss streak thresholds
  defensiveLossStreak: number;     // Default: 3
  standDownLossStreak: number;     // Default: 5 in 10
  strategyPauseLossStreak: number; // Default: 3

  // Drawdown thresholds
  alertDrawdown: number;           // Default: 5%
  defensiveDrawdown: number;       // Default: 10%
  standDownDrawdown: number;       // Default: 15%
  emergencyDrawdown: number;       // Default: 20%
  strategyKillDrawdown: number;    // Default: 25%

  // Volatility thresholds (VIX)
  normalVix: number;               // Default: 15
  monitorVix: number;              // Default: 20
  elevatedVix: number;             // Default: 25
  standDownVix: number;            // Default: 30

  // Throttling
  loss3Multiplier: number;         // Default: 0.5 (50% size)
  loss4Multiplier: number;         // Default: 0.25 (25% size)
  defensiveMaxStrategies: number;  // Default: 1
  normalMaxStrategies: number;     // Default: 2

  // Time restrictions
  preNewsBlackoutMinutes: number;  // Default: 15
  endOfDayBufferMinutes: number;   // Default: 30
}
