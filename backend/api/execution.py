"""Module 4: Execution Terminal API endpoints."""

from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from backend.config import settings
from backend.models.schemas import (
    BrokerConnectRequest,
    ExecutionStartRequest,
    ExecutionStatus,
)

router = APIRouter(prefix="/execution", tags=["execution"])

FUTURES_TICKERS = {"ES", "NQ", "SI", "GC", "CL", "ZB"}


def _resolve_account_id_for_mode(exec_mode: str) -> Optional[int]:
    """Pick the right ProjectX account ID based on execution mode.

    Modes:
      "paper"   → TradingView paper connector (no ProjectX account ID)
      "livesim" → PRAC-V2 account (PROJECTX_LIVESIM_ACCOUNT_ID)
      "live"    → EXPRESS-V2 account (PROJECTX_LIVE_ACCOUNT_ID)
    """
    if exec_mode == "paper":
        return None  # TradingView paper — no ProjectX account
    if exec_mode == "livesim" and settings.projectx_livesim_account_id:
        return settings.projectx_livesim_account_id
    if exec_mode == "live" and settings.projectx_live_account_id:
        return settings.projectx_live_account_id
    return settings.projectx_account_id  # fallback


@router.get("/brokers")
async def list_brokers() -> list:
    """List available brokers."""
    return [
        {
            "id": "robinhood",
            "name": "Robinhood",
            "description": "Stocks & crypto via Robinhood",
            "asset_classes": ["stocks", "crypto"],
            "credential_fields": ["username", "password", "mfa_code"],
        },
        {
            "id": "projectx",
            "name": "TopStepX / ProjectX",
            "description": "CME futures via ProjectX Gateway API",
            "asset_classes": ["futures"],
            "credential_fields": ["username", "api_key"],
        },
    ]


@router.post("/connect")
async def connect_broker(body: BrokerConnectRequest, request: Request) -> dict:
    """Connect to broker (paper, Robinhood, or ProjectX)."""
    execution_svc = request.app.state.execution_service

    broker_type = body.broker_type.value if body.broker_type else "robinhood"

    # TradingView paper connector — no credentials needed
    if broker_type == "tradingview":
        result = await execution_svc.connect_broker(
            {}, paper_mode=True, broker_type="tradingview"
        )
        if result.get("status") == "error":
            raise HTTPException(400, result.get("message", "Connection failed"))
        return result

    # If caller explicitly requested paper mode, skip credential merging
    if body.paper_mode is True:
        result = await execution_svc.connect_broker(
            {}, paper_mode=True, broker_type=broker_type
        )
        if result.get("status") == "error":
            raise HTTPException(400, result.get("message", "Connection failed"))
        return result

    # Look up credentials for this specific broker (per-broker dict, DB fallback)
    all_creds = getattr(request.app.state, "broker_credentials", {}) or {}
    stored = all_creds.get(broker_type, {}) if isinstance(all_creds, dict) else {}

    # Fallback: load from DB if not in memory
    if not stored.get("username"):
        db = getattr(request.app.state, "settings_db", None)
        if db:
            stored = db.load_broker_credentials(broker_type) or {}

    if broker_type == "projectx":
        credentials = {
            "username": body.username or stored.get("username", ""),
            "api_key": body.api_key or stored.get("api_key", ""),
            "prefer_simulated": body.prefer_simulated,
            "account_id": body.account_id or stored.get("account_id") or settings.projectx_account_id or settings.projectx_livesim_account_id,
        }
        paper_mode = not (credentials["username"] and credentials["api_key"])
    else:
        credentials = {
            "username": body.username or stored.get("username", ""),
            "password": body.password or stored.get("password", ""),
            "mfa_code": body.mfa_code or stored.get("mfa_code", ""),
        }
        paper_mode = not (credentials["username"] and credentials["password"])

    result = await execution_svc.connect_broker(
        credentials, paper_mode=paper_mode, broker_type=broker_type
    )

    if result.get("status") == "error":
        raise HTTPException(400, result.get("message", "Connection failed"))

    return result


