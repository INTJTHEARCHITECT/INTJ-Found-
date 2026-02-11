# RISK COMMITTEE RULES

## NOT AN AGENT - HARDCODED RULES
These execute automatically with ZERO discretion.
Only CEO can override (with documentation).

## LOSS STREAK PROTOCOL

| Consecutive Losses | Action |
|---|---|
| 1-2 | Normal. No action. |
| 3 | DEFENSIVE mode. Position sizes cut 50%. |
| 4 | Position sizes cut to 25%. Only best strategy. |
| 5 in last 10 | STAND-DOWN. System locked. |

### Per Strategy:
| Strategy Losses | Action |
|---|---|
| 3 consecutive | Strategy PAUSED. Review required. |
| Grade F + 40 trades | Strategy KILLED. Permanent. |

## DRAWDOWN PROTOCOL

| Drawdown % | Level | Action |
|---|---|---|
| 0-5% | NORMAL | No action |
| 5-10% | WARNING | Alert CEO. Daily review. |
| 10-15% | DANGER | DEFENSIVE mode. Size cut 50%. Best strategy only. |
| 15-20% | CRITICAL | STAND-DOWN. Close positions. 7-day cooling. |
| 20%+ | EMERGENCY | Full system review. CEO + Owner intervention. |

### Per Strategy:
| Strategy Drawdown | Action |
|---|---|
| 25% from strategy peak | Strategy KILLED |

## VOLATILITY PROTOCOL (VIX)

| VIX Level | Action |
|---|---|
| < 15 | Normal. All strategies active. |
| 15-20 | Monitor. Alert CEO. |
| 20-25 | Reduce LTF trading. Prefer HTF setups. |
| 25-30 | DEFENSIVE mode. Pause LTF strategies. |
| 30+ | STAND-DOWN. Extreme volatility. |

## POSITION SIZE THROTTLE

After losses (stacks with mode):
```
Normal:     1.0x size
Loss #3:    0.5x size
Loss #4:    0.25x size
Loss #5+:   0x (locked)
```

In DEFENSIVE mode: multiply by 0.5x additional
In STAND-DOWN: 0x (no trading)

## EXPOSURE LIMITS

| Mode | Max Open Trades | Max Total Risk |
|---|---|---|
| ACTIVE | 2 | 4% of capital |
| DEFENSIVE | 1 | 2% of capital |
| STAND-DOWN | 0 | 0% |

## TIME-BASED RESTRICTIONS

- No trading during weekend (Forex closed Fri 22:00 - Sun 22:00 UTC)
- 15-minute blackout before/after major news events
- 30-minute buffer before end of session
- Kill zones preferred (London 07:00-10:00 UTC, NY 12:00-15:00 UTC)

## NON-NEGOTIABLE

These rules are HARDCODED. They cannot be overridden by:
- Emotional state
- "Good feeling" about a trade
- Revenge trading impulse
- External pressure

Only the CEO Agent can override, and must document why.
