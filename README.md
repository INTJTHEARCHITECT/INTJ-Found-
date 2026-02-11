# Love Yours Trading Desk

**Love Yours Luxury - AI Trading Company**

Multi-strategy AI portfolio management system using ICT Smart Money Concepts, mechanical trade validation, automated risk management, and a 3-layer isolation protocol.

## Architecture

```
                        GOVERNANCE LAYER
                    ┌───────────────────────┐
                    │    CEO Agent          │ <-- OUTRANKS ALL
                    │    (Operating Mode)   │
                    └──────────┬────────────┘
                               │
                    ┌──────────┴────────────┐
               ┌────┤   CIO Agent          │
               │    │   (Strategy Alloc)    │
               │    └───────────────────────┘
               │
    ┌──────────┴───────────────────────────────┐
    │         RISK COMMITTEE (HARDCODED)        │
    │  Drawdown / Loss Streak / VIX / Exposure  │
    │         NOT negotiable. EVER.             │
    └──────────┬───────────────────────────────┘
               │
               ▼   TRADING OPERATIONS LAYER
    ┌──────────────────────────────────────────┐
    │                                          │
    │  TradingView → Agent 1 (HTF Analyst)     │
    │                  Can VETO                │
    │              → Agent 2 (Validator)        │
    │                  Can VETO                │
    │              → Agent 3 (LTF Execution)    │
    │              → Agent 4 (Risk Protector)   │
    │                  Can VETO                │
    │              → Agent 5 (Journal)          │
    │              → Agent 6 (Alert → Discord)  │
    │                                          │
    └──────────────────────────────────────────┘
```

### Operating Modes (CEO Controlled)

| Mode | Trading | Position Size | Max Strategies | Trigger |
|------|---------|--------------|----------------|---------|
| **ACTIVE** | All approved | Normal (1.0x) | 2 | Normal conditions |
| **DEFENSIVE** | Best only | 50% (0.5x) | 1 | DD>=10%, 3+ losses, WR<40%, VIX>25 |
| **STAND-DOWN** | NONE | 0% | 0 | DD>=15%, 5/10 losses, violations, VIX>30 |

### 8-Agent System

| Agent | Role | Authority |
|-------|------|-----------|
| **CEO** | Operating mode, kill switches | **SUPREME** |
| **CIO** | Strategy grades, capital allocation | Reports to CEO |
| **1. HTF Analyst** | Top-down analysis (D->4H->1H) | **VETO POWER** |
| **2. Trade Validator** | 18-point mechanical checklist | **VETO POWER** |
| **3. LTF Execution** | Entry/SL/TP, position sizing | After approval only |
| **4. Risk Protector** | Hard limit enforcement, locking | **VETO POWER** |
| **5. Journal Agent** | Logging, patterns, grading | Records only |
| **6. Alert Agent** | Discord notifications | Communicates only |

### Risk Committee (Hardcoded - NOT an agent)

| Metric | Warning | Defensive | Stand-Down | Emergency |
|--------|---------|-----------|------------|-----------|
| Drawdown | 5% | 10% | 15% | 20% |
| Loss Streak | - | 3 consecutive | 5 in 10 | - |
| VIX | 20 | 25 | 30 | - |

## 3-Layer Isolation Protocol

```
Layer 1: Notion Workspace     → Dedicated integration token
Layer 2: Claude Project        → Isolated project with boundary instructions
Layer 3: n8n Automation        → Separate credentials per system
```

No data leaks between businesses. See `config/isolation.md` for full protocol.

## Setup

### Prerequisites
- Node.js 18+
- Notion Pro account with dedicated integration
- Discord server with webhooks
- TradingView (free or Pro)

### Installation

```bash
git clone <repo-url>
cd INTJ-Found-
npm install
cp .env.example .env
# Edit .env with your TRADING-SPECIFIC credentials
npm run dev
```

