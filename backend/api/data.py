"""Data API endpoints for live market data via yfinance and CSV file info."""

from fastapi import APIRouter, HTTPException, Request, Query

router = APIRouter(prefix="/data", tags=["data"])


@router.get("/quote/{ticker}")
async def get_quote(ticker: str, request: Request) -> dict:
    """Get real-time quote for a ticker via yfinance."""
    data_service = request.app.state.data_service
    try:
        return data_service.fetch_realtime_quote(ticker)
    except Exception as e:
        raise HTTPException(400, f"Failed to fetch quote for {ticker}: {e}")


@router.get("/history/{ticker}")
async def get_history(
    ticker: str,
    request: Request,
    period: str = Query("1y", description="yfinance period string"),
    interval: str = Query("1h", description="yfinance interval string"),
) -> dict:
    """Get historical OHLCV data for a ticker via yfinance."""
    data_service = request.app.state.data_service
    try:
        df = data_service.fetch_live(ticker, period=period, interval=interval)
        records = []
        for ts, row in df.iterrows():
            records.append({
                "timestamp": ts.isoformat(),
                "Open": round(float(row["Open"]), 4),
                "High": round(float(row["High"]), 4),
                "Low": round(float(row["Low"]), 4),
                "Close": round(float(row["Close"]), 4),
                "Volume": int(row.get("Volume", 0)),
            })
        return {"ticker": ticker.upper(), "period": period, "interval": interval, "bars": len(records), "data": records}
    except Exception as e:
        raise HTTPException(400, f"Failed to fetch history for {ticker}: {e}")


@router.get("/csv-files")
async def list_csv_files(request: Request) -> list:
    """List available CSV files with date range info."""
    data_service = request.app.state.data_service
    files = data_service.list_available()
    result = []
    for f in files:
        try:
            df = data_service.load_csv(f["path"])
            first_ts = df.index[0].isoformat() if len(df) > 0 else None
            last_ts = df.index[-1].isoformat() if len(df) > 0 else None
            result.append({
                **f,
                "bars": len(df),
                "start_date": first_ts,
                "end_date": last_ts,
            })
        except Exception as e:
            result.append({
                **f,
                "bars": 0,
                "start_date": None,
                "end_date": None,
                "error": str(e),
            })
    return result


@router.get("/test/{ticker}")
async def test_ticker(ticker: str, request: Request) -> dict:
    """Test if a ticker is fetchable via yfinance. Returns success/failure with info."""
    data_service = request.app.state.data_service
    try:
        import yfinance as yf
        tk = yf.Ticker(ticker)
        df = tk.history(period="5d", interval="1d")
        if df.empty:
            return {
                "success": False,
                "ticker": ticker.upper(),
                "error": f"No data returned for '{ticker}'. Check the ticker symbol.",
            }
        last_close = round(float(df["Close"].iloc[-1]), 4)
        return {
            "success": True,
            "ticker": ticker.upper(),
            "last_close": last_close,
            "bars_fetched": len(df),
            "date_range": f"{df.index[0].strftime('%Y-%m-%d')} to {df.index[-1].strftime('%Y-%m-%d')}",
        }
    except Exception as e:
        return {
            "success": False,
            "ticker": ticker.upper(),
            "error": str(e),
        }
