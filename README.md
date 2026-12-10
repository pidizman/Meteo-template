# Meteostanice — dashboard a ingest API

Backend přijímá hodinová měření z Home Assistantu nebo přímo z ESPHome, ukládá
je do SQLite a poskytuje je existujícímu dashboardu. Kód backendu používá jen
standardní knihovnu Pythonu; databáze je soubor na perzistentním svazku.

## Datový tok

```text
ESPHome senzory → Home Assistant → POST /api/ingest
                              ↘ (nebo ESPHome http_request přímo)
API → SQLite na persistent volume → Dashboard (aktuální hodnoty + graf 24 h)
```

Každý požadavek vyžaduje Bearer token. API uloží aktuální hodnoty do tabulky
posledního měření a současně udržuje nejvýše jeden historický vzorek za hodinu
pro dané `station_id`. Historie se nemaže po 24 hodinách; dashboard si pro graf
vyžádá posledních 24 hodin. To znamená přibližně 8 760 řádků na stanici a rok.
Graf na desktopu i mobilu zahrnuje všechny dostupné vzorky za posledních 24 hodin.
Graf na mobilu zobrazuje celých 24 hodin a všechny dostupné hodinové vzorky.
Časová osa má čtyři popisky a čtyři svislé vodicí čáry po 8 hodinách. Při menším
teplotním rozsahu jsou dílky osy po 0,5 °C. Min/max zůstávají za 24 hodin.
Klepnutím na bod se zobrazí čas uložení včetně sekund a hodnota zaokrouhlená
na dvě desetinná místa.

## Lokální spuštění

```sh
export INGEST_API_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
python3 server.py --host 0.0.0.0 --port 8000 --db ./weather-history.sqlite3
```

- Dashboard: `http://localhost:8000`
- Health: `http://localhost:8000/healthz`
- Příjem měření: `POST http://localhost:8000/api/ingest`
- Aktuální hodnoty: `GET /api/latest?station_id=weather-station-01`
- Historie: `GET /api/readings?station_id=weather-station-01&hours=24`

Prozatímní ukázkový dashboard lze zapnout nastavením `endpointUrl: null` v
`assets/js/config.js`. Ve výchozím stavu stránka čte aktuální hodnoty z backendu
pro `weather-station-01`. Při změně ID uprav `CONFIG.stationId` i `station_id`
v `CONFIG.endpointUrl` v `assets/js/config.js`.

## Docker

Databázi nedáváme do image: při aktualizaci image by se ztratila. Image obsahuje
API a dashboard; `/data` je připojený perzistentní svazek, v němž SQLite soubor
přežije restart kontejneru.

```sh
docker build -t weather-station:latest .
export INGEST_API_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
docker volume create weather-history
docker run -d --name weather-station \
  --restart unless-stopped \
  -p 8000:8000 \
  -e INGEST_API_TOKEN \
  -e WEATHER_DB_PATH=/data/weather-history.sqlite3 \
  --mount source=weather-history,target=/data \
  weather-station:latest
```

## Kubernetes / Rancher

`k8s/weather-station.yaml` obsahuje PVC, Deployment s **jednou replikou** a
Service. SQLite je single-writer — Deployment neškáluj na více replik.
Manifesty míří do namespace `weather`.

### Příprava v Rancheru

1. V cílovém clusteru vytvoř nebo vyber Project a v něm namespace **`weather`**.
   Namespace nevytvářím v importovaném YAML, aby byl správně přiřazený k Projectu.
2. V namespace vytvoř Secret **`weather-station-api`** s klíčem
   **`ingest-api-token`**. Token vygeneruj mimo repozitář, například:
   `python3 -c 'import secrets; print(secrets.token_urlsafe(32))'`.
3. Ověř, že cluster má výchozí StorageClass. PVC požaduje `1Gi` a použije ji;
   pokud nemáš defaultní StorageClass, nastav v manifestu `storageClassName`.
4. Zkontroluj image v manifestu. Výchozí je veřejný
   `ghcr.io/pidizman/meteo-template:main`; pokud používáš vlastní image, změň ji
   a případně nastav `imagePullSecrets`.
5. V Cluster Exploreru importuj `k8s/weather-station.yaml` jako Kubernetes YAML.
   Vytvoří PVC, Deployment a Service. Stejný manifest lze nasadit přes
   `kubectl apply -f k8s/weather-station.yaml`.

Příklad nasazení přes `kubectl`:

```sh
kubectl create namespace weather
TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
kubectl -n weather create secret generic weather-station-api \
  --from-literal=ingest-api-token="$TOKEN"
kubectl apply -f k8s/weather-station.yaml
```

Pro přístup z Home Assistantu/ESPHome mimo cluster nastav Ingress nebo jiný
vstupní bod s HTTPS; příklad je v `k8s/ingress.example.yaml`. Uprav hostname,
TLS secret a případně `ingressClassName` podle Ingress controlleru v clusteru.
Token neposílej přes nešifrované veřejné HTTP.

**Záloha:** pravidelně zálohuj SQLite soubor z PVC. Ztráta PVC znamená ztrátu
historie; samotné opětovné vytvoření Podu databázi obnoví, pokud PVC zůstalo.

## Odesílání z Home Assistantu / ESPHome

Požadavek na ingest má tvar:

```json
{
  "station_id": "weather-station-01",
  "temperature_c": 21.7,
  "humidity_pct": 48.2,
  "pressure_hpa": 1012.4
}
```

Hodnoty, které čidlo ještě neměří, mohou být `null`. Token se posílá v hlavičce
`Authorization: Bearer …`.

### Home Assistant automation

Vlož obsah `examples/home-assistant-automation.yaml` do své konfigurace,
nahraď názvy `sensor.meteostanice_*` svými ESPHome entitami a do `secrets.yaml`
dej URL a token:

```yaml
weather_api_url: "https://weather.example.com/api/ingest"
weather_api_authorization: "Bearer SEM_VLOZ_TOKEN"
```

Ukázková automatizace posílá data každou hodinu v celou. V `rest_command`
jsou Jinja šablony, které při nedostupném čidle pošlou `null`, nikoli nulu.

### ESPHome přímo

Pokud chceš posílat data přímo z ESPHome bez automatizace Home Assistantu,
použij ukázku `examples/esphome-http-request.yaml`. Doplň ID svých senzorů,
URL backendu a `weather_api_authorization` do ESPHome `secrets.yaml`. Při použití
HTTPS nech ověřování certifikátu zapnuté.

## Napojení dashboardu

`CONFIG.endpointUrl` v `assets/js/config.js` ukazuje na `/api/latest` a
`CONFIG.historyApiUrl` na `/api/readings`. Oba endpointy běží na stejném originu
jako dashboard, takže prohlížeč nepotřebuje přístupový ingest token. Token zůstává
jen v Home Assistantu/ESPHome a jako Kubernetes Secret.

## Licence

MIT
