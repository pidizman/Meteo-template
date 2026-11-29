# Šablona zobrazení počasí (sablona-pocasi)

Nadčasová šablona **HTML + CSS + vanilla JS** pro vlastní meteostanici — bez
backendu, frameworků, build stepu a externích závislostí. Zobrazuje teplotu a
předpřipravené karty pro vlhkost a tlak. Vítr ani stav oblohy se nezobrazují,
protože je stanice podle zadání neměří.

## Spuštění

Aplikaci můžeš hostovat jako statické soubory. Pro lokální náhled spusť:

```sh
python3 -m http.server 8000
```

Pak otevři `http://localhost:8000`. Jde pouze o statické servírování HTML/CSS/JS
— historie se nikam na server neposílá. Pro přístup k souborům z prohlížeče je
potřeba stránku otevřít přes HTTPS nebo localhost.

## Historie a automatická synchronizace

Historie se ukládá do JSON souboru, který vybereš tlačítkem **Vybrat JSON soubor**.
Můžeš zvolit například `data/historie-pocasi.json` ve složce projektu, pokud je
projekt v cloudově synchronizované složce. Používá se File System Access API;
přístup k souboru musíš při prvním použití povolit. Prohlížeč si oprávnění
zapamatuje a pak stránka automaticky ukládá nejvýše jeden vzorek za hodinu a čte
data ze souboru.

Chceš-li historii automaticky sdílet mezi zařízeními **bez backendu aplikace**:

1. Umísti JSON soubor historie do složky synchronizované cloudovou službou,
   například OneDrive, Dropbox nebo iCloud Drive.
2. Otevři aplikaci na každém zařízení a vyber tentýž synchronizovaný soubor.
3. Povol přístup k souboru. Poté aktualizace provádí aplikace a přenos mezi
   zařízeními zajišťuje cloudová synchronizace souboru.

Tohle není přímá synchronizace mezi prohlížeči: změny se objeví až poté, co je
synchronizuje zvolená cloudová služba. Neotvírej tentýž soubor k zápisu současně
na mnoha zařízeních — při souběžných úpravách může cloud vytvořit konfliktní kopii.
Historie se uchovává jen za posledních 24 hodin. Pokud aplikace neběží, vzorek
za danou hodinu nevznikne.

Zápis do souboru aktuálně podporují hlavně desktopové **Chrome a Edge**. Ostatní
prohlížeče mohou zobrazovat aktuální data, ale automatický zápis do vybraného
souboru nemusí podporovat. Samotné automatické sdílení bez serveru vyžaduje
synchronizovanou složku třetí strany; bez ní je soubor pouze v jednom umístění.

## Ukázková data

Pokud `CONFIG.endpointUrl` zůstane `null`, aplikace načítá výchozí hodnoty
z [`data/demo-reading.json`](data/demo-reading.json) a mírně je obměňuje.
Jde o smyšlená data pro ukázku, nikoli o aktuální měření. Historie se ukládá
pod identifikátorem `DEMO-01`.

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
nebo tlak, karta se automaticky aktivuje. Stanice má používat stejné `station_id`
na všech zařízeních, která zapisují do stejného JSON souboru.

## Licence

MIT