@router.get("/status", response_model=ExecutionStatus)
async def get_execution_status(request: Request) -> ExecutionStatus:
    """Get current execution status."""
    execution_svc = request.app.state.execution_service
    status = execution_svc.get_status()

    if status["is_connected"] and execution_svc._broker:
        try:
            status["account_value"] = await execution_svc._broker.get_account_value()
        except Exception:
            pass

    return ExecutionStatus(**status)


@router.get("/account-summary")
async def get_account_summary(request: Request) -> dict:
    """Return account details for the connected broker."""
    execution_svc = request.app.state.execution_service

    defaults = {
        "connected": False,
        "broker_type": "paper",
        "account_name": "",
        "simulated": True,
        "balance": 0.0,
        "mll": 0.0,
        "rpnl": 0.0,
        "upnl": 0.0,
        "open_positions": 0,
        "daily_trades": 0,
    }

    broker = execution_svc._broker
    if not broker or not broker.is_connected():
        return defaults

    # Balance
    try:
        balance = await broker.get_account_value()
    except Exception:
        balance = 0.0

    # Positions & unrealized P&L
    try:
        positions = await broker.get_positions()
        upnl = sum(p.get("unrealized_pnl", 0.0) for p in positions)
        open_positions = len(positions)
    except Exception:
        positions = []
        upnl = 0.0
        open_positions = 0

    # Account name & simulated flag
    from backend.connectors.projectx_connector import ProjectXConnector
    from backend.connectors.tradingview_paper_connector import TradingViewPaperConnector

    account_name = ""
    simulated = True
    if isinstance(broker, ProjectXConnector):
        # Try to get the canonical account name from ProjectX (e.g. PRAC-V2-xxx)
        raw_name = getattr(broker, "_account_name", None)
        if not raw_name:
            acct_id = broker._account_id
            if acct_id == settings.projectx_livesim_account_id:
                raw_name = f"PRAC-V2-{acct_id}"
            elif acct_id == settings.projectx_live_account_id:
                raw_name = f"EXPRESS-V2-{acct_id}"
            else:
                raw_name = f"ProjectX-{acct_id or '?'}"
        account_name = raw_name
        simulated = getattr(broker, "_account_simulated", True)
    elif isinstance(broker, TradingViewPaperConnector):
        account_name = "TradingView-Paper"
        simulated = True
    else:
        account_name = execution_svc._broker_type.capitalize()
        simulated = execution_svc._broker_type == "paper"

    # Risk guardian fields
    rpnl = 0.0
    mll = 0.0
    daily_trades = 0
    rg = execution_svc._risk_guardian
    if rg:
        rpnl = getattr(rg, "daily_pnl", 0.0)
        mll = getattr(rg, "trailing_drawdown", 0.0)
        daily_trades = getattr(rg, "daily_trade_count", 0)

    return {
        "connected": True,
        "broker_type": execution_svc._broker_type,
        "account_name": account_name,
        "simulated": simulated,
        "balance": balance,
        "mll": mll,
        "rpnl": rpnl,
        "upnl": round(upnl, 2),
        "open_positions": open_positions,
        "daily_trades": daily_trades,
    }