### Notion Database Setup
Follow `config/notion-setup.md` to create all 11 databases:
- CEO Dashboard, Strategy Performance, Capital Allocation Log
- Risk Events, Mode History
- Trade Log, Daily Journal, Mistake Tracker
- Trading Rules, Strategy Playbook, Bond Portfolio

### n8n Workflows
Import from `n8n-workflows/`:
- `ceo-morning-check.json` - Daily 6 AM operating mode review
- `tradingview-to-ceo.json` - Alert -> CEO gate -> HTF analysis
- `alert-processing.json` - Full agent pipeline
- `daily-journal.json` - Nightly journal + daily reset
- `weekly-performance.json` - Sunday performance report

### Docker Deployment

```bash
docker-compose up -d
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check + risk summary |
| GET | `/status` | Full system status |
| POST | `/webhook/tradingview` | TradingView alerts |
| POST | `/system/unlock` | Manual system unlock |
| POST | `/system/reset-daily` | Reset daily P&L |
| POST | `/journal/daily` | Trigger daily journal |
| POST | `/journal/weekly` | Trigger weekly analysis |
| GET | `/template/tradingview` | TradingView alert template |

## Trading Strategies

### Active Trading
- **ICT Smart Money** - Liquidity, PD Arrays, Structure shifts
- **Liquidity Raids** - Turtle Soup / SFP after sweeps
- **Order Blocks** - OB reversals at key structure
- **Breaker Blocks** - Failed OB, change in delivery
- **Fair Value Gaps** - Inefficiency rebalancing in P/D zones

### Passive Income
- **Bond Portfolio** - Laddered across 7+ types, 15 accounts

## Non-Negotiable Rules

1. No trade without HTF bias
2. No trade without liquidity taken
3. No trade without valid PD array
4. No trade without structure shift
5. No trade outside session alignment
6. No trade below 1:2 R:R
7. No trade exceeding risk limits
8. No exceptions to funded account rules
9. CEO mode overrides everything
10. Risk Committee rules are hardcoded

## Project Structure

```
├── config/
│   ├── agent-prompts/          # All agent system prompts (9 files)
│   ├── isolation.md            # 3-Layer Isolation Protocol
│   └── notion-setup.md         # Notion database setup guide
├── src/
│   ├── agents/                 # 8 agent modules
│   │   ├── ceo-agent.ts        # CEO Governance Agent
│   │   ├── cio-agent.ts        # CIO Allocation Agent
│   │   ├── htf-analyst.ts      # Agent 1: HTF Strategy Analyst
│   │   ├── trade-validator.ts  # Agent 2: Trade Validator
│   │   ├── ltf-execution.ts    # Agent 3: LTF Execution
│   │   ├── risk-protector.ts   # Agent 4: Risk Protector
│   │   ├── journal-agent.ts    # Agent 5: Journal & Memory
│   │   └── alert-agent.ts      # Agent 6: Alert & Communication
│   ├── core/
│   │   ├── base-agent.ts       # Base agent class
│   │   └── orchestrator.ts     # Pipeline orchestrator
│   ├── integrations/
│   │   ├── notion/client.ts    # Notion API
│   │   ├── discord/webhook.ts  # Discord webhooks
│   │   └── tradingview/        # TradingView alerts
│   ├── risk/
│   │   ├── engine.ts           # Risk management engine
│   │   └── risk-committee.ts   # Hardcoded risk rules
│   ├── types/
│   │   ├── index.ts            # Core types
│   │   └── governance.ts       # Governance types
│   ├── config/default.ts       # Configuration loader
│   ├── utils/                  # Logger + helpers
│   └── index.ts                # Entry point + HTTP server
├── n8n-workflows/              # 5 n8n workflow configs
├── tests/                      # Test suites
├── docker-compose.yml          # Docker deployment
├── Dockerfile                  # Container build
└── .env.example                # Environment template
```

## Philosophy

- **Protection over profits**
- **Discipline over discretion**
- **Process over outcomes**
- **Learning over ego**
