import json
import os
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import WeatherRequestHandler, initialize_database

TEST_TOKEN = "test-weather-token"


class WeatherApiTest(unittest.TestCase):
    def setUp(self):
        self.previous_token = os.environ.get("INGEST_API_TOKEN")
        os.environ["INGEST_API_TOKEN"] = TEST_TOKEN
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "weather.sqlite3"
        initialize_database(self.db_path)

        def handler(*args, **kwargs):
            return WeatherRequestHandler(*args, db_path=self.db_path, **kwargs)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.temp_dir.cleanup()
        if self.previous_token is None:
            os.environ.pop("INGEST_API_TOKEN", None)
        else:
            os.environ["INGEST_API_TOKEN"] = self.previous_token

    def request_json(self, path, payload=None, token=None):
        body = None if payload is None else json.dumps(payload).encode("utf-8")
        headers = {"Accept": "application/json"}
        if body is not None:
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = f"Bearer {token}"
        request = Request(self.base_url + path, data=body, headers=headers)
        try:
            with urlopen(request, timeout=3) as response:
                return response.status, json.load(response)
        except HTTPError as error:
            return error.code, json.loads(error.read())

    def test_ingest_requires_bearer_token(self):
        status, body = self.request_json(
            "/api/ingest",
            {"station_id": "test", "temperature_c": 20},
        )
        self.assertEqual(status, 401)
        self.assertIn("Bearer", body["error"])

    def test_ingest_latest_and_hourly_history(self):
        original = {
            "station_id": "garden-station",
            "temperature_c": 18.5,
            "humidity_pct": None,
            "pressure_hpa": 1008.2,
        }
        status, body = self.request_json("/api/ingest", original, TEST_TOKEN)
        self.assertEqual(status, 201)
        self.assertTrue(body["saved"])

        # Druhé čtení v téže hodině aktualizuje aktuální stav a doplní
        # chybějící vlhkost, ale nevytvoří druhý hodinový vzorek.
        status, _ = self.request_json(
            "/api/ingest",
            {
                "station_id": "garden-station",
                "temperature_c": 19.1,
                "humidity_pct": 61.0,
                "pressure_hpa": 1008.5,
            },
            TEST_TOKEN,
        )
        self.assertEqual(status, 201)

        status, latest = self.request_json("/api/latest?station_id=garden-station")
        self.assertEqual(status, 200)
        self.assertEqual(latest["temperature_c"], 19.1)

        status, history = self.request_json("/api/readings?station_id=garden-station&hours=24")
        self.assertEqual(status, 200)
        self.assertEqual(len(history["readings"]), 1)
        self.assertEqual(history["readings"][0]["temperatureC"], 18.5)
        self.assertEqual(history["readings"][0]["humidityPct"], 61.0)

    def test_health_endpoint(self):
        status, body = self.request_json("/healthz")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")

    def test_rejects_non_numeric_measurement(self):
        status, body = self.request_json(
            "/api/ingest",
            {"station_id": "test", "temperature_c": "teplo"},
            TEST_TOKEN,
        )
        self.assertEqual(status, 400)
        self.assertIn("číslo", body["error"])


if __name__ == "__main__":
    unittest.main()