@router.post("/start")
async def start_trading(body: ExecutionStartRequest, request: Request) -> dict:
    """Start the trading loop."""
    execution_svc = request.app.state.execution_service
    registry = request.app.state.strategy_registry

    strategy = registry.get(body.strategy_id)
    if not strategy:
        raise HTTPException(404, f"Strategy '{body.strategy_id}' not found")

    base_ticker = body.ticker.split("_")[0].upper()

    # Only block futures on Robinhood live — ProjectX is futures-native
    current_broker = execution_svc._broker_type
    if (
        base_ticker in FUTURES_TICKERS
        and not body.paper_mode
        and current_broker != "projectx"
    ):
        raise HTTPException(
            400, f"Futures ticker {body.ticker} not supported on {current_broker}"
        )

    # Determine mode
    exec_mode = body.execution_mode.value if body.execution_mode else ("paper" if body.paper_mode else "live")

    # Auto-connect TradingView paper broker if not connected and paper mode
    if exec_mode == "paper" and (
        not execution_svc._broker or not execution_svc._broker.is_connected()
    ):
        await execution_svc.connect_broker({}, paper_mode=True, broker_type="tradingview")

    # For livesim/live on ProjectX, ensure we're on the right account
    if exec_mode in ("livesim", "live") and current_broker == "projectx":
        target_account_id = _resolve_account_id_for_mode(exec_mode)
        from backend.connectors.projectx_connector import ProjectXConnector
        broker = execution_svc._broker
        if (
            target_account_id
            and isinstance(broker, ProjectXConnector)
            and broker._account_id != target_account_id
        ):
            # Reconnect to the correct account for this mode
            all_creds = getattr(request.app.state, "broker_credentials", {}) or {}
            stored = all_creds.get("projectx", {}) if isinstance(all_creds, dict) else {}
            if not stored.get("username"):
                db = getattr(request.app.state, "settings_db", None)
                if db:
                    stored = db.load_broker_credentials("projectx") or {}
            credentials = {
                "username": stored.get("username", "") or settings.projectx_username,
                "api_key": stored.get("api_key", "") or settings.projectx_api_key,
                "prefer_simulated": exec_mode == "livesim",
                "account_id": target_account_id,
            }
            await execution_svc.disconnect_broker()
            reconnect = await execution_svc.connect_broker(
                credentials, paper_mode=False, broker_type="projectx"
            )
            if reconnect.get("status") == "error":
                raise HTTPException(400, f"Failed to switch account: {reconnect.get('message')}")
    elif exec_mode in ("livesim", "live") and (
        not execution_svc._broker or not execution_svc._broker.is_connected()
    ):
        # Not connected at all — auto-connect with mode-specific account
        target_account_id = _resolve_account_id_for_mode(exec_mode)
        all_creds = getattr(request.app.state, "broker_credentials", {}) or {}
        stored = all_creds.get("projectx", {}) if isinstance(all_creds, dict) else {}
        if not stored.get("username"):
            db = getattr(request.app.state, "settings_db", None)
            if db:
                stored = db.load_broker_credentials("projectx") or {}
        credentials = {
            "username": stored.get("username", "") or settings.projectx_username,
            "api_key": stored.get("api_key", "") or settings.projectx_api_key,
            "prefer_simulated": exec_mode == "livesim",
            "account_id": target_account_id,
        }
        if credentials["username"] and credentials["api_key"]:
            reconnect = await execution_svc.connect_broker(
                credentials, paper_mode=False, broker_type="projectx"
            )
            if reconnect.get("status") == "error":
                raise HTTPException(400, f"Auto-connect failed: {reconnect.get('message')}")

    result = await execution_svc.start_trading(
        strategy=strategy,
        ticker=body.ticker,
        interval_seconds=body.interval_seconds,
        execution_mode=exec_mode,
        timeframe=body.timeframe,
    )

    if result.get("status") == "error":
        raise HTTPException(400, result["message"])

    return result


@router.post("/stop")
async def stop_trading(request: Request) -> dict:
    """Stop the trading loop (does not close positions)."""
    execution_svc = request.app.state.execution_service
    return await execution_svc.stop_trading()


@router.get("/positions")
async def get_positions(request: Request) -> list:
    """Get current open positions."""
    execution_svc = request.app.state.execution_service
    if not execution_svc._broker or not execution_svc._broker.is_connected():
        return []
    return await execution_svc._broker.get_positions()


@router.get("/orders")
async def get_orders(request: Request) -> list:
    """Get recent order history."""
    execution_svc = request.app.state.execution_service
    if not execution_svc._broker:
        return []
    if hasattr(execution_svc._broker, "get_order_history"):
        return execution_svc._broker.get_order_history()
    return []


