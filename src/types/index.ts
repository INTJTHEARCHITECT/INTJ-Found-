// ==============================================
// INTJ-Found AI Portfolio System - Core Types
// ==============================================

// ---- Enums ----

export enum Bias {
  BULLISH = 'BULLISH',
  BEARISH = 'BEARISH',
  NEUTRAL = 'NEUTRAL',
}

export enum Confidence {
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export enum Zone {
  PREMIUM = 'PREMIUM',
  DISCOUNT = 'DISCOUNT',
  EQUILIBRIUM = 'EQUILIBRIUM',
}

export enum Timeframe {
  MONTHLY = 'M',
  WEEKLY = 'W',
  DAILY = 'D',
  FOUR_HOUR = '4H',
  ONE_HOUR = '1H',
  FIFTEEN_MIN = '15M',
  FIVE_MIN = '5M',
  ONE_MIN = '1M',
}

export enum Session {
  ASIA = 'ASIA',
  LONDON = 'LONDON',
  NEW_YORK = 'NEW_YORK',
  LONDON_CLOSE = 'LONDON_CLOSE',
}

export enum StrategyType {
  ICT_SMART_MONEY = 'ICT_SMART_MONEY',
  LIQUIDITY_RAID = 'LIQUIDITY_RAID',
  ORDER_BLOCK = 'ORDER_BLOCK',
  BREAKER_BLOCK = 'BREAKER_BLOCK',
  FAIR_VALUE_GAP = 'FAIR_VALUE_GAP',
  BOND_PORTFOLIO = 'BOND_PORTFOLIO',
}

export enum TradeOutcome {
  WIN = 'WIN',
  LOSS = 'LOSS',
  BREAKEVEN = 'BREAKEVEN',
  OPEN = 'OPEN',
  CANCELLED = 'CANCELLED',
}

export enum ValidationResult {
  VALID = 'VALID',
  INVALID = 'INVALID',
  WAIT = 'WAIT',
  STAND_DOWN = 'STAND_DOWN',
}

export enum RiskStatus {
  APPROVED = 'APPROVED',
  DENIED = 'DENIED',
  SYSTEM_LOCKED = 'SYSTEM_LOCKED',
}

export enum AlertType {
  SETUP_FORMING = 'SETUP_FORMING',
  SETUP_CONFIRMED = 'SETUP_CONFIRMED',
  SETUP_INVALIDATED = 'SETUP_INVALIDATED',
  STAND_DOWN = 'STAND_DOWN',
  SYSTEM_LOCKED = 'SYSTEM_LOCKED',
  TRADE_LOGGED = 'TRADE_LOGGED',
  DAILY_SUMMARY = 'DAILY_SUMMARY',
  WEEKLY_REPORT = 'WEEKLY_REPORT',
}

export enum StructureShift {
  MSS = 'MSS',    // Market Structure Shift
  BOS = 'BOS',    // Break of Structure
  CHOCH = 'CHoCH', // Change of Character
}

export enum PDArrayType {
  ORDER_BLOCK = 'ORDER_BLOCK',
  FAIR_VALUE_GAP = 'FAIR_VALUE_GAP',
  BREAKER_BLOCK = 'BREAKER_BLOCK',
  FLIP_ZONE = 'FLIP_ZONE',
  MITIGATION_BLOCK = 'MITIGATION_BLOCK',
}

export enum StrategyGrade {
  A = 'A',
  B = 'B',
  C = 'C',
  D = 'D',
  F = 'F',
}

export enum AccountType {
  PERSONAL = 'PERSONAL',
  FUNDED = 'FUNDED',
}

export enum LockReason {
  DAILY_LOSS_LIMIT = 'DAILY_LOSS_LIMIT',
  WEEKLY_LOSS_LIMIT = 'WEEKLY_LOSS_LIMIT',
  FUNDED_ONE_AND_DONE = 'FUNDED_ONE_AND_DONE',
  MANUAL_LOCK = 'MANUAL_LOCK',
}

// ---- Interfaces ----

export interface HTFAnalysis {
  id: string;
  timestamp: Date;
  asset: string;
  timeframesAnalyzed: Timeframe[];
  bias: Bias;
  confidence: Confidence;
  drawOnLiquidity: string;
  currentZone: Zone;
  keyPDArrays: PDArray[];
  standDownConditions: string[];
  analysis: string;
  swingHighs: number[];
  swingLows: number[];
  keyLevels: KeyLevel[];
}

export interface PDArray {
  type: PDArrayType;
  price: number;
  zone: Zone;
  timeframe: Timeframe;
  description: string;
  isValid: boolean;
}

export interface KeyLevel {
  price: number;
  label: string;
  type: 'liquidity' | 'structure' | 'pd_array';
  timeframe: Timeframe;
}

export interface ValidationChecklist {
  htfBiasConfirmed: boolean;
  biasConfidenceAtLeastMedium: boolean;
  noStandDownConditions: boolean;
  liquidityTaken: boolean;
  inducementPresent: boolean;
  clearReaction: boolean;
  validPDArray: boolean;
  pdArrayInCorrectZone: boolean;
  pdArrayAlignsWithBias: boolean;
  structureShiftConfirmed: boolean;
  displacementPresent: boolean;
  noConflictingStructure: boolean;
  correctSession: boolean;
  notLowLiquidity: boolean;
  sessionAlignsWithSetup: boolean;
  minimumRR: boolean;
  stopLossLogical: boolean;
  riskLimitsNotExceeded: boolean;
}

export interface ValidationOutput {
  result: ValidationResult;
  checklist: ValidationChecklist;
  violations: string[];
  message: string;
}

export interface ExecutionPlan {
  id: string;
  timestamp: Date;
  strategyType: StrategyType;
  asset: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  stopLossPips: number;
  target1: number;
  target1RR: number;
  target2: number;
  target2RR: number;
  positionSize: number;
  maxLoss: number;
  reasoning: string;
}

export interface RiskAssessment {
  status: RiskStatus;
  reason: string;
  tradeRiskPercent: number;
  tradeRiskDollars: number;
  currentDailyPnL: number;
  remainingDailyRisk: number;
  currentWeeklyPnL: number;
  remainingWeeklyRisk: number;
  openTradeCount: number;
  maxOpenTrades: number;
  accountType: AccountType;
  isLocked: boolean;
  lockReason?: LockReason;
}

export interface RiskLimits {
  maxRiskPerTradePercent: number;
  maxDailyLossDollars: number;
  maxWeeklyLossDollars: number;
  maxOpenTrades: number;
  fundedAccountOneAndDone: boolean;
  minimumRR: number;
}

export interface TradeRecord {
  id: string;
  timestamp: Date;
  strategyType: StrategyType;
  asset: string;
  bias: Bias;
  session: Session;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2?: number;
  plannedRR: number;
  actualRR?: number;
  outcome: TradeOutcome;
  pnlDollars?: number;
  notes: string;
  rulesFollowed: boolean;
  rulesViolated: string[];
  htfAnalysisId: string;
  validationId: string;
  executionPlanId: string;
  screenshotUrls: string[];
  closedAt?: Date;
}

export interface DailyJournal {
  date: Date;
  sessionsReviewed: Session[];
  setupsIdentified: number;
  tradesTaken: TradeRecord[];
  tradesAvoided: { reason: string; asset: string }[];
  rulesFollowed: string[];
  rulesViolated: string[];
  emotionalState: string;
  lessonsLearned: string[];
  tomorrowsFocus: string[];
  dailyPnL: number;
}

export interface StrategyPerformance {
  strategyType: StrategyType;
  totalTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  avgRR: number;
  totalPnL: number;
  bestSetup: string;
  worstSetup: string;
  grade: StrategyGrade;
  period: 'WEEKLY' | 'MONTHLY' | 'ALL_TIME';
  startDate: Date;
  endDate: Date;
}

export interface MistakeRecord {
  id: string;
  date: Date;
  ruleViolated: string;
  reason: string;
  cost: number;
  isRecurring: boolean;
  correctiveAction: string;
  tradeId?: string;
}

export interface BondHolding {
  id: string;
  bondType: string;
  ticker: string;
  purchaseDate: Date;
  maturityDate: Date;
  yieldPercent: number;
  allocationPercent: number;
  rebalanceDate: Date;
  status: 'ACTIVE' | 'MATURED' | 'SOLD';
  accountId: string;
}

export interface Alert {
  type: AlertType;
  asset?: string;
  message: string;
  details: Record<string, unknown>;
  timestamp: Date;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface TradingViewAlert {
  ticker: string;
  exchange: string;
  timeframe: string;
  alertType: string;
  price: number;
  volume?: number;
  message: string;
  timestamp: Date;
  secret?: string;
}

export interface AgentResponse<T = unknown> {
  agentName: string;
  timestamp: Date;
  success: boolean;
  data?: T;
  error?: string;
  processingTimeMs: number;
}

export interface PipelineContext {
  requestId: string;
  alert?: TradingViewAlert;
  htfAnalysis?: HTFAnalysis;
  validation?: ValidationOutput;
  executionPlan?: ExecutionPlan;
  riskAssessment?: RiskAssessment;
  tradeRecord?: TradeRecord;
  alerts: Alert[];
  startedAt: Date;
  completedAt?: Date;
}

export interface SystemState {
  isLocked: boolean;
  lockReason?: LockReason;
  lockTimestamp?: Date;
  dailyPnL: number;
  weeklyPnL: number;
  openTrades: TradeRecord[];
  todaysTrades: TradeRecord[];
  lastAnalysis?: HTFAnalysis;
}
