---
title: MacroEdge · Macro Research
description: A signal board, gold decisions and net-liquidity percentiles — synced every trading day, fully charted, my own investment dashboard.
---

## What question it answers

**"What state is the market in right now?"** MacroEdge (Macro Research) is my macro investment research terminal at [macroedge.soulcreator.cn](https://macroedge.soulcreator.cn). It wires the macro framework straight into daily data: refreshed before every session, turning "what state is the market in" into a signal board readable at a glance.

## How to read it

1. **Start with the conclusion** — the [signal board](https://macroedge.soulcreator.cn/signal-board) weights multiple signals into one 0–100 score and shows the current lean and its evidence.
2. **Then the drivers** — [global liquidity](https://macroedge.soulcreator.cn/indicators/global-liquidity), [macro regime](https://macroedge.soulcreator.cn/signals/regime) and [credit stress](https://macroedge.soulcreator.cn/analysis/credit-stress).
3. **Finally single assets** — whether gold is expensive, whether the curve is inverted, whether inflation expectations stay anchored.
4. Short on time? The [weekly summary](https://macroedge.soulcreator.cn/weekly) aggregates everything in one page.

## Core modules

- **Signal board** — gold, liquidity, macro regime, credit and curve signals weighted into one composite score. One page shows the market's overall lean.
- **Gold decisions** — gold-dollar correlation, two-factor pricing residuals, central bank buying and momentum cross-checked to answer "is gold expensive right now" rather than "should I buy".
- **Macro regime** — regime identification with risk anomalies flagged and S&P 500 forward returns in the same regime for reference.
- **Global liquidity** — Fed / ECB / BOJ balance sheets and net liquidity, layered with SOFR, tracking the global funding rhythm.
- **Theme analysis** — yield curve, inflation expectations, credit stress, cross-asset links and macro consistency, each on its own page.

## Data & method

- Standalone scripts pull from yfinance, FRED and gold-api; GitHub Actions fetches and writes to the database every trading day.
- What you see is the latest session's snapshot. Every chart carries its source and as-of date; missing data stays empty.
- How net liquidity is computed, how the five signals are weighted and how regimes are called — all in the [method notes](https://macroedge.soulcreator.cn/method).

## Limits of use

A decision-support tool built for myself: public read-only, no accounts, no subscriptions, no stock picks. It outputs data and state reads, not investment advice, and promises no returns.
