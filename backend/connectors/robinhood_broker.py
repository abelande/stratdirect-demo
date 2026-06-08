"""Real Robinhood integration via robin_stocks."""

import logging
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from backend.connectors.broker_interface import BrokerInterface

logger = logging.getLogger(__name__)


class RobinhoodBrokerService(BrokerInterface):
    """Real Robinhood integration via robin_stocks."""

    UNSUPPORTED_TICKERS = {"ES", "NQ", "SI", "GC", "CL", "ZB"}

    def __init__(self):
        self._connected = False
        self._device_challenge_pending = False

    async def connect(self, credentials: dict) -> dict:
        import robin_stocks.robinhood as rh

        username = credentials.get("username", "")
        password = credentials.get("password", "")
        mfa_code = credentials.get("mfa_code")
        device_token = credentials.get("device_token")

        try:
            # Use store_session=True to persist device token across restarts
            login_kwargs = {
                "store_session": True,
                "mfa_code": mfa_code if mfa_code else None,
            }
            if device_token:
                login_kwargs["device_token"] = device_token

            login = rh.login(username, password, **login_kwargs)

            # robin_stocks returns a dict — check for challenge flow
            if isinstance(login, dict):
                # Device approval challenge: Robinhood sent email/SMS
                if login.get("challenge_type") or login.get("challenge_id"):
                    self._device_challenge_pending = True
                    challenge_type = login.get("challenge_type", "email")
                    return {
                        "status": "device_approval",
                        "message": f"Robinhood sent a device approval to your {challenge_type}. "
                                   "Approve it, then click Retry Connection.",
                        "challenge_type": challenge_type,
                        "challenge_id": login.get("challenge_id"),
                    }

                # Successful login — has access_token
                if login.get("access_token"):
                    self._connected = True
                    self._device_challenge_pending = False
                    try:
                        account_value = float(
                            rh.profiles.load_portfolio_profile().get("equity", 0)
                        )
                    except Exception:
                        account_value = 0.0
                    return {
                        "status": "connected",
                        "message": "Robinhood connected",
                        "account_value": account_value,
                    }

                # MFA required
                if login.get("mfa_required"):
                    return {"status": "mfa_required", "message": "Enter your MFA code and retry."}

            # Truthy but not a dict (legacy behavior)
            if login:
                self._connected = True
                self._device_challenge_pending = False
                try:
                    account_value = float(
                        rh.profiles.load_portfolio_profile().get("equity", 0)
                    )
                except Exception:
                    account_value = 0.0
                return {
                    "status": "connected",
                    "message": "Robinhood connected",
                    "account_value": account_value,
                }

            return {"status": "error", "message": "Login failed — check credentials"}
        except Exception as e:
            error_msg = str(e).lower()
            # Detect device approval from exception messages
            if "challenge" in error_msg or "device" in error_msg:
                self._device_challenge_pending = True
                return {
                    "status": "device_approval",
                    "message": "Robinhood requires device approval. Check your email/SMS, approve it, then Retry.",
                }
            logger.exception("Robinhood connect failed")
            return {"status": "error", "message": str(e)}

    async def disconnect(self) -> None:
        import robin_stocks.robinhood as rh

        try:
            rh.logout()
        except Exception:
            pass
        self._connected = False

    def is_connected(self) -> bool:
        return self._connected

    async def get_account_value(self) -> float:
        import robin_stocks.robinhood as rh

        try:
            profile = rh.profiles.load_portfolio_profile()
            return float(profile.get("equity", 0))
        except Exception:
            logger.warning("Failed to load Robinhood portfolio profile")
            return 0.0

    async def get_positions(self) -> List[dict]:
        import robin_stocks.robinhood as rh

        positions: List[dict] = []

        # Stock positions
        try:
            stock_positions = rh.account.get_open_stock_positions()
        except Exception:
            logger.warning("Failed to fetch Robinhood stock positions")
            stock_positions = []

        for pos in stock_positions:
            try:
                qty = float(pos.get("quantity", 0))
                if qty <= 0:
                    continue
                ticker = self._instrument_to_ticker(pos.get("instrument", ""))
                avg_price = float(pos.get("average_buy_price", 0))
                quote = rh.stocks.get_latest_price(ticker)
                current_price = float(quote[0]) if quote and quote[0] else avg_price
                positions.append(
                    {
                        "ticker": ticker,
                        "quantity": qty,
                        "avg_price": avg_price,
                        "current_price": current_price,
                        "unrealized_pnl": round((current_price - avg_price) * qty, 2),
                    }
                )
            except Exception:
                logger.warning("Failed to process stock position: %s", pos)

        # Crypto positions
        try:
            crypto_positions = rh.crypto.get_crypto_positions()
        except Exception:
            logger.warning("Failed to fetch Robinhood crypto positions")
            crypto_positions = []

        for pos in crypto_positions:
            try:
                qty = float(pos.get("quantity_available", 0))
                if qty <= 0:
                    continue
                code = pos.get("currency", {}).get("code", "???")
                cost_bases = pos.get("cost_bases", [{}])
                direct_cost = float(cost_bases[0].get("direct_cost_basis", 0))
                avg_price = direct_cost / max(qty, 1e-9)
                quote = rh.crypto.get_crypto_quote(code)
                current_price = float(quote.get("mark_price", avg_price)) if quote else avg_price
                positions.append(
                    {
                        "ticker": f"{code}-USD",
                        "quantity": qty,
                        "avg_price": round(avg_price, 4),
                        "current_price": current_price,
                        "unrealized_pnl": round((current_price - avg_price) * qty, 2),
                    }
                )
            except Exception:
                logger.warning("Failed to process crypto position: %s", pos)

        return positions

    async def get_quote(self, ticker: str) -> float:
        import robin_stocks.robinhood as rh

        try:
            if self._is_crypto(ticker):
                symbol = ticker.replace("-USD", "").replace("USD", "")
                quote = rh.crypto.get_crypto_quote(symbol)
                return float(quote.get("mark_price", 0)) if quote else 0.0
            prices = rh.stocks.get_latest_price(ticker)
            return float(prices[0]) if prices and prices[0] else 0.0
        except Exception:
            logger.warning("Failed to get quote for %s", ticker)
            return 0.0

    async def place_order(
        self, ticker: str, side: str, quantity: float, order_type: str = "market",
        limit_price: Optional[float] = None, stop_price: Optional[float] = None,
    ) -> dict:
        import robin_stocks.robinhood as rh

        base = ticker.replace("-USD", "").replace("USD", "").split("_")[0].upper()
        if base in self.UNSUPPORTED_TICKERS:
            return {"id": "", "status": "rejected", "error": f"Futures {ticker} not supported"}

        now = datetime.now(timezone.utc).isoformat()
        try:
            if self._is_crypto(ticker):
                symbol = ticker.replace("-USD", "").replace("USD", "")
                if side == "buy":
                    result = rh.orders.order_buy_crypto_by_quantity(symbol, quantity)
                else:
                    result = rh.orders.order_sell_crypto_by_quantity(symbol, quantity)
            else:
                if side == "buy":
                    result = rh.orders.order_buy_market(ticker, quantity)
                else:
                    result = rh.orders.order_sell_market(ticker, quantity)

            return {
                "id": result.get("id", str(uuid.uuid4())[:8]),
                "ticker": ticker,
                "side": side,
                "quantity": quantity,
                "price": float(result.get("price", 0) or 0),
                "status": result.get("state", "queued"),
                "timestamp": now,
            }
        except Exception as e:
            logger.exception("Order failed: %s %s x%.4f", side, ticker, quantity)
            return {
                "id": "",
                "ticker": ticker,
                "side": side,
                "quantity": quantity,
                "price": None,
                "status": "error",
                "timestamp": now,
                "error": str(e),
            }

    async def cancel_order(self, order_id: str) -> dict:
        import robin_stocks.robinhood as rh

        try:
            rh.orders.cancel_stock_order(order_id)
            return {"id": order_id, "status": "cancelled"}
        except Exception as e:
            return {"id": order_id, "status": "error", "error": str(e)}

    async def close_all_positions(self) -> List[dict]:
        positions = await self.get_positions()
        orders = []
        for pos in positions:
            if pos["quantity"] > 0:
                order = await self.place_order(pos["ticker"], "sell", pos["quantity"])
                orders.append(order)
        return orders

    @staticmethod
    def _is_crypto(ticker: str) -> bool:
        crypto_symbols = {"BTC", "ETH", "DOGE", "SOL", "AVAX", "SHIB", "LINK"}
        return ticker.endswith("-USD") or ticker.upper() in crypto_symbols

    @staticmethod
    def _instrument_to_ticker(instrument_url: str) -> str:
        import robin_stocks.robinhood as rh

        try:
            data = rh.stocks.get_instrument_by_url(instrument_url)
            return data.get("symbol", "???") if data else "???"
        except Exception:
            return "???"
