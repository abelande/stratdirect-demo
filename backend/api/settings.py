"""Module 6: Configuration API endpoints — backed by SQLite settings DB."""

from fastapi import APIRouter, Request
from pydantic import BaseModel

from backend.core.settings_db import SettingsDB
from backend.models.schemas import (
    AllSettings,
    GeneralSettings,
    LabelConfigSchema,
    NotificationConfig,
    PipelineConfigSchema,
)

router = APIRouter(prefix="/settings", tags=["settings"])


def _db(request: Request) -> SettingsDB:
    return request.app.state.settings_db


# ------------------------------------------------------------------
# Load / save helpers (DB-backed)
# ------------------------------------------------------------------

def _load_all(request: Request) -> dict:
    """Build an AllSettings dict from the DB, falling back to defaults."""
    db = _db(request)
    stored = db.load_all_settings()

    defaults = AllSettings()
    pipeline = {**defaults.pipeline.model_dump(), **stored.get("pipeline", {})}
    labels = {**defaults.labels.model_dump(), **stored.get("labels", {})}
    general = {**defaults.general.model_dump(), **stored.get("general", {})}

    # Notification prefs: merge DB booleans into default model
    notif_defaults = defaults.notification.model_dump()
    notif_stored = stored.get("notification", {})
    notification = {**notif_defaults, **notif_stored}

    return {
        "pipeline": pipeline,
        "labels": labels,
        "notification": notification,
        "general": general,
    }


# ------------------------------------------------------------------
# Endpoints
# ------------------------------------------------------------------

@router.get("", response_model=AllSettings)
async def get_settings(request: Request) -> AllSettings:
    """Get all settings."""
    return AllSettings(**_load_all(request))


@router.put("/pipeline")
async def update_pipeline_config(body: PipelineConfigSchema, request: Request) -> dict:
    """Update PipelineConfig toggles."""
    _db(request).set_category("pipeline", body.model_dump())

    # Also update the live feature service config
    feature_svc = request.app.state.feature_service
    feature_svc.update_config(body.model_dump())

    return {"message": "Pipeline config saved."}


@router.put("/labels")
async def update_label_config(body: LabelConfigSchema, request: Request) -> dict:
    """Update label configuration."""
    _db(request).set_category("labels", body.model_dump())
    return {"message": "Label config saved."}


@router.put("/notifications")
async def update_notification_config(body: NotificationConfig, request: Request) -> dict:
    """Update notification preferences."""
    data = body.model_dump()
    # Boolean prefs go to notification_preferences table
    bool_prefs = {k: v for k, v in data.items() if isinstance(v, bool)}
    _db(request).set_notification_prefs(bool_prefs)
    # Non-boolean fields (email_address, quiet hours) go to app_settings
    str_prefs = {k: v for k, v in data.items() if not isinstance(v, bool)}
    if str_prefs:
        _db(request).set_category("notification", str_prefs)
    return {"message": "Notification preferences saved."}


@router.put("/general")
async def update_general_settings(body: GeneralSettings, request: Request) -> dict:
    """Update general application settings."""
    _db(request).set_category("general", body.model_dump())
    return {"message": "General settings saved."}


# ---------- Broker credentials (encrypted, persisted to DB) ----------

class BrokerCredentials(BaseModel):
    broker_type: str = "robinhood"  # "robinhood" | "projectx"
    username: str = ""
    password: str = ""
    mfa_code: str = ""
    # ProjectX-specific
    api_key: str = ""


@router.put("/broker")
async def update_broker_config(body: BrokerCredentials, request: Request) -> dict:
    """Store broker credentials encrypted in the settings DB and load into memory."""
    db = _db(request)
    db.save_broker_credentials(
        broker_type=body.broker_type,
        username=body.username,
        password=body.password,
        mfa_code=body.mfa_code,
        api_key=body.api_key,
    )
    # Also keep in memory for the execution service (per-broker dict)
    if not hasattr(request.app.state, "broker_credentials") or not isinstance(request.app.state.broker_credentials, dict):
        request.app.state.broker_credentials = {}
    request.app.state.broker_credentials[body.broker_type] = {
        "broker_type": body.broker_type,
        "username": body.username,
        "password": body.password,
        "mfa_code": body.mfa_code,
        "api_key": body.api_key,
    }
    return {"message": f"{body.broker_type.capitalize()} credentials saved (encrypted)."}


@router.get("/broker/status")
async def broker_credential_status(request: Request) -> dict:
    """Check whether broker credentials have been configured (without revealing them).

    Returns legacy single-broker fields (configured, broker_type, username_hint)
    plus a 'brokers' dict with per-broker status for the new Account Hub UI.
    """
    db = _db(request)
    brokers: dict = {}
    first_configured = None

    for bt in ("robinhood", "projectx"):
        stored = db.load_broker_credentials(bt)
        if stored and stored.get("username"):
            brokers[bt] = {
                "configured": True,
                "username_hint": stored["username"][:3] + "***",
            }
            if not first_configured:
                first_configured = {"broker_type": bt, **brokers[bt]}
        else:
            brokers[bt] = {"configured": False, "username_hint": ""}

    # Legacy fields for backward compatibility
    if first_configured:
        return {
            "configured": True,
            "broker_type": first_configured["broker_type"],
            "username_hint": first_configured["username_hint"],
            "brokers": brokers,
        }
    return {"configured": False, "broker_type": "", "username_hint": "", "brokers": brokers}


@router.delete("/broker/{broker_type}")
async def delete_broker_credentials(broker_type: str, request: Request) -> dict:
    """Delete stored broker credentials."""
    db = _db(request)
    deleted = db.delete_broker_credentials(broker_type)
    # Clear from per-broker memory dict
    creds = getattr(request.app.state, "broker_credentials", {})
    if isinstance(creds, dict) and broker_type in creds:
        del creds[broker_type]
    if not deleted:
        return {"message": f"No {broker_type} credentials found."}
    return {"message": f"{broker_type.capitalize()} credentials deleted."}


# ---------- Data files ----------

@router.get("/data-files")
async def list_data_files(request: Request) -> list:
    """List available CSV data files."""
    data_svc = request.app.state.data_service
    return data_svc.list_available()
