# SPEC — Šablona zobrazení počasí (sablona-pocasi)

Tento soubor je **kontrakt** mezi vrstvami aplikace. Každý soubor musí dodržet
identifikátory, datový model i konvence uvedené níže.

## Záměr

Nadčasová, lean šablona (HTML + CSS + vanilla JS, bez frameworků a build stepu)
pro zobrazení dat z vlastní meteostanice. Stanice zatím umí jen **teplotu**;
vlhkost, tlak (a příprava na vítr) musí být plně předpřipravené — karta existuje,
vykresluje se a do napojení čidla zobrazuje stav „bez dat“.

## Struktura adresáře

```
sablona-pocasi/
├── index.html
├── README.md
├── SPEC.md                 (tento soubor)
├── assets/
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── app.js
│       ├── config.js
│       ├── formatters.js
│       ├── icons.js
│       └── providers/
│           ├── weather-provider.js
│           ├── mock-provider.js
│           └── station-provider.js
└── data/
    └── sample-reading.json
```

## Datový model (normalizovaný)

```js
/**
 * @typedef {'clear'|'partly-cloudy'|'cloudy'|'rain'|'snow'|'fog'|'storm'} WeatherCondition
 *
 * @typedef {Object} WeatherReading
 * @property {?number} temperatureC  teplota ve °C (null = není k dispozici)
 * @property {?number} humidityPct   relativní vlhkost v % (null = není k dispozici)
 * @property {?number} pressureHpa   tlak v hPa (null = není k dispozici)
 * @property {?number} windSpeedMs   rychlost větru v m/s (null = není k dispozici)
 * @property {?WeatherCondition} condition      stav oblohy (null = neznámý)
 * @property {?string} observedAt    čas měření, ISO 8601
 * @property {?string} stationId     identifikátor stanice
 */
```

**Pravidlo:** jakýkoli metrik může být `null` — vrstva renderování to musí
vyřešit důstojně (karta zůstane, zobrazí se "–" a poznámka).

## Registr metrik (zdroj pravdy pro JS i HTML)

V `app.js` je konstanta `METRICS`:

| id            | label    | unit  | data key       | formát                       |
|---------------|----------|-------|----------------|------------------------------|
| `temperature` | Teplota  | °C    | `temperatureC` | 1 desetinné místo            |
| `humidity`    | Vlhkost  | %     | `humidityPct`  | celá číslica                 |
| `pressure`    | Tlak     | hPa   | `pressureHpa`  | celá číslica                 |
| `wind`        | Vítr     | m/s   | `windSpeedMs`  | 1 desetinné místo            |

`index.html` obsahuje statické karty přesně pro tato 4 id (progresivní
enhancement — bez JS je stránka čitelná), JS pouze plní hodnoty.

## Kontrakty HTML (identifikátory a třídy)

- `<html lang="cs">`, `charset=utf-8`, `meta viewport`, popisek, `theme-color`.
- Stylesheet: `assets/css/style.css`; skript: `<script type="module" src="assets/js/app.js">`.
- Horní lišta `.app-header` obsahující:
  - `#station-name` — název stanice (výchozí text "Moje meteostanice"),
  - `#status-indicator` — stavová tečka, třídy `status--ok | status--stale | status--error`,
  - `<time id="last-updated">` — poslední aktualizace (JS doplní `datetime` i text).
- `<main>` → banner stavu oblohy:
  - `#condition-badge` s atributem `data-condition="clear|…|storm|unknown"`,
    uvnitř `#condition-icon` (JS vloží SVG) a `#condition-text` (JS vloží popis česky).
- `<section class="metrics" id="metrics">` s `<article class="metric-card">`
  pro každou metric — `id="metric-<id>"`, `data-metric="<id>"`. Vnitřek karty:
  - `<header class="metric-card__header">`
    - `<span class="metric-card__label">` (label z registru)
    - `<span class="metric-card__icon" aria-hidden="true">` (decorative)
  - `<p class="metric-card__value" id="value-<id>">–<span class="metric-card__unit">unit</span></p>`
    (jednotka jako vnořený `<span>`, aby šla stylovat zvlášť)
  - `<p class="metric-card__note" id="note-<id>">` — poznámka / důvod nedostatku dat
  - Nejsou-li data, karta má navíc třídu `metric-card--unavailable`.
- `<noscript>` upozornění, footer `.app-footer`.

## Kontrakty JS (ES moduly, bez závislostí)

- `config.js`:
  ```js
  export const CONFIG = {
    endpointUrl: null,          // URL, ze které stanice vrací JSON; null ⇒ MOCK
    refreshIntervalMs: 60_000,
    requestTimeoutMs: 5_000,
    stationName: 'Moje meteostanice',
  };
  ```
- `providers/weather-provider.js`: abstractní třída `WeatherProvider` s metodou
  `async fetchReading() → WeatherReading` (ve výchozím stavu `throw`).
- `providers/mock-provider.js`: `MockProvider extends WeatherProvider` — simuluje
  stanici, která má zatím jen teplotu (humidity/pressure/wind = `null`),
  condition odvozený jednoduchou simulací, `observedAt` aktuální čas.
- `providers/station-provider.js`: `StationProvider extends WeatherProvider` —
  `fetch` s `AbortController` timeoutem, mapování raw payloadu (viz
  `data/sample-reading.json`: `station_id`, `observed_at`, `temperature_c`,
  `humidity_pct`, `pressure_hpa`, `wind_speed_ms`) na `WeatherReading`;
  chybějící pole ⇒ `null`.
- `formatters.js`: `formatValue(number, digits)`, `formatObservedAt(iso)` atd.
  přes `Intl` s lokací `cs-CZ`, desetinná čárka.
- `icons.js`: `export function weatherIconSvg(condition)` a
  `export function metricIconSvg(metricId)` — vrací inline SVG string
  (žádné externí soubory).
- `app.js`: inicializace provideru dle `CONFIG.endpointUrl`, periodická
  aktualizace (`setInterval`), ošetření chyb (přepnut statusu, poznámka),
  naplnění karet podle registru `METRICS`, nastavení `#condition-badge`.
  Public entry point: `init()` — volán na konci souboru po `DOMContentLoaded`
  (nebo rovnou, protože skript je `type="module"`).

## Kontrakty CSS (`assets/css/style.css`)

- Jeden soubor, bez frameworku, mobil-first, design tokeny v `:root`
  (barvy, rozestupy, poloměry, stíny, přechody, typografie).- Nadčasový vzhled: systémová fontová sada, tekutá typografie přes
  `clamp()`, decentní "skleněné" karty, jemné přechody.
- Tmavý i světlý režim přes `@media (prefers-color-scheme: dark)`
  (tokeny se přepisují, komponenty ne).
- Layout karet: `display: grid` + `repeat(auto-fit, minmax(220px, 1fr))`.
- Stavy: `.metric-card--unavailable`, `.status--ok|--stale|--error`,
  `[data-condition="…"]` tématika banneru.
- Respektovat `prefers-reduced-motion`, stylovat `:focus-visible`,
  dostupné kontrasty. Bez frameworků, bez `@import`, bez externích fontů.

## Konvence kódu

- Komentáře a texty UI **česky**, identifikátory **anglicky**, JSDoc na
  veřejných funkcích/třídách.
- Odsazování 2 mezery, kódování UTF-8, žádné externí závislosti,
  žádný build step — stačí otevřít `index.html` nebo je poslat přes
  libovolný statický server.
- `data/sample-reading.json` ukazuje očekávaný raw payload stanice.
