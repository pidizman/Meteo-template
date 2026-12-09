#!/usr/bin/env python3
"""Statický dashboard a API pro ingest měření do SQLite."""

from __future__ import annotations

import argparse
import json
import math
import os
import secrets
import sqlite3
import time
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = Path(os.environ.get(
    "WEATHER_DB_PATH",
    str(Path.home() / ".local" / "share" / "sablona-pocasi" / "weather-history.sqlite3"),
))
MAX_BODY_BYTES = 16_384
HOUR_SECONDS = 60 * 60
MAX_HISTORY_HOURS = 24 * 31


class WeatherRequestHandler(SimpleHTTPRequestHandler):
    """Obslouží statické soubory, dashboard a JSON API."""

    server_version = "WeatherStation/1.0"

    def __init__(self, *args, directory: str | None = None, db_path: Path, **kwargs):
        self.db_path = db_path
        super().__init__(*args, directory=directory or str(ROOT), **kwargs)

    def do_GET(self) -> None:
        route = urlsplit(self.path)
        query = parse_qs(route.query)
        if route.path == "/healthz":
            self.handle_health()
        elif route.path == "/api/latest":
            self.handle_latest(query)
        elif route.path == "/api/readings":
            self.handle_readings(query)
        elif route.path.startswith("/api/"):
            self.send_json(404, {"error": "Neznámý API endpoint."})
        else:
            super().do_GET()

    def do_POST(self) -> None:
        route = urlsplit(self.path)
        if route.path != "/api/ingest":
            self.send_json(404, {"error": "Neznámý API endpoint."})
            return
        if not self.authorized_for_ingest():
            return

        try:
            payload = self.read_json_body()
            self.ingest(payload)
        except ValueError as error:
            self.send_json(400, {"error": str(error) or "Neplatný JSON požadavek."})
        except sqlite3.Error:
            self.send_json(500, {"error": "Databázi měření se nepodařilo uložit."})

    def handle_health(self) -> None:
        try:
            with sqlite3.connect(self.db_path, timeout=5) as connection:
                connection.execute("SELECT 1").fetchone()
        except sqlite3.Error:
            self.send_json(503, {"status": "unhealthy", "database": "unavailable"})
            return
        self.send_json(200, {"status": "ok"})

    def handle_latest(self, query: dict[str, list[str]]) -> None:
        station_id = self.station_id_from_query(query)
        if station_id is None:
            return
        with sqlite3.connect(self.db_path) as connection:
            row = connection.execute(
                """
                SELECT captured_at, temperature_c, humidity_pct, pressure_hpa
                FROM latest_readings WHERE station_id = ?
                """,
                (station_id,),
            ).fetchone()
        if row is None:
            self.send_json(404, {"error": "Pro tuto stanici zatím nejsou žádná měření."})
            return

        observed_at = datetime.fromtimestamp(row[0], timezone.utc).isoformat().replace("+00:00", "Z")
        self.send_json(
            200,
            {
                "station_id": station_id,
                "observed_at": observed_at,
                "temperature_c": row[1],
                "humidity_pct": row[2],
                "pressure_hpa": row[3],
            },
        )

    def handle_readings(self, query: dict[str, list[str]]) -> None:
        station_id = self.station_id_from_query(query)
        if station_id is None:
            return
        try:
            requested_hours = int(query.get("hours", ["24"])[0])
        except ValueError:
            requested_hours = 24
        hours = min(max(requested_hours, 1), MAX_HISTORY_HOURS)
        cutoff = int(time.time()) - hours * HOUR_SECONDS

        with sqlite3.connect(self.db_path) as connection:
            rows = connection.execute(
                """
                SELECT captured_at, temperature_c, humidity_pct, pressure_hpa
                FROM hourly_readings
                WHERE station_id = ? AND captured_at >= ?
                ORDER BY captured_at ASC
                """,
                (station_id, cutoff),
            ).fetchall()

        self.send_json(
            200,
            {
                "stationId": station_id,
                "readings": [
                    {
                        "at": int(row[0] * 1000),
                        "temperatureC": row[1],
                        "humidityPct": row[2],
                        "pressureHpa": row[3],
                    }
                    for row in rows
                ],
            },
        )

    def ingest(self, payload: object) -> None:
        if not isinstance(payload, dict):
            raise ValueError("Tělo požadavku musí být JSON objekt.")

        station_id = payload.get("station_id", payload.get("stationId"))
        if not isinstance(station_id, str) or not station_id.strip() or len(station_id) > 120:
            raise ValueError("Pole station_id musí obsahovat identifikátor stanice do 120 znaků.")
        station_id = station_id.strip()

        temperature = self.parse_optional_number(
            payload.get("temperature_c", payload.get("temperatureC")), "temperature_c"
        )
        humidity = self.parse_optional_number(
            payload.get("humidity_pct", payload.get("humidityPct")), "humidity_pct"
        )
        pressure = self.parse_optional_number(
            payload.get("pressure_hpa", payload.get("pressureHpa")), "pressure_hpa"
        )
        if all(value is None for value in (temperature, humidity, pressure)):
            raise ValueError("Požadavek neobsahuje žádnou číselnou hodnotu měření.")

        now = int(time.time())
        hour_bucket = now // HOUR_SECONDS
        with sqlite3.connect(self.db_path, timeout=10) as connection:
            connection.execute(
                """
                INSERT INTO latest_readings (
                    station_id, captured_at, temperature_c, humidity_pct, pressure_hpa
                ) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(station_id) DO UPDATE SET
                    captured_at = excluded.captured_at,
                    temperature_c = excluded.temperature_c,
                    humidity_pct = excluded.humidity_pct,
                    pressure_hpa = excluded.pressure_hpa
                """,
                (station_id, now, temperature, humidity, pressure),
            )
            connection.execute(
                """
                INSERT INTO hourly_readings (
                    station_id, hour_bucket, captured_at,
                    temperature_c, humidity_pct, pressure_hpa
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(station_id, hour_bucket) DO UPDATE SET
                    temperature_c = COALESCE(hourly_readings.temperature_c, excluded.temperature_c),
                    humidity_pct = COALESCE(hourly_readings.humidity_pct, excluded.humidity_pct),
                    pressure_hpa = COALESCE(hourly_readings.pressure_hpa, excluded.pressure_hpa)
                """,
                (station_id, hour_bucket, now, temperature, humidity, pressure),
            )

        self.send_json(201, {"saved": True, "station_id": station_id, "hour_bucket": hour_bucket})

    def station_id_from_query(self, query: dict[str, list[str]]) -> str | None:
        station_id = query.get("station_id", ["default"])[0].strip() or "default"
        if len(station_id) > 120:
            self.send_json(400, {"error": "Identifikátor stanice je příliš dlouhý."})
            return None
        return station_id

    def authorized_for_ingest(self) -> bool:
        expected = os.environ.get("INGEST_API_TOKEN", "")
        if not expected:
            self.send_json(503, {"error": "Server nemá nakonfigurovaný INGEST_API_TOKEN."})
            return False
        scheme, separator, supplied = self.headers.get("Authorization", "").partition(" ")
        if scheme.lower() != "bearer" or not separator or not secrets.compare_digest(supplied, expected):
            self.send_json(401, {"error": "Neplatný nebo chybějící Bearer token."})
            return False
        return True

    def read_json_body(self) -> object:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise ValueError("Neplatná délka požadavku.") from error
        if length <= 0 or length > MAX_BODY_BYTES:
            raise ValueError("Tělo požadavku chybí nebo je příliš velké.")
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except UnicodeDecodeError as error:
            raise ValueError("Požadavek musí být kódován v UTF-8.") from error

    @staticmethod
    def parse_optional_number(value: object, field: str) -> float | None:
        if value is None:
            return None
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"Pole {field} musí být číslo nebo null.")
        number = float(value)
        if not math.isfinite(number):
            raise ValueError(f"Pole {field} musí být konečné číslo.")
        return number

    def send_json(self, status: int, payload: dict[str, object]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def initialize_database(db_path: Path) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(db_path) as connection:
        connection.execute("PRAGMA journal_mode = WAL")
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS hourly_readings (
                station_id TEXT NOT NULL,
                hour_bucket INTEGER NOT NULL,
                captured_at INTEGER NOT NULL,
                temperature_c REAL,
                humidity_pct REAL,
                pressure_hpa REAL,
                PRIMARY KEY (station_id, hour_bucket)
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS latest_readings (
                station_id TEXT PRIMARY KEY,
                captured_at INTEGER NOT NULL,
                temperature_c REAL,
                humidity_pct REAL,
                pressure_hpa REAL
            )
            """
        )
        connection.execute(
            "CREATE INDEX IF NOT EXISTS idx_hourly_readings_station_time "
            "ON hourly_readings (station_id, captured_at)"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Meteostanice API a dashboard")
    parser.add_argument("--host", default="0.0.0.0", help="adresa serveru")
    parser.add_argument("--port", type=int, default=8000, help="port HTTP serveru")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB, help="cesta k SQLite databázi")
    args = parser.parse_args()
    db_path = args.db.expanduser().resolve()
    initialize_database(db_path)

    def handler(*handler_args, **handler_kwargs):
        return WeatherRequestHandler(*handler_args, db_path=db_path, **handler_kwargs)

    server = ThreadingHTTPServer((args.host, args.port), handler)
    print(f"Meteostanice běží na http://{args.host}:{args.port}/")
    print(f"SQLite databáze: {db_path}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer se ukončuje.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
