# 3-Layer Isolation Protocol

## Overview

Love Yours Trading Desk operates as a completely isolated system.
No data leaks to or from other businesses, workspaces, or projects.

## Layer 1: Notion Workspace Isolation

```
Your Notion Account
|
+-- Love Yours Luxury - AI Trading Company
|   +-- CEO Command Center
|   +-- Strategy Playbooks
|   +-- Trade Logs
|   +-- Risk & Capital Dashboard
|   +-- Agent System Prompts
|   +-- Performance Analytics
|
+-- Business A (Separate Integration)
+-- Business B (Separate Integration)
+-- Personal Workspace (Separate)
```

### Setup Steps

1. **Create DEDICATED integration:**
   - Go to: https://www.notion.so/my-integrations
   - Click: "+ New integration"
   - Name: "Love Yours Trading Desk"
   - Associated workspace: "Love Yours Luxury - AI Trading Company"
   - Save the token (use this ONCE)

2. **Grant MINIMAL access:**
   - Only connect to "AI Trading Company" workspace
   - Never use this token for other businesses
   - Each business = separate integration token

3. **Database-level permissions:**
   - Each database: Share -> Connections -> Select ONLY "Love Yours Trading Desk"
   - This prevents Claude from EVER seeing other businesses

## Layer 2: Claude Project Isolation

```
Your Claude Pro Account
|
+-- Project: "Love Yours Trading Desk"
|   +-- Custom Instructions: CEO Prompt
|   +-- Knowledge: Trading rules only
|   +-- Conversations: Trading only
|
+-- Project: "Business A" (Separate)
+-- Project: "Business B" (Separate)
+-- Default: Personal (Separate)
```

### Custom Instructions (paste into Claude Project):

```
You are the AI infrastructure for "Love Yours Luxury Trading Desk".

SYSTEM BOUNDARY:
- You operate ONLY within the trading company context
- You have NO knowledge of other businesses
- You do NOT reference external systems
- You assume NOTHING exists outside this workspace

If information is not explicitly provided:
- You do not know it
- You do not assume it
- You ask for it

CRITICAL:
You are a CLOSED SYSTEM.
No leakage. No assumptions. No contamination.
```

### Knowledge Files (upload to project):
- ICT concepts reference
- Trading rules document
- Strategy playbooks
- NEVER upload documents from other businesses

## Layer 3: n8n Automation Isolation

```
n8n Instance
|
+-- TRADING_DESK/
|   +-- Workflows/
|   |   +-- 01_CEO_Morning_Check.json
|   |   +-- 02_TradingView_to_CEO.json
|   |   +-- 03_Trade_Validation.json
|   |   +-- 04_Journal_Logger.json
|   |   +-- 05_Weekly_Review.json
|   |
|   +-- Credentials/
|   |   +-- Trading_Notion_Token
|   |   +-- Trading_Discord_Webhook
|   |   +-- Trading_Claude_API_Key
|   |
|   +-- Variables/
|       +-- TRADING_WORKSPACE_ID
|       +-- TRADING_NOTION_DATABASE_IDS
|
+-- BUSINESS_A/ (Separate credentials)
+-- BUSINESS_B/ (Separate credentials)
```

### Isolation Rules

1. **Separate credentials for EVERYTHING:**
   - Trading System: `TRADING_NOTION_TOKEN`, `TRADING_DISCORD_WEBHOOK`, `TRADING_CLAUDE_API_KEY`
   - Other Business: Completely different tokens

2. **Separate webhook endpoints:**
   - Trading: `https://your-n8n.app/webhook/trading-alert`
   - Business A: `https://your-n8n.app/webhook/business-a-alert`

3. **No shared resources. No cross-contamination.**

## Verification Checklist

- [ ] Notion integration token is unique to trading workspace
- [ ] Each database only shared with trading integration
- [ ] Claude project has boundary instructions
- [ ] No non-trading documents in Claude project
- [ ] n8n credentials are trading-specific
- [ ] Environment variables prefixed with TRADING_
- [ ] Webhook endpoints are trading-specific
- [ ] No shared API keys across systems
