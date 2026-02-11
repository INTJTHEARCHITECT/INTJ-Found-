# Notion Database Setup Guide

## Prerequisites
1. Notion Pro account
2. Notion Integration created at https://www.notion.so/my-integrations
3. Copy the Integration Token to your `.env` file as `NOTION_API_KEY`

## Step 1: Create Databases

### Database 1: Trading Rules
**Purpose:** Single source of truth for all trading rules

| Property | Type | Options |
|----------|------|---------|
| Rule Name | Title | - |
| Category | Select | HTF, LTF, Risk, Session, Strategy |
| Description | Rich Text | - |
| Non-Negotiable | Checkbox | - |
| Violation Consequence | Rich Text | - |
| Last Updated | Date | - |

**Seed Data:**
- HTF: "No trade without HTF bias" (Non-Negotiable: Yes)
- Risk: "Max 2% risk per trade" (Non-Negotiable: Yes)
- Session: "Only trade London/NY kill zones" (Non-Negotiable: Yes)
- Risk: "No trade below 1:2 R:R" (Non-Negotiable: Yes)
- Risk: "System locks after daily loss limit" (Non-Negotiable: Yes)

### Database 2: Strategy Playbook
**Purpose:** Strategy definitions and parameters

| Property | Type | Options |
|----------|------|---------|
| Strategy Name | Title | - |
| Type | Select | Active Trading, Passive Income |
| Timeframes | Multi-Select | D, 4H, 1H, 15M, 5M |
| Key Concepts | Rich Text | - |
| Entry Rules | Rich Text | - |
| Min R:R | Number | - |
| Risk Per Trade | Number | - |
| Status | Select | Active, Inactive, Under Review |

### Database 3: Trade Log
**Purpose:** Every trade recorded with full details

| Property | Type | Options |
|----------|------|---------|
| Trade ID | Title | - |
| Date | Date | Include time |
| Strategy | Select | ICT_SMART_MONEY, LIQUIDITY_RAID, ORDER_BLOCK, BREAKER_BLOCK, FAIR_VALUE_GAP |
| Asset | Rich Text | - |
| Bias | Select | BULLISH, BEARISH, NEUTRAL |
| Session | Select | ASIA, LONDON, NEW_YORK, LONDON_CLOSE |
| Direction | Select | LONG, SHORT |
| Entry | Number | - |
| Stop Loss | Number | - |
| Take Profit | Number | - |
| Planned R:R | Number | - |
| Actual R:R | Number | - |
| Outcome | Select | WIN, LOSS, BREAKEVEN, OPEN, CANCELLED |
| P&L | Number | - |
| Rules Followed | Checkbox | - |
| Notes | Rich Text | - |

### Database 4: Strategy Performance
**Purpose:** Performance metrics by strategy

| Property | Type | Options |
|----------|------|---------|
| Strategy | Title | - |
| Period | Select | WEEKLY, MONTHLY, ALL_TIME |
| Total Trades | Number | - |
| Win Rate | Number | Format as percent |
| Avg R:R | Number | - |
| Total P&L | Number | Format as currency |
| Grade | Select | A, B, C, D, F |
| Best Setup | Rich Text | - |
| Worst Setup | Rich Text | - |
| Start Date | Date | - |
| End Date | Date | - |

### Database 5: Mistake Tracker
**Purpose:** Track rule violations and recurring mistakes

| Property | Type | Options |
|----------|------|---------|
| Rule Violated | Title | - |
| Date | Date | - |
| Why | Rich Text | - |
| Cost | Number | Format as currency |
| Recurring | Checkbox | - |
| Corrective Action | Rich Text | - |
| Trade ID | Relation | → Trade Log |

### Database 6: Bond Portfolio
**Purpose:** Track fixed income holdings

| Property | Type | Options |
|----------|------|---------|
| Ticker | Title | - |
| Bond Type | Select | Treasury, Corporate, Municipal, TIPS, Agency, I-Bond, CD |
| Purchase Date | Date | - |
| Maturity Date | Date | - |
| Yield | Number | Format as percent |
| Allocation % | Number | Format as percent |
| Rebalance Date | Date | - |
| Status | Select | ACTIVE, MATURED, SOLD |
| Account | Rich Text | - |

### Database 7: Daily Journal
**Purpose:** End-of-day trading journal

| Property | Type | Options |
|----------|------|---------|
| Date | Title | - |
| Sessions Reviewed | Multi-Select | ASIA, LONDON, NEW_YORK, LONDON_CLOSE |
| Setups Identified | Number | - |
| Trades Taken | Number | - |
| Daily P&L | Number | Format as currency |
| Emotional State | Rich Text | - |
| Lessons Learned | Rich Text | - |
| Tomorrow Focus | Rich Text | - |
| Rules Violated | Multi-Select | (Add as needed) |

## Step 2: Share Databases with Integration

For each database:
1. Open the database page
2. Click "..." menu → "Connections"
3. Search for your integration name
4. Click to connect

## Step 3: Copy Database IDs

For each database:
1. Open the database as a full page
2. Copy the URL
3. The database ID is the part between the workspace name and the `?v=` parameter
4. Example: `https://notion.so/workspace/abc123def456...?v=...`
5. The ID is `abc123def456...`

Add each ID to your `.env` file:
```
NOTION_TRADE_LOG_DB=your_id_here
NOTION_STRATEGY_PERFORMANCE_DB=your_id_here
NOTION_MISTAKE_TRACKER_DB=your_id_here
NOTION_BOND_PORTFOLIO_DB=your_id_here
NOTION_DAILY_JOURNAL_DB=your_id_here
NOTION_TRADING_RULES_DB=your_id_here
NOTION_STRATEGY_PLAYBOOK_DB=your_id_here
```

## Step 4: Verify Connection

Run the health check:
```bash
npm run dev
# Then visit http://localhost:3000/health
```

If Notion is connected, you'll see the connection status in the logs.
