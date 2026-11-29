# Šablona zobrazení počasí (sablona-pocasi)

Nadčasová šablona **HTML + CSS + vanilla JS** pro zobrazení dat z vlastní
meteostanice. Aktuální hodnoty jsou teplota, časem také vlhkost a tlak.
Vítr ani stav oblohy se nezobrazují, protože je stanice podle zadání neměří.

## Co je v projektu

```
sablona-pocasi/
├── index.html
├── server.py                  statický server + sdílené API (Python standard library)
├── README.md
├── SPEC.md
├── assets/
│   ├── css/style.css
│   └── js/
│       ├── app.js
│       ├── config.js
│       ├── formatters.js
│       ├── history-store.js   klient API, žádné lokální ukládání
│       ├── icons.js
│       └── providers/
│           ├── weather-provider.js
│           ├── reading-mapper.js
│           ├── demo-provider.js
│           └── station-provider.js
└── data/
    ├── demo-reading.json      výchozí demo hodnoty
    └── sample-reading.json    příklad odpovědi reálné stanice
```

## Spuštění se sdílenou historií

Pro historii dostupnou z více zařízení je potřeba spustit server místo
jednoduchého statického serveru:

```sh
python3 server.py --host 0.0.0.0 --port 8000
```

Na počítači, kde server běží, otevři `http://localhost:8000`. Z jiného zařízení
ve stejné síti otevři `http://IP-ADRESA-SERVERU:8000` (IP zjistíš v nastavení
sítě počítače, který server hostí). Všechna zařízení pak používají stejnou
SQLite databázi na serveru. Její výchozí umístění je
`~/.local/share/sablona-pocasi/weather-history.sqlite3`; lze ho změnit volbou
`--db cesta/k/historii.sqlite3` nebo proměnnou prostředí `WEATHER_DB_PATH`.

Při nasazení na internet musí server běžet na veřejně dostupném hostiteli
s **trvalým diskem** a ideálně za HTTPS reverse proxy. Pokud se databáze při
restartu hostingu smaže, smaže se i historie. Přímý přístup k zápisovému API
nechraňují uživatelské účty — server proto bez doplnění autentizace nevystavuj
veřejně do internetu; pro vzdálený přístup použij VPN nebo zabezpečený proxy.

## Jak funguje historie

- Každé načtení pošle aktuální čtení na server. Server uchovává nejvýše jeden
  vzorek za hodinu a podle identifikátoru stanice sdílí ho mezi zařízeními.
- Záznamy starší než 24 hodin se průběžně mažou. Min/max i graf se počítají
  z měření, která server skutečně uložil.
- Kliknutím na kartu (nebo Enter/mezerníkem při jejím zaměření) se otevře graf.
- Historie se začne tvořit až od prvního úspěšného načtení; žádná zpětná data
  nejsou. Pokud aplikace neběží nebo server není dostupný, nové měření se neuloží.
- Historie je nyní **globální pro daný server a ID stanice**, ne pro celý internet.
  Zařízení musí používat stejnou adresu aplikace/API a stejné `station_id`.

## Demo data

Bez endpointu (`CONFIG.endpointUrl = null`) načte `DemoProvider` výchozí hodnoty
z [`data/demo-reading.json`](data/demo-reading.json) a mírně je obmění při
načítání. Jsou smyšlené, nikoli aktuální místní měření. Pokud je server spuštěný,
i demo vzorky se ukládají do sdílené historie pod ID `DEMO-01`.

## Jak napojit reálnou stanici

1. Nastav `endpointUrl` v [`assets/js/config.js`](assets/js/config.js), například:

   ```js
   endpointUrl: 'http://adresa-stanice/api/reading',
   ```

2. Stanice musí vracet JSON ve tvaru `data/sample-reading.json`:

   ```json
   {
     "station_id": "MOJE-STANICE-01",
     "observed_at": "2026-11-29T14:32:00+01:00",
     "temperature_c": 6.4,
     "humidity_pct": null,
     "pressure_hpa": null
   }
   ```

   Chybějící pole nebo `null` jsou povolené. Jakmile stanice začne posílat
   vlhkost či tlak, karta se automaticky aktivuje. `station_id` musí být stejné
   na všech zařízeních, která mají sdílet stejnou historii.

3. Pokud stránka a stanice nejsou na stejném originu, stanice musí povolit CORS.
   Čtení stanice probíhá v prohlížeči; sdílenou historii ukládá server aplikace.

## API

- `POST /api/readings` — uloží aktuální čtení do hodinového záznamu stanice.
- `GET /api/readings?station_id=...&hours=24` — vrátí její hodinové záznamy.

API běží na stejném originu jako stránka. Pokud frontend hostuješ zvlášť, nastav
v `config.js` `historyApiUrl` na cestu reverse proxy, která API zpřístupní pod
stejným originem.

## Licence

MIT
