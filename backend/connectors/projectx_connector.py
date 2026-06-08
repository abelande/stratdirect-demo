"""ProjectX/TopStepX API connector for futures trading."""

import asyncio
import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

import httpx

from backend.connectors.projectx_models import (
    OrderSide,
    OrderStatus,
    OrderType,
    PositionType,
)
from backend.connectors.broker_interface import BrokerInterface

logger = logging.getLogger(__name__)

DEFAULT_API_URL = "https://api.topstepx.com"


class ProjectXConnector(BrokerInterface):
    """REST connector to ProjectX/TopStepX Gateway API."""

    def __init__(self, api_url: str = DEFAULT_API_URL):
        self._api_url = api_url.rstrip("/")
        self._token: Optional[str] = None
        self._client: Optional[httpx.AsyncClient] = None
        self._connected = False
        self._account_id: Optional[int] = None
        self._account_balance: float = 0.0
        self._account_simulated: bool = True

        # Symbol -> contract ID cache
        self._contract_cache: Dict[str, int] = {}
        # Contract ID -> symbol reverse map
        self._contract_reverse: Dict[int, str] = {}
        # Contract ID -> tick info
        self._contract_info: Dict[int, dict] = {}

        # Order history (last 50 for UI)
        self._order_history: List[dict] = []

        # Session keepalive
        self._heartbeat_task: Optional[asyncio.Task] = None

    # ------------------------------------------------------------------
    # BrokerInterface implementation
    # ------------------------------------------------------------------

    async def connect(self, credentials: dict) -> dict:
        username = credentials.get("username", "")
        api_key = credentials.get("api_key", "")

        if not username or not api_key:
            return {"status": "error", "message": "ProjectX requires username and api_key"}

        self._client = httpx.AsyncClient(
            base_url=self._api_url,
            timeout=8.0,
            headers={"Content-Type": "application/json"},
        )

        # Authenticate
        try:
            resp = await self._client.post(
                "/api/Auth/loginKey",
                json={"userName": username, "apiKey": api_key},
            )
            resp.raise_for_status()
            data = resp.json()
        except Exception as e:
            logger.exception("ProjectX auth failed")
            return {"status": "error", "message": f"Auth failed: {e}"}

        if not data.get("success"):
            msg = data.get("errorMessage", "Login rejected")
            return {"status": "error", "message": msg}

        self._token = data["token"]
        self._client.headers["Authorization"] = f"Bearer {self._token}"
        self._connected = True

        # Fetch accounts and select one
        account_result = await self._select_account(
            prefer_simulated=credentials.get("prefer_simulated", True),
            preferred_account_id=credentials.get("account_id"),
        )
        if account_result.get("status") == "error":
            return account_result

        # Load available contracts into cache
        await self._load_contracts()

        # Start heartbeat
        self._heartbeat_task = asyncio.create_task(self._heartbeat_loop())

        logger.info(
            "ProjectX connected: account=%s (simulated=%s) balance=%.2f",
            self._account_id,
            self._account_simulated,
            self._account_balance,
        )

        return {
            "status": "connected",
            "message": f"ProjectX connected ({'sim' if self._account_simulated else 'live'})",
            "account_value": self._account_balance,
        }

    async def disconnect(self) -> None:
        if self._heartbeat_task:
            self._heartbeat_task.cancel()
            try:
                await self._heartbeat_task
            except asyncio.CancelledError:
                pass
            self._heartbeat_task = None

        if self._client and self._token:
            try:
                await self._client.post("/api/Auth/logout")
            except Exception:
                pass

        if self._client:
            await self._client.aclose()
            self._client = None

        self._token = None
        self._connected = False
        self._account_id = None

    def is_connected(self) -> bool:
        return self._connected and self._token is not None

    async def get_account_value(self) -> float:
        raw = await self._post("/api/Account/search", {"onlyActiveAccounts": True})
        accounts = raw.get("accounts", raw) if isinstance(raw, dict) else raw
        if accounts and isinstance(accounts, list):
            for acct in accounts:
                if isinstance(acct, dict) and acct.get("id") == self._account_id:
                    self._account_balance = float(acct.get("balance", 0))
                    return self._account_balance
        return self._account_balance

    async def get_positions(self) -> List[dict]:
        if not self._account_id:
            return []

        raw = await self._post(
            "/api/Position/searchOpen",
            {"accountId": self._account_id},
        )
        pos_list = self._unwrap(raw, "positions")
        if not pos_list:
            return []

        positions = []
        for pos in pos_list:
            contract_id = pos.get("contractId")
            ticker = self._contract_reverse.get(contract_id, f"CID:{contract_id}")
            size = pos.get("size", 0)
            avg_price = pos.get("averagePrice", 0.0)
            pnl = pos.get("profitAndLoss", 0.0)
            pos_type = pos.get("type", 0)

            # Represent short positions as negative quantity
            quantity = size if pos_type == PositionType.LONG else -size

            positions.append({
                "ticker": ticker,
                "quantity": quantity,
                "avg_price": round(avg_price, 4),
                "current_price": round(avg_price, 4),  # Updated by P&L
                "unrealized_pnl": round(pnl, 2),
            })

        return positions

    async def get_quote(self, ticker: str) -> float:
        contract_id = await self._resolve_contract(ticker)
        if not contract_id:
            return 0.0

        now = datetime.now(timezone.utc)
        start = (now - timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        end = now.strftime("%Y-%m-%dT%H:%M:%S.000Z")

        raw = await self._post(
            "/api/History/retrieveBars",
            {
                "contractId": contract_id,
                "live": not self._account_simulated,
                "unitNumber": 1,
                "unit": 1,  # 1 = Minute
                "startTime": start,
                "endTime": end,
                "limit": 1,
            },
        )
        bars = self._unwrap(raw, "bars")
        if bars and len(bars) > 0:
            latest = bars[-1]
            return float(latest.get("c", latest.get("close", 0)))
        return 0.0

    async def place_order(
        self, ticker: str, side: str, quantity: float, order_type: str = "market",
        limit_price: Optional[float] = None, stop_price: Optional[float] = None,
    ) -> dict:
        now = datetime.now(timezone.utc).isoformat()
        contract_id = await self._resolve_contract(ticker)

        if not contract_id:
            return {
                "id": "", "ticker": ticker, "side": side, "quantity": quantity,
                "price": None, "status": "rejected", "timestamp": now,
                "error": f"Unknown contract: {ticker}",
            }

        px_side = OrderSide.BID if side == "buy" else OrderSide.ASK
        px_type = OrderType.MARKET
        if order_type == "limit":
            px_type = OrderType.LIMIT
        elif order_type == "stop":
            px_type = OrderType.STOP

        payload = {
            "accountId": self._account_id,
            "contractId": contract_id,
            "type": int(px_type),
            "side": int(px_side),
            "size": max(1, int(quantity)),
        }
        if limit_price is not None and order_type == "limit":
            payload["limitPrice"] = float(limit_price)
        if stop_price is not None and order_type == "stop":
            payload["stopPrice"] = float(stop_price)

        result = await self._post("/api/Order/place", payload)

        if result is None:
            order = {
                "id": "", "ticker": ticker, "side": side, "quantity": quantity,
                "price": None, "status": "error", "timestamp": now,
                "error": "Order placement failed — no response",
            }
            self._order_history.append(order)
            return order

        # Check for API-level rejection
        if isinstance(result, dict) and result.get("errorMessage"):
            order = {
                "id": "", "ticker": ticker, "side": side, "quantity": quantity,
                "price": None, "status": "rejected", "timestamp": now,
                "error": result["errorMessage"],
            }
            self._order_history.append(order)
            return order

        order_id = str(result.get("id", uuid.uuid4().hex[:8]))
        fill_price = result.get("fillPrice", 0) or 0
        status_code = result.get("status", OrderStatus.PENDING)

        status_map = {
            OrderStatus.FILLED: "filled",
            OrderStatus.OPEN: "queued",
            OrderStatus.PENDING: "queued",
            OrderStatus.REJECTED: "rejected",
            OrderStatus.CANCELLED: "cancelled",
        }
        status_str = status_map.get(status_code, "queued")

        order = {
            "id": order_id,
            "ticker": ticker,
            "side": side,
            "quantity": int(quantity),
            "price": float(fill_price) if fill_price else None,
            "status": status_str,
            "timestamp": now,
        }

        self._order_history.append(order)
        if len(self._order_history) > 50:
            self._order_history = self._order_history[-50:]

        logger.info("ProjectX %s %s x%d → %s", side, ticker, int(quantity), status_str)
        return order

    async def cancel_order(self, order_id: str) -> dict:
        result = await self._post("/api/Order/cancel", {"orderId": order_id})
        if result is None:
            return {"id": order_id, "status": "error", "error": "Cancel request failed"}
        return {"id": order_id, "status": "cancelled"}

    async def close_all_positions(self) -> List[dict]:
        positions = await self.get_positions()
        orders = []
        for pos in positions:
            contract_id = await self._resolve_contract(pos["ticker"])
            if not contract_id:
                continue
            result = await self._post(
                "/api/Position/closeContract",
                {"accountId": self._account_id, "contractId": contract_id},
            )
            side = "sell" if pos["quantity"] > 0 else "buy"
            now = datetime.now(timezone.utc).isoformat()
            order = {
                "id": str(uuid.uuid4())[:8],
                "ticker": pos["ticker"],
                "side": side,
                "quantity": abs(pos["quantity"]),
                "price": None,
                "status": "filled" if result else "error",
                "timestamp": now,
            }
            orders.append(order)
            self._order_history.append(order)
        return orders

    def get_order_history(self) -> List[dict]:
        return list(reversed(self._order_history[-50:]))

    # ------------------------------------------------------------------
    # ProjectX-specific methods
    # ------------------------------------------------------------------

    async def get_open_orders(self) -> List[dict]:
        raw = await self._post(
            "/api/Order/searchOpen",
            {"accountId": self._account_id},
        )
        return self._unwrap(raw, "orders") or []

    async def search_contracts(self, query: str = "") -> List[dict]:
        raw = await self._post("/api/Contract/available", {"live": not self._account_simulated})
        return self._unwrap(raw, "contracts") or []

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _unwrap(raw, key: str) -> Optional[list]:
        """Extract a list from a wrapped API response like {"accounts": [...], "success": true}."""
        if isinstance(raw, dict) and key in raw:
            return raw[key]
        if isinstance(raw, list):
            return raw
        return None

    async def _post(self, endpoint: str, payload: dict) -> Optional[any]:
        if not self._client:
            return None
        try:
            resp = await self._client.post(endpoint, json=payload)
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPStatusError as e:
            logger.warning("ProjectX API error %s: %s", endpoint, e.response.status_code)
            try:
                return e.response.json()
            except Exception:
                return None
        except Exception as e:
            logger.warning("ProjectX request failed %s: %s", endpoint, e)
            return None

    async def _select_account(
        self,
        prefer_simulated: bool = True,
        preferred_account_id: Optional[int] = None,
    ) -> dict:
        raw = await self._post("/api/Account/search", {"onlyActiveAccounts": True})
        # API wraps accounts in {"accounts": [...], "success": ...}
        if isinstance(raw, dict) and "accounts" in raw:
            accounts = raw["accounts"]
        elif isinstance(raw, list):
            accounts = raw
        else:
            accounts = None
        if not accounts:
            self._connected = False
            return {"status": "error", "message": "No active accounts found"}

        # Log available accounts for debugging
        for acct in accounts:
            logger.info(
                "ProjectX account: id=%s name=%s simulated=%s balance=%.2f",
                acct.get("id"), acct.get("name", ""), acct.get("simulated"), acct.get("balance", 0),
            )

        selected = None

        # 1. If a specific account ID was requested, use it
        if preferred_account_id is not None:
            for acct in accounts:
                if acct.get("id") == preferred_account_id:
                    selected = acct
                    break
            if not selected:
                logger.warning("Preferred account %d not found, falling back", preferred_account_id)

        # 2. Otherwise pick by simulated preference
        if not selected:
            for acct in accounts:
                is_sim = acct.get("simulated", True)
                if is_sim == prefer_simulated:
                    selected = acct
                    break

        if not selected:
            selected = accounts[0]

        self._account_id = selected["id"]
        self._account_balance = float(selected.get("balance", 0))
        self._account_simulated = selected.get("simulated", True)
        return {"status": "ok"}

    async def _load_contracts(self) -> None:
        raw = await self._post("/api/Contract/available", {"live": not self._account_simulated})
        contracts = self._unwrap(raw, "contracts")
        if not contracts:
            logger.warning("No contracts loaded from ProjectX")
            return

        for contract in contracts:
            cid = contract.get("id")
            name = contract.get("name", "")
            if cid and name:
                # Map both full name (e.g., "ESH6") and base symbol (e.g., "ES")
                self._contract_cache[name.upper()] = cid
                self._contract_reverse[cid] = name.upper()
                self._contract_info[cid] = {
                    "tickSize": contract.get("tickSize", 0.25),
                    "tickValue": contract.get("tickValue", 12.50),
                }
                # Map root symbol: strip trailing month code + year (e.g., NQH6 → NQ, MESH26 → MES)
                m = re.match(r'^(.+?)[FGHJKMNQUVXZ]\d{1,2}$', name.upper())
                if m:
                    root = m.group(1)
                    if root and root not in self._contract_cache:
                        self._contract_cache[root] = cid

        logger.info("Loaded %d contracts from ProjectX", len(self._contract_reverse))

    async def _resolve_contract(self, ticker: str) -> Optional[int]:
        ticker_upper = ticker.upper().strip()
        if ticker_upper in self._contract_cache:
            return self._contract_cache[ticker_upper]

        # Try base symbol extraction
        base = "".join(c for c in ticker_upper if c.isalpha())
        if base in self._contract_cache:
            return self._contract_cache[base]

        # Reload contracts and retry
        await self._load_contracts()
        return self._contract_cache.get(ticker_upper) or self._contract_cache.get(base)

    async def _heartbeat_loop(self) -> None:
        """Ping the API every 30s and revalidate session every 60s."""
        cycle = 0
        while self._connected:
            try:
                await asyncio.sleep(30)
                cycle += 1

                # Ping
                if self._client:
                    resp = await self._client.get("/api/Status/ping", timeout=5.0)
                    if resp.status_code != 200:
                        logger.warning("ProjectX ping unhealthy: %s", resp.status_code)

                # Validate session every other cycle (60s)
                if cycle % 2 == 0 and self._client:
                    resp = await self._client.post("/api/Auth/validate")
                    if resp.status_code != 200:
                        logger.warning("ProjectX session may be expired, re-validating...")

            except asyncio.CancelledError:
                break
            except Exception:
                logger.debug("Heartbeat error (non-fatal)")
