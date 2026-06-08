"""Persistent settings storage with encrypted credentials via SQLite + Fernet."""

import json
import logging
import sqlite3
from pathlib import Path
from typing import Any, Dict, Optional

from cryptography.fernet import Fernet

logger = logging.getLogger(__name__)


class SettingsDB:
    """SQLite-backed settings store with Fernet-encrypted credential fields."""

    def __init__(self, db_path: Path | str, secret_key: str):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._fernet = Fernet(secret_key.encode() if isinstance(secret_key, str) else secret_key)
        self._conn = sqlite3.connect(str(db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._create_tables()

    # ------------------------------------------------------------------
    # Schema
    # ------------------------------------------------------------------

    def _create_tables(self) -> None:
        cur = self._conn.cursor()
        cur.executescript("""
            CREATE TABLE IF NOT EXISTS broker_credentials (
                broker_type TEXT PRIMARY KEY,
                username    TEXT NOT NULL DEFAULT '',
                password    BLOB DEFAULT NULL,
                mfa_code    BLOB DEFAULT NULL,
                api_key     BLOB DEFAULT NULL,
                updated_at  TEXT DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS app_settings (
                category TEXT NOT NULL,
                key      TEXT NOT NULL,
                value    TEXT NOT NULL DEFAULT '',
                updated_at TEXT DEFAULT (datetime('now')),
                PRIMARY KEY (category, key)
            );

            CREATE TABLE IF NOT EXISTS notification_preferences (
                key        TEXT PRIMARY KEY,
                enabled    INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT DEFAULT (datetime('now'))
            );
        """)
        self._conn.commit()

    # ------------------------------------------------------------------
    # Encryption helpers
    # ------------------------------------------------------------------

    def _encrypt(self, plaintext: str) -> bytes:
        if not plaintext:
            return b""
        return self._fernet.encrypt(plaintext.encode("utf-8"))

    def _decrypt(self, token: bytes) -> str:
        if not token:
            return ""
        try:
            return self._fernet.decrypt(token).decode("utf-8")
        except Exception:
            logger.warning("Failed to decrypt value — key may have changed. Returning empty.")
            return ""

    # ------------------------------------------------------------------
    # Broker credentials
    # ------------------------------------------------------------------

    def save_broker_credentials(self, broker_type: str, username: str,
                                password: str = "", mfa_code: str = "",
                                api_key: str = "") -> None:
        cur = self._conn.cursor()
        cur.execute("""
            INSERT INTO broker_credentials (broker_type, username, password, mfa_code, api_key, updated_at)
            VALUES (?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(broker_type) DO UPDATE SET
                username   = excluded.username,
                password   = excluded.password,
                mfa_code   = excluded.mfa_code,
                api_key    = excluded.api_key,
                updated_at = excluded.updated_at
        """, (
            broker_type,
            username,
            self._encrypt(password),
            self._encrypt(mfa_code),
            self._encrypt(api_key),
        ))
        self._conn.commit()
        logger.info("Saved %s credentials for user %s***", broker_type, username[:3] if username else "?")

    def load_broker_credentials(self, broker_type: str) -> Optional[Dict[str, str]]:
        cur = self._conn.cursor()
        cur.execute("SELECT * FROM broker_credentials WHERE broker_type = ?", (broker_type,))
        row = cur.fetchone()
        if not row:
            return None
        return {
            "broker_type": row["broker_type"],
            "username": row["username"],
            "password": self._decrypt(row["password"]),
            "mfa_code": self._decrypt(row["mfa_code"]),
            "api_key": self._decrypt(row["api_key"]),
        }

    def load_all_broker_credentials(self) -> Dict[str, Dict[str, str]]:
        cur = self._conn.cursor()
        cur.execute("SELECT * FROM broker_credentials")
        result = {}
        for row in cur.fetchall():
            result[row["broker_type"]] = {
                "broker_type": row["broker_type"],
                "username": row["username"],
                "password": self._decrypt(row["password"]),
                "mfa_code": self._decrypt(row["mfa_code"]),
                "api_key": self._decrypt(row["api_key"]),
            }
        return result

    def delete_broker_credentials(self, broker_type: str) -> bool:
        cur = self._conn.cursor()
        cur.execute("DELETE FROM broker_credentials WHERE broker_type = ?", (broker_type,))
        self._conn.commit()
        return cur.rowcount > 0

    # ------------------------------------------------------------------
    # General app settings  (category / key / value)
    # ------------------------------------------------------------------

    def set_setting(self, category: str, key: str, value: Any) -> None:
        serialized = json.dumps(value) if not isinstance(value, str) else value
        cur = self._conn.cursor()
        cur.execute("""
            INSERT INTO app_settings (category, key, value, updated_at)
            VALUES (?, ?, ?, datetime('now'))
            ON CONFLICT(category, key) DO UPDATE SET
                value      = excluded.value,
                updated_at = excluded.updated_at
        """, (category, key, serialized))
        self._conn.commit()

    def get_setting(self, category: str, key: str, default: Any = None) -> Any:
        cur = self._conn.cursor()
        cur.execute("SELECT value FROM app_settings WHERE category = ? AND key = ?", (category, key))
        row = cur.fetchone()
        if not row:
            return default
        try:
            return json.loads(row["value"])
        except (json.JSONDecodeError, TypeError):
            return row["value"]

    def get_category(self, category: str) -> Dict[str, Any]:
        cur = self._conn.cursor()
        cur.execute("SELECT key, value FROM app_settings WHERE category = ?", (category,))
        result = {}
        for row in cur.fetchall():
            try:
                result[row["key"]] = json.loads(row["value"])
            except (json.JSONDecodeError, TypeError):
                result[row["key"]] = row["value"]
        return result

    def set_category(self, category: str, data: Dict[str, Any]) -> None:
        for key, value in data.items():
            self.set_setting(category, key, value)

    def delete_setting(self, category: str, key: str) -> bool:
        cur = self._conn.cursor()
        cur.execute("DELETE FROM app_settings WHERE category = ? AND key = ?", (category, key))
        self._conn.commit()
        return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Notification preferences
    # ------------------------------------------------------------------

    def set_notification_pref(self, key: str, enabled: bool) -> None:
        cur = self._conn.cursor()
        cur.execute("""
            INSERT INTO notification_preferences (key, enabled, updated_at)
            VALUES (?, ?, datetime('now'))
            ON CONFLICT(key) DO UPDATE SET
                enabled    = excluded.enabled,
                updated_at = excluded.updated_at
        """, (key, int(enabled)))
        self._conn.commit()

    def get_notification_prefs(self) -> Dict[str, bool]:
        cur = self._conn.cursor()
        cur.execute("SELECT key, enabled FROM notification_preferences")
        return {row["key"]: bool(row["enabled"]) for row in cur.fetchall()}

    def set_notification_prefs(self, prefs: Dict[str, bool]) -> None:
        for key, enabled in prefs.items():
            self.set_notification_pref(key, enabled)

    # ------------------------------------------------------------------
    # Bulk load / save for settings.json migration
    # ------------------------------------------------------------------

    def save_all_settings(self, pipeline: Dict, labels: Dict, notification: Dict,
                          general: Optional[Dict] = None) -> None:
        self.set_category("pipeline", pipeline)
        self.set_category("labels", labels)
        self.set_notification_prefs(notification)
        if general:
            self.set_category("general", general)

    def load_all_settings(self) -> Dict[str, Any]:
        return {
            "pipeline": self.get_category("pipeline"),
            "labels": self.get_category("labels"),
            "notification": self.get_notification_prefs(),
            "general": self.get_category("general"),
        }

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------

    def close(self) -> None:
        self._conn.close()
