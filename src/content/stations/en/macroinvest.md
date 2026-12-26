---
title: Investment Platform · MacroInvest
description: Seven strategy engines (DCA, regime, vol target, valuation, sentiment, drift, earnings) share one paper executor and turn a macro view into a target-weight table.
---

## What question it answers

**"How does a macro view become position sizes?"** Investment Platform (MacroInvest) is my strategy research and smart-advisor system, live at [macroinvest.soulcreator.cn](https://macroinvest.soulcreator.cn): a view of the macro environment is written into rules, the rules output a target-weight table, and one shared paper executor carries it out. It doesn't forecast price levels — it answers "by these rules, how much exposure and in what mix right now".

## How it runs

```
Data (FRED / yfinance / multpl / OpenNews)
        ↓
Seven strategy engines
        ↓
One target-weight table
        ↓
Shared executor → paper / shadow / real ledgers
        ↓
Backtest lab + web dashboard
```

## The seven engines

- **Regime (core)** — five signals weighted by percentile into one score: liquidity (Fed balance sheet, 13-week change) 24%, volatility (VIX level 70% + 1-month trend 30%) 24%, rates (10Y yield, 13-week change) 16%, trend (S&P 500 vs 200-day MA) 16%, credit (high-yield spread level 70% + 13-week change 30%) 20%. The score drives total exposure through a three-state hysteresis; a Sahm rule gate (3-month average unemployment − 12-month low ≥ 0.5pp) caps exposure back to the risk-off band when triggered.
- **DCA** — a fixed amount injected every Friday, bought at the current target weights.
- **Vol target** — above the target 21-day realized volatility, exposure is scaled down proportionally; no leverage.
- **Valuation anchor** — a ±10% tilt from the rolling CAPE percentile: buy less when expensive, more when cheap.
- **Sentiment** — the same contrarian tilt from the rolling percentile of news net breadth (AI-labelled long/short, 50 = neutral); off until enough readings accumulate.
- **Drift** — rebalance a name only when its weight drifts past the threshold, avoiding fee-churning small orders.
- **Earnings** — weight × 0.5 for 2 days before earnings, restored 1 day after.

## Execution & validation

- The shared executor prices each trade (half-spread + √impact × ADV20), enforces a $20 minimum order and pays interest on cash at the 3-month T-bill rate.
- One executor, separate ledgers: paper, shadow (running on the real deposit schedule) and real.
- The backtest lab outputs equity and score bands, five-signal decomposition, rolling Sharpe, bootstrap intervals, forward distribution, sensitivity grids, walk-forward out-of-sample checks and ablations.

## Data & method

- Sources: FRED, yfinance (prices and earnings dates), multpl.com (CAPE), OpenNews (news sentiment).
- Every parameter lives in `config/strategy.json`; rules and weights are auditable and reproducible.
- Backtests overfit; walk-forward and ablation exist to constrain that.
- Output is a state read — "how much exposure by these rules" — not trading signals, not stock picks.

## Where to find it

Open the live dashboard at [macroinvest.soulcreator.cn](https://macroinvest.soulcreator.cn), or browse code and backtests on GitHub: [github.com/mnigc/macroinvest](https://github.com/mnigc/macroinvest).