@router.post("/kill")
async def kill_all(request: Request) -> dict:
    """Emergency: stop trading and close all positions."""
    execution_svc = request.app.state.execution_service
    return await execution_svc.kill_all()


@router.get("/signal")
async def get_latest_signal(request: Request) -> dict:
    """Get the latest trading signal."""
    execution_svc = request.app.state.execution_service
    return {"signal": execution_svc.get_last_signal()}


@router.get("/signals/history")
async def get_signal_history(request: Request) -> dict:
    """Get signal history (last 100)."""
    execution_svc = request.app.state.execution_service
    history = execution_svc.get_signal_history()
    return {"signals": history, "total": len(history)}


@router.get("/risk")
async def get_risk_status(request: Request) -> dict:
    """Get Risk Guardian status (ProjectX only)."""
    execution_svc = request.app.state.execution_service
    if execution_svc._risk_guardian:
        return execution_svc._risk_guardian.get_status()
    return {"message": "Risk Guardian not active (only used with ProjectX broker)"}


@router.get("/accounts")
async def list_accounts(request: Request) -> dict:
    """Return all three account categories (Paper/TradingView, Sim/PRAC-V2, Live/EXPRESS-V2).

    When connected to ProjectX, also fetches live account details.
    """
    execution_svc = request.app.state.execution_service
    broker = execution_svc._broker

    from backend.connectors.projectx_connector import ProjectXConnector
    from backend.connectors.tradingview_paper_connector import TradingViewPaperConnector

    # Base categories always shown
    categories = [
        {
            "category": "paper",
            "label": "Paper (TradingView)",
            "account_name": "TradingView-Paper",
            "simulated": True,
            "connected": isinstance(broker, TradingViewPaperConnector) and broker.is_connected(),
            "balance": None,
        },
        {
            "category": "livesim",
            "label": "Sim (PRAC-V2)",
            "account_name": f"PRAC-V2-{settings.projectx_livesim_account_id}" if settings.projectx_livesim_account_id else "PRAC-V2",
            "simulated": True,
            "connected": (
                isinstance(broker, ProjectXConnector)
                and broker.is_connected()
                and broker._account_id == settings.projectx_livesim_account_id
            ),
            "balance": None,
        },
        {
            "category": "live",
            "label": "Live (EXPRESS-V2)",
            "account_name": f"EXPRESS-V2-{settings.projectx_live_account_id}" if settings.projectx_live_account_id else "EXPRESS-V2",
            "simulated": False,
            "connected": (
                isinstance(broker, ProjectXConnector)
                and broker.is_connected()
                and broker._account_id == settings.projectx_live_account_id
            ),
            "balance": None,
        },
    ]

    # Enrich with balances from ProjectX if connected
    if isinstance(broker, ProjectXConnector) and broker.is_connected():
        try:
            raw = await broker._post("/api/Account/search", {"onlyActiveAccounts": True})
            accounts_list = broker._unwrap(raw, "accounts") or (raw if isinstance(raw, list) else [])
            balance_map = {acct.get("id"): acct.get("balance", 0) for acct in accounts_list}
            for cat in categories:
                if cat["category"] == "livesim" and settings.projectx_livesim_account_id:
                    bal = balance_map.get(settings.projectx_livesim_account_id)
                    if bal is not None:
                        cat["balance"] = round(bal, 2)
                elif cat["category"] == "live" and settings.projectx_live_account_id:
                    bal = balance_map.get(settings.projectx_live_account_id)
                    if bal is not None:
                        cat["balance"] = round(bal, 2)
        except Exception:
            pass

    # Enrich paper balance from TradingView connector
    if isinstance(broker, TradingViewPaperConnector) and broker.is_connected():
        try:
            categories[0]["balance"] = await broker.get_account_value()
        except Exception:
            pass

    return {
        "categories": categories,
        "active_account_id": broker._account_id if isinstance(broker, ProjectXConnector) else None,
        "configured": {
            "paper": "TradingView paper connector",
            "livesim": settings.projectx_livesim_account_id,
            "live": settings.projectx_live_account_id,
        },
    }


