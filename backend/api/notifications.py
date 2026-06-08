"""Module 5: Notification API endpoints."""

import json

from fastapi import APIRouter, HTTPException, Request

from backend.config import settings as app_settings
from backend.models.schemas import NotificationConfig

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
async def get_notifications(request: Request) -> list:
    """Get recent notifications (excludes dismissed by default)."""
    svc = request.app.state.notification_service
    include_dismissed = request.query_params.get("include_dismissed", "false") == "true"
    return svc.get_all(include_dismissed=include_dismissed)


@router.put("/config")
async def update_notification_config(body: NotificationConfig, request: Request) -> dict:
    """Update notification preferences."""
    svc = request.app.state.notification_service
    svc.update_config(body.model_dump())

    # Also persist to settings.json
    settings_file = app_settings.data_dir / "settings.json"
    data = {}
    if settings_file.exists():
        data = json.loads(settings_file.read_text())
    data["notification"] = body.model_dump()
    settings_file.parent.mkdir(parents=True, exist_ok=True)
    settings_file.write_text(json.dumps(data, indent=2, default=str))

    return {"message": "Notification config updated", "config": body.model_dump()}


@router.post("/dismiss/{notification_id}")
async def dismiss_notification(notification_id: str, request: Request) -> dict:
    """Dismiss a single notification."""
    svc = request.app.state.notification_service
    if svc.dismiss(notification_id):
        return {"message": f"Notification {notification_id} dismissed"}
    raise HTTPException(404, f"Notification '{notification_id}' not found")


@router.post("/dismiss-all")
async def dismiss_all(request: Request) -> dict:
    """Dismiss all notifications."""
    svc = request.app.state.notification_service
    count = svc.dismiss_all()
    return {"message": f"Dismissed {count} notifications"}
