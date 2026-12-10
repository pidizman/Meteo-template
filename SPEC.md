# SPEC — Šablona zobrazení počasí (sablona-pocasi)

Tento soubor je **kontrakt** mezi vrstvami aplikace. Každý soubor musí dodržet
identifikátory, datový model i konvence uvedené níže.

## Záměr

Nadčasová, lean šablona (HTML + CSS + vanilla JS, bez frameworků a build stepu)
pro zobrazení dat z vlastní meteostanice. Zobrazujeme **pouze to, co stanice
umí změřit**: teplotu, a časem i vlhkost a tlak. Vlhkost a tlak jsou plně
předpřipravené — karta existuje, vykresluje se a do napojení čidla zobrazuje
stav „bez dat". Žádné vymyšlené hodnoty (stav oblohy apod.), které stanice
nehlásí.

## Struktura adresáře

```
sablona-pocasi/
├── index.html
├── server.py                  statické soubory + ingest API + SQLite
├── Dockerfile
├── README.md
├── SPEC.md                    (tento soubor)
├── k8s/
│   ├── weather-station.yaml    Deployment, Service, PVC
│   └── ingress.example.yaml
├── examples/
│   ├── esphome-http-request.yaml
│   └── home-assistant-automation.yaml
├── tests/
│   └── test_server.py
├── assets/
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── app.js
│       ├── config.js
│       ├── formatters.js
│       ├── history-store.js
│       ├── icons.js
│       └── providers/
│           ├── weather-provider.js
│           ├── reading-mapper.js
│           ├── demo-provider.js
│           └── station-provider.js
└── data/
    ├── demo-reading.json      ukázková data pro zobrazení šablony
    └── sample-reading.json    formát odpovědi reálné stanice
```

## Datový model (normalizovaný)

```js
/**
 * @typedef {Object} WeatherReading
 * @property {?number} temperatureC  teplota ve °C (null = není k dispozici)
 * @property {?number} humidityPct   relativní vlhkost v % (null = není k dispozici)
 * @property {?number} pressureHpa   tlak v hPa (null = není k dispozici)
 * @property {?string} observedAt    čas měření, ISO 8601
 * @property {?string} stationId     identifikátor stanice
 */
```

