# Šablona zobrazení počasí (sablona-pocasi)

Nadčasová, lean šablona **HTML + CSS + vanilla JS** pro zobrazení dat z vlastní
meteostanice — bez frameworků, bez build stepu, bez externích závislostí.

Stanice zatím umí jen **teplotu**. Vlhkost, tlak a příprava na vítr jsou plně
předpřipravené: karta existuje, vykresluje se a do napojení čidla zobrazuje
stav „bez dat“ (hodnota „–“ a poznámka *Čidlo zatím neposílá data*).

Celá pravidla mezi vrstvami definuje [`SPEC.md`](SPEC.md).

## Struktura

```
sablona-pocasi/
├── index.html                  markup + statické karty (od jiného contributora)
├── README.md
├── SPEC.md                     kontrakt projektu
├── assets/
│   ├── css/
│   │   └── style.css           design tokeny, karty, tmavý režim (od jiného contributora)
│   └── js/
│       ├── app.js              registr METRICS, render, periodická aktualizace
│       ├── config.js           CONFIG (endpoint, intervaly, název stanice)
│       ├── formatters.js       Intl formátování čísel a časů (cs-CZ)
│       ├── icons.js            inline SVG ikony (metriky + stavy oblohy)
│       └── providers/
│           ├── weather-provider.js   abstractní třída + typedefy
│           ├── mock-provider.js      simulace stanice s jedním čidlem
│           └── station-provider.js   fetch z reálné stanice + mapování raw payloadu
└── data/
    └── sample-reading.json     ukázkový raw payload stanice
```

## Rychlý náhled

Stačí otevřít `index.html` v prohlížeči. Protože JS načítá data přes `fetch`
(a některé prohlížeče blokují modulový import z `file://`), doporučuje se
spustit lokální server:

```sh
python3 -m http.server
# ⇒ http://localhost:8000
```

Bez nastaveného endpointu (`CONFIG.endpointUrl = null`) běží **MockProvider** —
simuluje stanici s teplotou (sezónní hodnota + denní chod, šum a setrvačnost),
ostatní metriky null a stav oblohy ze stavového automatu. Stránka je čitelná
i bez JavaScriptu (progresivní enhancement).

## Jak napojit reálnou stanici

1. **Nastavte endpoint** v [`assets/js/config.js`](assets/js/config.js):

   ```js
   export const CONFIG = {
     endpointUrl: 'http://adresa-stanice/api/reading', // null ⇒ MOCK
     // …
   };
   ```

2. **Formát raw JSON** — stanice musí vracet objekt ve stylu
   [`data/sample-reading.json`](data/sample-reading.json):

   ```json
   {
     "station_id": "MOJE-STANICE-01",
     "observed_at": "2026-11-29T14:32:00+01:00",
     "temperature_c": 6.4,
     "humidity_pct": null,
     "pressure_hpa": null,
     "wind_speed_ms": null,
     "condition": null
   }
   ```

   Jakékoli pole může chybět nebo být `null` — provider to toleruje a karta
   se vykreslí jako „bez dat“. Provider akceptuje i textová čísla (např. `"6.4"`).

3. **CORS.** Otevírá-li stránku z jiného origemenu, než odpovídá stanice,
   musí stanice posílat hlavičku `Access-Control-Allow-Origin` (nejjednodušeji
   `*`). Jinak požadavek zablokuje prohlížeč — app to oznámí červeným stavem a
   textem „Načtení se nezdařilo“ u poslední aktualizace. Požadavek má zabudovaný
   timeout (`CONFIG.requestTimeoutMs`).

## Jak doplnit vlhkost / tlak (a vítr)

- **Stanice začne posílat data** ⇒ nic měnit nemusíte. Jakmile
  `humidity_pct` / `pressure_hpa` / `wind_speed_ms` přestanou být `null`,
  karta se sama aktivuje: zmizí třída `metric-card--unavailable`, poznámka
  i pomlčka a objeví se formátovaná hodnota.
- **Nový metrik** (např. srážky) = dva malé kroky:
  1. jeden řádek do registru `METRICS` v [`assets/js/app.js`](assets/js/app.js)
     (`id`, `label`, `unit`, `key`, `digits`, `icon`),
  2. karta `#metric-<id>` v `index.html` (hodnota `#value-<id>`, poznámka
     `#note-<id>`; ikonu doplní JS, pokud span necháte prázdný).
  K tomu doplnit pole do normalizovaného readingu
  ([`providers/weather-provider.js`](assets/js/providers/weather-provider.js)),
  mapování v providerovi a případně ikonu v `icons.js`.

## Konvence

Komentáře a texty UI česky, identifikátory anglicky, odsazování 2 mezery,
UTF-8. Podrobnější pravidla viz SPEC.md.

## Licence

MIT
