"""Application settings via pydantic-settings (reads .env)."""

from pathlib import Path
from typing import Optional
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Paths (relative to monorepo root: quantlab-terminal lives inside myquantlab)
    myquantlab_path: Path = Path(__file__).resolve().parent.parent / "vendor" / "myquantlab"  # demo: vendored cv+features
    myquantlab_data_path: Path = Path(__file__).resolve().parent.parent / "data"
    myquantlab_deploy_path: Path = Path(__file__).resolve().parent.parent / "deployment"

    # Local data directory (checkpoints, outputs, settings)
    data_dir: Path = Path(__file__).resolve().parent.parent / "data"

    # Strategy directory
    strategies_dir: Path = Path(__file__).resolve().parent / "strategies"

    # Robinhood
    rh_username: str = ""
    rh_password: str = ""

    # ProjectX / TopStepX
    projectx_username: str = ""
    projectx_api_key: str = ""
    projectx_api_url: str = "https://api.topstepx.com"
    projectx_account_id: Optional[int] = None  # fallback account ID
    projectx_livesim_account_id: Optional[int] = None  # account for livesim mode
    projectx_live_account_id: Optional[int] = None  # account for live mode

    # Encryption key for settings DB (Fernet)
    settings_secret_key: str = ""

    # Server
    host: str = "127.0.0.1"
    port: int = 8000
    frontend_url: str = "http://localhost:5173"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()
