FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WEATHER_DB_PATH=/data/weather-history.sqlite3

WORKDIR /app

RUN groupadd --system --gid 10001 weather \
    && useradd --system --uid 10001 --gid weather --home-dir /nonexistent weather \
    && mkdir -p /data \
    && chown 10001:10001 /data

COPY --chown=10001:10001 server.py index.html ./
COPY --chown=10001:10001 assets ./assets
COPY --chown=10001:10001 data ./data

VOLUME ["/data"]
EXPOSE 8000
USER 10001:10001

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=2)"]

CMD ["python", "server.py", "--host", "0.0.0.0", "--port", "8000", "--db", "/data/weather-history.sqlite3"]
