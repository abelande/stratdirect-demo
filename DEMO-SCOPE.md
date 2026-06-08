# Demo Scope — StratDirect Terminal

A stripped, public-facing build of the strat4U trading terminal: an 11-page React +
FastAPI app for strategy backtesting, walk-forward, and **paper** execution.
Demo URL: `<terminal.example.com>`

## What's real
- The full **React 19 + Vite** frontend (11 pages: dashboard, strategies, backtest,
  walk-forward, comparison, account hub, execution, settings, …) and the **FastAPI**
  backend (strategy registry, backtest engine, walk-forward, comparison, audit, ws).
- **3 self-contained strategies:** RSI crossover, LT MA crossover, Master ORB.
- Leakage-free **walk-forward** + feature pipeline — the `cv` + `features` modules are
  **vendored** into `vendor/myquantlab/` (the same modules published in the Matrix Lab demo).
- **Paper broker** — in-memory fills, no live execution.

## What's stripped / changed
- **Live broker connectors removed** — Robinhood + ProjectX connectors deleted;
  execution is **locked to paper** (`connect_broker` always returns a paper broker).
- **The ML ensemble strategy removed** (`example_ensemble_ml` + `inference`) — it depended
  on myquantlab's trained models, which are not shipped.
- **`.env` + `data/settings.db` not shipped** — all RH / ProjectX credentials and the
  settings secret key are withheld (placeholders in `.env.example`).
- **No external data dependency** — `data_service` reads bundled **synthetic OHLCV CSVs**
  (`data/*.csv`, deterministic); the myquantlab path is repointed to the vendored copy.

## What runs
- `python -m uvicorn backend.main:app` serves both the **built React app** (from
  `frontend/dist/`) and the API on one origin; the frontend calls `/api/v1`.
- Backtest / walk-forward run on the bundled synthetic tickers (AAPL, MSFT, NQ, BTC, SPY).

## Credentials rotated
- The original `.env` (Robinhood + ProjectX creds, settings secret) is withheld and was
  **rotated at the provider** before this public build.

## Contact
[email] · [LinkedIn]