**Pravidlo:** jakýkoli metrik může být `null` — vrstva renderování to musí
vyřešit důstojně (karta zůstane, zobrazí se „–" a poznámka).

## Registr metrik (zdroj pravdy pro JS i HTML)

V `app.js` je konstanta `METRICS`:

| id            | label   | unit | data key      | formát            |
|---------------|---------|------|---------------|-------------------|
| `temperature` | Teplota | °C   | `temperatureC`| 1 desetinné místo |
| `humidity`    | Vlhkost | %    | `humidityPct` | celá číslica      |
| `pressure`    | Tlak    | hPa  | `pressureHpa` | celá číslica      |

`index.html` obsahuje statické karty přesně pro tato 3 id (progresivní
enhancement — bez JS je stránka čitelná), JS pouze plní hodnoty.

## Kontrakty HTML (identifikátory a třídy)

- `<html lang="cs">`, `charset=utf-8`, `meta viewport`, popisek, `theme-color`,
  vestavěné SVG favicon.
- Stylesheet: `assets/css/style.css`; skript: `<script type="module" src="assets/js/app.js">`.
- Horní lišta `.app-header` obsahující:
  - `#station-name` — název stanice (výchozí text „Počasí Město Libavá"),
  - `#status-indicator` — stavová tečka, třídy `status--ok | status--stale | status--error`,
  - `<time id="last-updated">` — poslední aktualizace (JS doplní `datetime` i text).
- `<main>`:
  - `<noscript>` upozornění,
  - `#history-status` — stav synchronizace se serverovou historií,
  - `<h2 class="metrics-heading" id="metrics-heading">`,
  - `<section class="metrics" id="metrics">` s `<article class="metric-card">`
    pro každý metrik — `id="metric-<id>"`, `data-metric="<id>"`. Vnitřek karty:
    - `<header class="metric-card__header">`
      - `<span class="metric-card__label">` (label z registru)
      - `<span class="metric-card__icon" aria-hidden="true">` (dekorativní, JS doplní SVG)
    - `<p class="metric-card__value" id="value-<id>">–<span class="metric-card__unit">unit</span></p>`
      (jednotka jako vnořený `<span>`, aby šla stylovat zvlášť)
    - `<p class="metric-card__note" id="note-<id>">` — poznámka / důvod nedostatku dat
    - `<p id="range-<id>">` — minimum a maximum z dostupné historie 24 h
    - `<p id="history-count-<id>">` — viditelný pokyn, že karta otevře graf
    - Karta je klávesnicí ovladatelná (`role="button"`, `tabindex="0"`) a otevírá `#history-dialog`.
    - Nejsou-li aktuální data, karta má navíc třídu `metric-card--unavailable`.
  - `#history-dialog` — přístupný nativní dialog s SVG grafem a historií ze sdíleného serveru.
  - Výběr bodu myší nebo klávesnicí ukáže přesný čas uložení a hodnotu na 2 desetinná místa.
- Graf zahrnuje dostupných 24 h na desktopu i mobilu, s 4 časovými popisky a 4 svislými čarami; teplotní osa na mobilu používá při menším rozsahu 0,5 °C.
- Žádný footer ani další text pod grafem.

## Kontrakty JS (ES moduly, bez závislostí)

- `config.js`:
  ```js
  export const CONFIG = {
    endpointUrl: '/api/latest?station_id=weather-station-01',
    stationId: 'weather-station-01',
    demoDataUrl: './data/demo-reading.json',  // null endpointUrl ⇒ DEMO
    historyApiUrl: '/api/readings',            // sdílené API serveru
    refreshIntervalMs: 60_000,
    requestTimeoutMs: 5_000,
    stationName: 'Počasí Město Libavá',
  };
  ```
- `providers/weather-provider.js`: abstractní třída `WeatherProvider` s metodou
  `async fetchReading() → WeatherReading` (ve výchozím stavu `throw`)
  + `@typedef` dokumentující normalizovaný reading.
- `providers/reading-mapper.js`: `mapRawToReading(raw)` — jediné mapování
  raw payloadu (`station_id`, `observed_at`, `temperature_c`, `humidity_pct`,
  `pressure_hpa`) na normalizovaný reading; chybějící pole ⇒ `null`.
  Využívají ho oba provideroři (shodný formát dat).
- `providers/demo-provider.js`: `DemoProvider extends WeatherProvider` —
  `fetch` na `demoDataUrl`, mapování přes mapper, mírně náhodně obmění nenulové
  hodnoty a `observedAt` přepíše na aktuální čas. Jsou to jasně jen ukázková,
  smyšlená data, ne předpověď ani skutečné měření.
- `providers/station-provider.js`: `StationProvider extends WeatherProvider` —
  `fetch` z `endpointUrl` s `AbortController` timeoutem a mapováním přes mapper.
- `formatters.js`: `formatValue(number, digits)`, `formatObservedAt(iso)`
  přes `Intl` s lokací `cs-CZ`, desetinná čárka.
- `icons.js`: `export function metricIconSvg(metricId)` — vrací inline SVG
  string pro danou metriku (žádné externí soubory, pro neznámé id univerzální
  ikona).
- `history-store.js`: klient GET endpointu `/api/readings` pro historii.
- `server.py`: Python standard library obsluhuje dashboard, `/api/latest`,
  `/api/readings`, `/api/ingest` a `/healthz`. Ingest vyžaduje Bearer token z
  `INGEST_API_TOKEN`. SQLite uchovává aktuální hodnotu i jeden vzorek za hodinu
  pro každé `station_id`.
- `Dockerfile`: image s neprivilegovaným uživatelem; `/data` je mount pro SQLite.
- `k8s/weather-station.yaml`: single-replica Deployment, PVC a interní Service.
  SQLite nasazení se škáluje jednou replikou.
- `examples/`: ukázka přímého `http_request.post` z ESPHome a ukázka
  Home Assistant `rest_command`/automatizace.
- `app.js`: inicializace provideru dle `CONFIG.endpointUrl` (null ⇒ Demo),
  periodická aktualizace, načítání historie, výpočet min/max, přístupné
  vykreslení SVG grafu v dialogu a ošetření chyb.
  Public entry point `init()` se volá na konci souboru (skript je `type="module"`,
  DOM je tedy připraven).

## Backend a ingest

- `POST /api/ingest` přijímá JSON `station_id`, `temperature_c`,
  `humidity_pct`, `pressure_hpa`; každá číselná hodnota může být `null`.
  Požadavek vyžaduje `Authorization: Bearer <INGEST_API_TOKEN>`.
- `GET /api/latest?station_id=...` vrací raw payload kompatibilní s mapperem.
- `GET /api/readings?station_id=...&hours=24` vrací hodinové vzorky.
- SQLite soubor je mimo image, na `/data/weather-history.sqlite3`; v Kubernetes
  je `/data` připojeno k PVC. Deployment musí zůstat na jedné replice.
- `GET /healthz` kontroluje dostupnost databáze.

## Kontrakty CSS (`assets/css/style.css`)

- Jeden soubor, bez frameworku, mobil-first, design tokeny v `:root`
  (barvy, rozestupy, poloměry, stíny, přechody, typografie).
- Nadčasový vzhled: systémová fontová sada, tekutá typografie přes `clamp()`,
  decentní „skleněné" karty, jemné přechody.
- Tmavý i světlý režim přes `@media (prefers-color-scheme: dark)`
  (tokeny se přepisují, komponenty ne).
- Layout karet: `display: grid` + `repeat(auto-fit, minmax(220px, 1fr))`.
- Stavy: `.metric-card--unavailable` (ztlumená hodnota, zvýrazněná poznámka),
  `.status--ok|--stale|--error` (barva tečky se předává custom property
  `--status-color`, aby ji nepřebily specifičtější základní selektory).
- Respektovat `prefers-reduced-motion`, stylovat `:focus-visible`,
  dostupné kontrasty. Bez frameworků, bez `@import`, bez externích fontů.

## Konvence kódu

- Komentáře a texty UI **česky**, identifikátory **anglicky**, JSDoc na
  veřejných funkcích/třídách.
- Odsazování 2 mezery, kódování UTF-8, žádné externí závislosti,
  žádný build step — stačí otevřít `index.html`, ideálně přes statický server.
- `data/sample-reading.json` ukazuje očekávaný raw payload stanice,
  `data/demo-reading.json` slouží k demonstraci zobrazení.
