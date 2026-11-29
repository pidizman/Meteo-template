# Šablona zobrazení počasí (sablona-pocasi)

Nadčasová, lean šablona **HTML + CSS + vanilla JS** pro zobrazení dat z vlastní
meteostanice — bez frameworků, bez build stepu, bez externích závislostí.

Zobrazuje se **přesně to, co stanice umí změřit**: teplota, a časem vlhkost a
tlak. Karty pro vlhkost a tlak jsou připravené: než se přidají čidla, zobrazují
stav „bez dat" (hodnota „–" a poznámka *Čidlo zatím neposílá data*). Žádné
příkrasy, které stanice nehlásí.

Celá pravidla mezi vrstvami definuje [`SPEC.md`](SPEC.md).

## Struktura

```
sablona-pocasi/
├── index.html                  markup + statické karty
├── README.md
├── SPEC.md                     kontrakt projektu
├── assets/
│   ├── css/
│   │   └── style.css           design tokeny, karty, tmavý režim
│   └── js/
│       ├── app.js              registr METRICS, render, periodická aktualizace
│       ├── config.js           CONFIG (endpoint, intervaly, název stanice)
│       ├── formatters.js       Intl formátování čísel a časů (cs-CZ)
│       ├── history-store.js     hodinová historie v localStorage (24 h)
│       ├── icons.js            inline SVG ikony metrik
│       └── providers/
│           ├── weather-provider.js   abstractní třída + typedef
│           ├── reading-mapper.js     mapování raw JSON → normalizovaný reading
│           ├── demo-provider.js      ukázková data z data/demo-reading.json
│           └── station-provider.js   fetch z reálné stanice + timeout
└── data/
    ├── demo-reading.json       ukázková data pro zobrazení šablony
    └── sample-reading.json     formát odpovědi reálné stanice
```

## Rychlý náhled

Stačí otevřít `index.html` v prohlížeči. Protože JS načítá data přes `fetch`
(a některé prohlížeče blokují modulový import z `file://`), doporučuje se
spustit lokální server:

```sh
python3 -m http.server
# ⇒ http://localhost:8000
```

Bez nastaveného endpointu (`CONFIG.endpointUrl = null`) běží **DemoProvider** —
načte výchozí hodnoty z [`data/demo-reading.json`](data/demo-reading.json) a při
každém načtení je lehce náhodně obmění, aby bylo vidět chování živého dashboardu.
Jde o smyšlená ukázková, nikoli aktuální místní data. Chceš-li vidět stav „bez
dat", přepiš v JSON souboru některou hodnotu na `null`. Stránka je čitelná i bez
JavaScriptu (progresivní enhancement).

## Jak napojit reálnou stanici

1. **Nastavte endpoint** v [`assets/js/config.js`](assets/js/config.js):

   ```js
   export const CONFIG = {
     endpointUrl: 'http://adresa-stanice/api/reading', // null ⇒ DEMO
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
     "pressure_hpa": null
   }
   ```

   Jakékoli pole může chybět nebo být `null` — mapper to toleruje a karta
   se vykreslí jako „bez dat". Akceptována jsou i textová čísla (např. `"6.4"`).

3. **CORS.** Otevírá-li stránku z jiného origemenu, než odpovídá stanice,
   musí stanice posílat hlavičku `Access-Control-Allow-Origin` (nejjednodušeji
   `*`). Jinak požadavek zablokuje prohlížeč — app to oznámí červeným stavem a
   textem „Načtení se nezdařilo" u poslední aktualizace. Požadavek má zabudovaný
   timeout (`CONFIG.requestTimeoutMs`).

## Minima, maxima a hodinový graf

Každá karta ukazuje minimum a maximum z naměřených vzorků za posledních 24 hodin.
Kliknutím na kartu (nebo jejím otevřením klávesou Enter/mezerník) se zobrazí
modální okno s grafem. Vzorky se ukládají nejvýše jednou za hodinu do `localStorage`
v tomto prohlížeči; při další návštěvě na stejném zařízení zůstanou dostupné.
Nejde o serverovou ani sdílenou historii a prohlížeč ji může smazat.

Historie se začne plnit až od prvního načtení stránky, kdy jsou data k dispozici.
Protože nyní jsou demo hodnoty smyšlené, i jejich graf je jen demonstrace.
Pokud stránka nebo zařízení neběží, záznam za danou hodinu nevznikne.

## Jak doplnit vlhkost / tlak

- **Stanice začne posílat data** ⇒ nic měnit nemusíte. Jakmile
  `humidity_pct` / `pressure_hpa` přestanou být `null`, karta se sama aktivuje:
  zmizí třída `metric-card--unavailable`, poznámka i pomlčka a objeví se
  formátovaná hodnota.
- **Nový metrik** (např. dešťová srážkoměrná lať) = malé kroky:
  1. jeden řádek do registru `METRICS` v [`assets/js/app.js`](assets/js/app.js)
     (`id`, `label`, `unit`, `key`, `digits`),
  2. karta `#metric-<id>` v `index.html` (hodnota `#value-<id>`, poznámka
     `#note-<id>`; ikonu doplní JS, pokud span necháte prázdný — vlastní ikonu
     přidejte do `icons.js`),
  3. pole do normalizovaného readingu
     ([`providers/weather-provider.js`](assets/js/providers/weather-provider.js))
     a mapování v [`providers/reading-mapper.js`](assets/js/providers/reading-mapper.js).

## Konvence

Komentáře a texty UI česky, identifikátory anglicky, odsazování 2 mezery,
UTF-8. Podrobnější pravidla viz SPEC.md.

## Licence

MIT
