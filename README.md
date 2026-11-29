# Šablona zobrazení počasí (sablona-pocasi)

Nadčasová šablona **HTML + CSS + vanilla JS** pro vlastní meteostanici.
Zobrazuje teplotu a předpřipravené karty pro vlhkost a tlak. Vítr ani stav
oblohy se nezobrazují, protože je stanice podle zadání neměří.

## Spuštění a sdílená historie

Pro společnou historii mezi zařízeními spusť malý API server:

```sh
python3 server.py --host 0.0.0.0 --port 8000
```

Na počítači serveru otevři `http://localhost:8000`. Z dalších zařízení ve stejné
síti použij `http://IP-ADRESA-SERVERU:8000`. Všechna zařízení pak zapisují a čtou
hodinová měření ve stejné SQLite databázi, nezávisle na prohlížeči a uživatelském
zařízení.

Databáze je ve výchozím stavu uložena mimo zdrojové soubory v
`~/.local/share/sablona-pocasi/weather-history.sqlite3`. Umístění lze nastavit
přes `--db cesta/k/historii.sqlite3` nebo proměnnou prostředí `WEATHER_DB_PATH`.
Při hostování v cloudu nastav trvalé úložiště, jinak se databáze může ztratit při
restartu instance.

> API nemá autentizaci a je určené pro soukromou síť. Nevystavuj ho přímo do
> veřejného internetu. Pro vzdálený přístup použij VPN, nebo před něj nasaď
> HTTPS reverse proxy s autentizací.

## Jak funguje historie

- Aplikace odesílá měření do API. Server uloží nejvýše jeden vzorek za hodinu
  pro každé `station_id`; pokud některá hodnota v prvním vzorku chybí, doplní ji,
  jakmile ji stanice začne posílat.
- Záznamy starší než 24 hodin se při zápisu odstraňují. Minima, maxima a graf
  se počítají z této sdílené historie.
- Kliknutím na kartu (nebo Enter/mezerníkem při jejím zaměření) se otevře graf.
- Historie začne vznikat od prvního úspěšného načtení. Pokud aplikace neběží,
  vzorek za danou hodinu nevznikne.

## Ukázková data

Pokud `CONFIG.endpointUrl` zůstane `null`, aplikace načítá výchozí hodnoty
z [`data/demo-reading.json`](data/demo-reading.json) a mírně je obměňuje.
Jde o smyšlená data pro ukázku, nikoli o aktuální měření. Při spuštěném serveru
se ukládají do sdílené historie pod ID `DEMO-01`.

## Napojení reálné stanice

V `assets/js/config.js` nastav `endpointUrl`, například:

```js
endpointUrl: 'http://adresa-stanice/api/reading',
```

Stanice musí vracet JSON podle [`data/sample-reading.json`](data/sample-reading.json):

```json
{
  "station_id": "MOJE-STANICE-01",
  "observed_at": "2026-11-29T14:32:00+01:00",
  "temperature_c": 6.4,
  "humidity_pct": null,
  "pressure_hpa": null
}
```

Chybějící pole nebo `null` jsou povolené. Jakmile stanice začne posílat vlhkost
nebo tlak, karta se automaticky aktivuje. `station_id` musí být stejné na všech
zařízeních, která mají sdílet stejnou historii. Pokud stránka a stanice nejsou
na stejném originu, stanice musí povolit CORS.

## API

- `POST /api/readings` — uloží aktuální čtení do hodinového záznamu.
- `GET /api/readings?station_id=...&hours=24` — vrátí hodinovou historii stanice.

## Licence

MIT
