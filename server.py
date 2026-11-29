#!/usr/bin/env python3
"""Statický server a sdílené API hodinové historie meteostanice.

Spuštění: python3 server.py --host 0.0.0.0 --port 8000
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sqlite3
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = Path.home() / ".local" / "share" / "sablona-pocasi" / "weather-history.sqlite3"
MAX_BODY_BYTES = 16_384
HOUR_SECONDS = 60 * 60
DAY_SECONDS = 24 * HOUR_SECONDS


class WeatherRequestHandler(SimpleHTTPRequestHandler):
    """Obslouží statické soubory i API pro sdílenou historii."""

    server_version = "WeatherStation/1.0"

    def __init__(self, *args, directory: str | None = None, db_path: Path, **kwargs):
        self.db_path = db_path
        super().__init__(*args, directory=directory or str(ROOT), **kwargs)

    def do_GET(self) -> None:
        route = urlsplit(self.path)
        if route.path == "/api/readings":
            self.handle_get_readings(parse_qs(route.query))
            return
        if route.path.startswith("/api/"):
            self.send_json(404, {"error": "Neznámý API endpoint."})
            return
        super().do_GET()

    def do_POST(self) -> None:
        route = urlsplit(self.path)
        if route.path != "/api/readings":
            self.send_json(404, {"error": "Neznámý API endpoint."})
            return

        try:
            reading = self.read_json_body()
            self.handle_post_reading(reading)
        except (ValueError, json.JSONDecodeError) as error:
            self.send_json(400, {"error": str(error) or "Neplatný JSON požadavek."})
        except sqlite3.Error:
            self.send_json(500, {"error": "Databázi historie se nepodařilo uložit."})

    def handle_get_readings(self, query: dict[str, list[str]]) -> None:
        station_id = query.get("station_id", ["default"])[0].strip() or "default"
        if len(station_id) > 120:
            self.send_json(400, {"error": "Identifikátor stanice je příliš dlouhý."})
            return

        try:
            requested_hours = int(query.get("hours", ["24"])[0])
        except ValueError:
            requested_hours = 24
        hours = min(max(requested_hours, 1), 24)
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

    def handle_post_reading(self, reading: object) -> None:
        if not isinstance(reading, dict):
            raise ValueError("Tělo požadavku musí být JSON objekt.")

        station_id = reading.get("stationId")
        if station_id is None or station_id == "":
            station_id = "default"
        if not isinstance(station_id, str) or len(station_id) > 120:
            raise ValueError("Neplatný identifikátor stanice.")

        temperature = self.parse_optional_number(reading.get("temperatureC"), "temperatureC")
        humidity = self.parse_optional_number(reading.get("humidityPct"), "humidityPct")
        pressure = self.parse_optional_number(reading.get("pressureHpa"), "pressureHpa")
        now = int(time.time())
        hour_bucket = now // HOUR_SECONDS
        cutoff = now - DAY_SECONDS

        with sqlite3.connect(self.db_path, timeout=10) as connection:
            connection.execute("DELETE FROM hourly_readings WHERE captured_at < ?", (cutoff,))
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

        self.send_json(200, {"saved": True, "stationId": station_id, "hourBucket": hour_bucket})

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
            "CREATE INDEX IF NOT EXISTS idx_hourly_readings_station_time "
            "ON hourly_readings (station_id, captured_at)"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Web meteostanice se sdílenou historií")
    parser.add_argument("--host", default="0.0.0.0", help="adresa serveru (výchozí: všechny síťové karty)")
    parser.add_argument("--port", type=int, default=8000, help="port HTTP serveru")
    parser.add_argument(
        "--db",
        type=Path,
        default=Path(os.environ.get("WEATHER_DB_PATH", DEFAULT_DB)),
        help="cesta k SQLite databázi (lze nastavit také WEATHER_DB_PATH)",
    )
    args = parser.parse_args()
    db_path = args.db.expanduser().resolve()
    initialize_database(db_path)

    handler = lambda *handler_args, **handler_kwargs: WeatherRequestHandler(  # noqa: E731
        *handler_args, db_path=db_path, **handler_kwargs
    )
    server = ThreadingHTTPServer((args.host, args.port), handler)
    print(f"Meteostanice běží na http://{args.host}:{args.port}/")
    print(f"Sdílená historie: {db_path}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer se ukončuje.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
