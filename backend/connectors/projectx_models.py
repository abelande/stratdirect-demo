"""Pydantic models for ProjectX/TopStepX API types."""

from enum import IntEnum
from typing import Optional
from pydantic import BaseModel


# ---------- Enums ----------

class OrderType(IntEnum):
    UNKNOWN = 0
    LIMIT = 1
    MARKET = 2
    STOP_LIMIT = 3
    STOP = 4
    TRAILING_STOP = 5
    JOIN_BID = 6
    JOIN_ASK = 7


class OrderSide(IntEnum):
    BID = 0   # Buy
    ASK = 1   # Sell


class OrderStatus(IntEnum):
    NONE = 0
    OPEN = 1
    FILLED = 2
    CANCELLED = 3
    EXPIRED = 4
    REJECTED = 5
    PENDING = 6
    PENDING_CANCELLATION = 7
    SUSPENDED = 8


class PositionType(IntEnum):
    UNDEFINED = 0
    LONG = 1
    SHORT = 2


# ---------- Auth ----------

class LoginKeyRequest(BaseModel):
    userName: str
    apiKey: str


class AuthResponse(BaseModel):
    success: bool
    token: Optional[str] = None
    errorCode: Optional[int] = None
    errorMessage: Optional[str] = None


# ---------- Account ----------

class AccountSearchRequest(BaseModel):
    onlyActiveAccounts: bool = True


class TradingAccount(BaseModel):
    id: int
    name: Optional[str] = None
    balance: Optional[float] = None
    canTrade: Optional[bool] = None
    isVisible: Optional[bool] = None
    simulated: Optional[bool] = None


# ---------- Contract ----------

class ContractModel(BaseModel):
    id: int
    name: Optional[str] = None
    description: Optional[str] = None
    tickSize: Optional[float] = None
    tickValue: Optional[float] = None
    activeContract: Optional[bool] = None
    symbolId: Optional[int] = None


# ---------- Order ----------

class PlaceOrderRequest(BaseModel):
    accountId: int
    contractId: int
    type: int = OrderType.MARKET
    side: int = OrderSide.BID
    size: int = 1
    limitPrice: Optional[float] = None
    stopPrice: Optional[float] = None
    stopLossBracket: Optional[dict] = None
    takeProfitBracket: Optional[dict] = None


class OrderModel(BaseModel):
    id: Optional[int] = None
    accountId: Optional[int] = None
    contractId: Optional[int] = None
    type: Optional[int] = None
    side: Optional[int] = None
    size: Optional[int] = None
    status: Optional[int] = None
    limitPrice: Optional[float] = None
    stopPrice: Optional[float] = None
    fillPrice: Optional[float] = None


class CancelOrderRequest(BaseModel):
    orderId: int


# ---------- Position ----------

class PositionModel(BaseModel):
    contractId: Optional[int] = None
    type: Optional[int] = None
    size: Optional[int] = None
    averagePrice: Optional[float] = None
    profitAndLoss: Optional[float] = None


class CloseContractRequest(BaseModel):
    accountId: int
    contractId: int


# ---------- Trade ----------

class HalfTradeModel(BaseModel):
    id: Optional[int] = None
    accountId: Optional[int] = None
    contractId: Optional[int] = None
    timestamp: Optional[str] = None
    price: Optional[float] = None
    profitAndLoss: Optional[float] = None
    fees: Optional[float] = None
    side: Optional[int] = None
    size: Optional[int] = None
    orderId: Optional[int] = None


# ---------- History ----------

class RetrieveBarsRequest(BaseModel):
    contractId: int
    live: bool = False
    unitNumber: int = 1
    unit: str = "Minute"
    barsBack: int = 100
    startTimestamp: Optional[str] = None
    endTimestamp: Optional[str] = None


# ---------- Risk Guardian Config ----------

class RiskGuardianConfig(BaseModel):
    max_daily_loss: float = 500.0
    max_trades_per_day: int = 6
    max_open_positions: int = 2
    trailing_drawdown: float = 2000.0
    max_consecutive_losses: int = 3
    cooldown_minutes: int = 15
    trading_hours_start: str = "09:30"
    trading_hours_end: str = "16:00"
    max_position_size: dict = {
        "default": 2, "ES": 2, "NQ": 2,
        "MES": 5, "MNQ": 5, "CL": 1, "GC": 1,
    }