@router.post("/risk/reset")
async def reset_risk_lockout(request: Request) -> dict:
    """Reset Risk Guardian lockout and daily counters."""
    execution_svc = request.app.state.execution_service
    rg = execution_svc._risk_guardian
    if not rg:
        return {"status": "no_guardian", "message": "Risk Guardian not active"}
    rg.locked_out = False
    rg.lockout_reason = ""
    rg.consecutive_losses = 0
    return {"status": "ok", "message": "Lockout cleared"}


# ------------------------------------------------------------------
# TradingView Webhook
# ------------------------------------------------------------------

@router.post("/tradingview-webhook")
async def tradingview_webhook(request: Request) -> dict:
    """Receive a TradingView alert and route it to the TradingView paper connector.

    The request body should be JSON matching the format documented in
    TradingViewPaperConnector.handle_webhook().
    """
    from backend.connectors.tradingview_paper_connector import TradingViewPaperConnector

    execution_svc = request.app.state.execution_service
    broker = execution_svc._broker

    if not isinstance(broker, TradingViewPaperConnector):
        raise HTTPException(
            400,
            "TradingView paper connector is not active. "
            "Connect to Paper (TradingView) mode first.",
        )

    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(400, "Invalid JSON payload")

    result = await broker.handle_webhook(payload)

    if result.get("status") == "error":
        raise HTTPException(400, result.get("error", "Webhook processing failed"))

    # Emit trade event if an order was filled
    order = result.get("order")
    if order and order.get("status") == "filled":
        await execution_svc.event_bus.emit("trade_executed", order)

    return result


# ------------------------------------------------------------------
# Manual Order Entry
# ------------------------------------------------------------------

class ManualOrderRequest(BaseModel):
    ticker: str
    side: str  # "buy" | "sell"
    quantity: int = 1
    order_type: str = "market"  # "market" | "limit" | "stop"
    limit_price: Optional[float] = None
    stop_price: Optional[float] = None


@router.post("/manual-order")
async def place_manual_order(body: ManualOrderRequest, request: Request) -> dict:
    """Place a manual order through the connected broker."""
    execution_svc = request.app.state.execution_service
    broker = execution_svc._broker

    if not broker or not broker.is_connected():
        raise HTTPException(400, "No broker connected. Connect from Account Hub first.")

    if body.side not in ("buy", "sell"):
        raise HTTPException(400, "Side must be 'buy' or 'sell'")
    if body.quantity < 1:
        raise HTTPException(400, "Quantity must be >= 1")
    if body.order_type == "limit" and body.limit_price is None:
        raise HTTPException(400, "Limit price required for limit orders")
    if body.order_type == "stop" and body.stop_price is None:
        raise HTTPException(400, "Stop price required for stop orders")

    # Route through order manager if available (ProjectX risk checks)
    if execution_svc._order_manager:
        order = await execution_svc._order_manager.submit_signal(
            broker, body.ticker, body.side, body.quantity, body.order_type,
            limit_price=body.limit_price, stop_price=body.stop_price,
        )
    else:
        order = await broker.place_order(
            body.ticker, body.side, body.quantity, body.order_type,
            limit_price=body.limit_price, stop_price=body.stop_price,
        )

    # Emit trade event
    await execution_svc.event_bus.emit("trade_executed", order)
    return order


