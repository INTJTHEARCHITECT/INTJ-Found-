import { v4 as uuidv4 } from 'uuid';
import { Session, Zone } from '../types';

export function generateId(): string {
  return uuidv4();
}

export function getCurrentSession(): Session {
  const now = new Date();
  const utcHour = now.getUTCHours();

  // Session windows in UTC
  if (utcHour >= 0 && utcHour < 8) return Session.ASIA;
  if (utcHour >= 7 && utcHour < 12) return Session.LONDON;
  if (utcHour >= 12 && utcHour < 17) return Session.NEW_YORK;
  if (utcHour >= 15 && utcHour < 17) return Session.LONDON_CLOSE;
  return Session.ASIA; // Default fallback to Asia for off-hours
}

export function isKillZone(): boolean {
  const now = new Date();
  const utcHour = now.getUTCHours();
  const utcMin = now.getUTCMinutes();
  const timeDecimal = utcHour + utcMin / 60;

  // London Kill Zone: 02:00-05:00 EST = 07:00-10:00 UTC
  if (timeDecimal >= 7 && timeDecimal <= 10) return true;
  // NY Kill Zone: 07:00-10:00 EST = 12:00-15:00 UTC
  if (timeDecimal >= 12 && timeDecimal <= 15) return true;

  return false;
}

export function determinePremiumDiscount(
  currentPrice: number,
  swingHigh: number,
  swingLow: number
): Zone {
  const range = swingHigh - swingLow;
  const equilibrium = swingLow + range * 0.5;
  const premiumThreshold = swingLow + range * 0.5;

  if (currentPrice > premiumThreshold + range * 0.1) return Zone.PREMIUM;
  if (currentPrice < premiumThreshold - range * 0.1) return Zone.DISCOUNT;
  return Zone.EQUILIBRIUM;
}

export function calculateOTE(swingHigh: number, swingLow: number): { low: number; high: number } {
  const range = swingHigh - swingLow;
  return {
    low: swingHigh - range * 0.79,  // 79% retracement
    high: swingHigh - range * 0.62, // 62% retracement
  };
}

export function calculateRR(
  entry: number,
  stopLoss: number,
  takeProfit: number
): number {
  const risk = Math.abs(entry - stopLoss);
  const reward = Math.abs(takeProfit - entry);
  if (risk === 0) return 0;
  return Math.round((reward / risk) * 100) / 100;
}

export function calculatePositionSize(
  accountBalance: number,
  riskPercent: number,
  entryPrice: number,
  stopLossPrice: number,
  pipValue: number = 10 // Default for standard lot
): number {
  const riskAmount = accountBalance * (riskPercent / 100);
  const stopLossPips = Math.abs(entryPrice - stopLossPrice) * 10000; // For forex pairs
  if (stopLossPips === 0 || pipValue === 0) return 0;
  const lots = riskAmount / (stopLossPips * pipValue);
  return Math.round(lots * 100) / 100; // Round to 2 decimals
}

export function pipsDistance(price1: number, price2: number, isJPY: boolean = false): number {
  const multiplier = isJPY ? 100 : 10000;
  return Math.round(Math.abs(price1 - price2) * multiplier * 10) / 10;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount);
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function isMarketOpen(): boolean {
  const now = new Date();
  const day = now.getUTCDay();
  // Forex market closed Saturday (6) and most of Sunday (0)
  if (day === 6) return false;
  if (day === 0 && now.getUTCHours() < 22) return false;
  // Friday close at 22:00 UTC
  if (day === 5 && now.getUTCHours() >= 22) return false;
  return true;
}

export function startOfDay(date: Date = new Date()): Date {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function startOfWeek(date: Date = new Date()): Date {
  const d = new Date(date);
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - day + 1); // Monday
  d.setUTCHours(0, 0, 0, 0);
  return d;
}
