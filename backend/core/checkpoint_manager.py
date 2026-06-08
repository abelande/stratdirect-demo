"""SQLite-backed checkpoint persistence for module run states."""

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


class CheckpointManager:
    """Tracks module execution state with save-point timestamps."""

    def __init__(self, db_path: str | Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS checkpoints (
                    module TEXT NOT NULL,
                    run_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    started_at TEXT,
                    completed_at TEXT,
                    error_message TEXT,
                    config_snapshot TEXT,
                    output_ref TEXT,
                    PRIMARY KEY (module, run_id)
                )
            """)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS checkpoint_latest (
                    module TEXT PRIMARY KEY,
                    last_success_at TEXT,
                    last_run_at TEXT,
                    last_status TEXT,
                    last_run_id TEXT
                )
            """)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS module_outputs (
                    run_id TEXT PRIMARY KEY,
                    module TEXT NOT NULL,
                    output_data TEXT,
                    output_path TEXT
                )
            """)

    def start_run(self, module: str, run_id: str, config: dict) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._conn() as conn:
            conn.execute(
                """INSERT OR REPLACE INTO checkpoints
                   (module, run_id, status, started_at, config_snapshot)
                   VALUES (?, ?, 'running', ?, ?)""",
                (module, run_id, now, json.dumps(config, default=str)),
            )
            conn.execute(
                """INSERT INTO checkpoint_latest (module, last_run_at, last_status, last_run_id)
                   VALUES (?, ?, 'running', ?)
                   ON CONFLICT(module) DO UPDATE SET
                     last_run_at=excluded.last_run_at,
                     last_status=excluded.last_status,
                     last_run_id=excluded.last_run_id""",
                (module, now, run_id),
            )

    def complete_run(self, module: str, run_id: str, output_ref: str = None) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._conn() as conn:
            conn.execute(
                """UPDATE checkpoints
                   SET status='success', completed_at=?, output_ref=?
                   WHERE module=? AND run_id=?""",
                (now, output_ref, module, run_id),
            )
            conn.execute(
                """UPDATE checkpoint_latest
                   SET last_success_at=?, last_status='success'
                   WHERE module=?""",
                (now, module),
            )

    def fail_run(self, module: str, run_id: str, error: str) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._conn() as conn:
            conn.execute(
                """UPDATE checkpoints
                   SET status='error', completed_at=?, error_message=?
                   WHERE module=? AND run_id=?""",
                (now, error, module, run_id),
            )
            conn.execute(
                """UPDATE checkpoint_latest SET last_status='error' WHERE module=?""",
                (module,),
            )

    def get_latest(self, module: str) -> Optional[Dict[str, Any]]:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM checkpoint_latest WHERE module=?", (module,)
            ).fetchone()
            return dict(row) if row else None

    def get_all_latest(self) -> Dict[str, Dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute("SELECT * FROM checkpoint_latest").fetchall()
            return {row["module"]: dict(row) for row in rows}

    def get_run_history(self, module: str, limit: int = 10) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                """SELECT * FROM checkpoints WHERE module=?
                   ORDER BY started_at DESC LIMIT ?""",
                (module, limit),
            ).fetchall()
            return [dict(r) for r in rows]

    def save_output(self, run_id: str, module: str, data: Any, as_file: bool = False) -> str:
        if as_file:
            output_dir = self.db_path.parent / "outputs"
            output_dir.mkdir(exist_ok=True)
            path = output_dir / f"{run_id}.json"
            path.write_text(json.dumps(data, default=str))
            with self._conn() as conn:
                conn.execute(
                    "INSERT OR REPLACE INTO module_outputs (run_id, module, output_path) VALUES (?, ?, ?)",
                    (run_id, module, str(path)),
                )
            return str(path)
        else:
            serialized = json.dumps(data, default=str)
            with self._conn() as conn:
                conn.execute(
                    "INSERT OR REPLACE INTO module_outputs (run_id, module, output_data) VALUES (?, ?, ?)",
                    (run_id, module, serialized),
                )
            return run_id

    def get_output(self, run_id: str) -> Optional[Any]:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM module_outputs WHERE run_id=?", (run_id,)
            ).fetchone()
            if not row:
                return None
            if row["output_data"]:
                return json.loads(row["output_data"])
            if row["output_path"]:
                return json.loads(Path(row["output_path"]).read_text())
            return None