@router.post("/close-position")
async def close_position(request: Request, ticker: str = Query(...)) -> dict:
    """Flatten position for a specific ticker."""
    execution_svc = request.app.state.execution_service
    broker = execution_svc._broker

    if not broker or not broker.is_connected():
        raise HTTPException(400, "No broker connected")

    positions = await broker.get_positions()
    pos = next((p for p in positions if p["ticker"].upper() == ticker.upper()), None)
    if not pos or pos["quantity"] == 0:
        return {"status": "no_position", "ticker": ticker}

    side = "sell" if pos["quantity"] > 0 else "buy"
    order = await broker.place_order(ticker, side, abs(pos["quantity"]), "market")
    await execution_svc.event_bus.emit("trade_executed", order)
    return order


# ------------------------------------------------------------------
# Price Ladder / DOM
# ------------------------------------------------------------------

@router.get("/dom")
async def get_dom(
    request: Request,
    ticker: str = Query(...),
    levels: int = Query(20, ge=5, le=50),
) -> dict:
    """Get price ladder data: recent bars, open orders, positions, tick info."""
    execution_svc = request.app.state.execution_service
    broker = execution_svc._broker

    if not broker or not broker.is_connected():
        raise HTTPException(400, "No broker connected")

    import asyncio

    # Fire all 4 ProjectX API calls concurrently instead of sequentially
    async def _get_quote():
        try:
            return await broker.get_quote(ticker)
        except Exception:
            return 0.0

    async def _get_open_orders():
        try:
            if hasattr(broker, "get_open_orders"):
                return await broker.get_open_orders()
        except Exception:
            pass
        return []

    async def _get_positions():
        try:
            return await broker.get_positions()
        except Exception:
            return []

    async def _get_trades():
        try:
            if hasattr(broker, "_post"):
                raw = await broker._post("/api/Trade/search", {
                    "accountId": broker._account_id,
                })
                return broker._unwrap(raw, "trades") if raw else None
        except Exception:
            pass
        return None

    last_price, open_orders, positions, raw_trades = await asyncio.gather(
        _get_quote(), _get_open_orders(), _get_positions(), _get_trades()
    )

    if last_price <= 0:
        raise HTTPException(400, f"Could not get quote for {ticker}")

    # Tick info for price level spacing
    tick_size = 0.25
    tick_value = 12.50
    if hasattr(broker, "_contract_cache") and hasattr(broker, "_contract_info"):
        contract_id = broker._contract_cache.get(ticker.upper())
        if contract_id and contract_id in broker._contract_info:
            info = broker._contract_info[contract_id]
            tick_size = info.get("tickSize", 0.25)
            tick_value = info.get("tickValue", 12.50)

    # Build price ladder centered on last price
    half = levels // 2
    center = round(last_price / tick_size) * tick_size
    ladder = []
    for i in range(half, -half - 1, -1):
        price = round(center + i * tick_size, 6)
        ladder.append({
            "price": price,
            "is_last": abs(price - last_price) < tick_size * 0.5,
        })

    # Overlay open orders
    for lvl in ladder:
        lvl["bid_orders"] = []
        lvl["ask_orders"] = []
        for o in open_orders:
            o_price = o.get("limitPrice") or o.get("stopPrice") or 0
            if abs(o_price - lvl["price"]) < tick_size * 0.5:
                side = "bid" if o.get("side", 0) == 0 else "ask"
                entry = {"id": o.get("id"), "size": o.get("size", 0)}
                if side == "bid":
                    lvl["bid_orders"].append(entry)
                else:
                    lvl["ask_orders"].append(entry)

    # Overlay positions
    pos = next((p for p in positions if p["ticker"].upper() == ticker.upper()), None)

    # Format trades
    trades = []
    if raw_trades:
        for t in raw_trades[-10:]:
            trades.append({
                "price": t.get("price", 0),
                "size": t.get("size", 0),
                "side": "buy" if t.get("side", 0) == 0 else "sell",
                "timestamp": t.get("timestamp", ""),
                "pnl": t.get("profitAndLoss", 0),
            })

    return {
        "ticker": ticker,
        "last_price": last_price,
        "tick_size": tick_size,
        "tick_value": tick_value,
        "ladder": ladder,
        "position": pos,
        "trades": trades,
    }
