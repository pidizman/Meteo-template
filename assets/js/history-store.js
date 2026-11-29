/**
 * Historie v uživatelem vybraném JSON souboru.
 * File System Access API zapisuje přímo do souboru; samotné sdílení mezi
 * zařízeními zajišťuje synchronizovaná složka (např. OneDrive nebo Dropbox).
 *
 * @module history-store
 */

const FORMAT = 'weather-station-history';
const VERSION = 1;
const HANDLE_DB_NAME = 'weather-station-file-handles';
const HANDLE_STORE = 'settings';
const HANDLE_KEY = 'shared-history-json';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

/**
 * Otevře výběr souboru, vyžádá oprávnění k zápisu a zapamatuje jeho handle.
 * Uživatel může vybrat JSON soubor v cloudově synchronizované složce.
 *
 * @returns {Promise<void>}
 */
export async function connectHistoryFile() {
  if (typeof window.showSaveFilePicker !== 'function') {
    throw new Error('Automatický zápis do souboru podporuje aktuálně Chrome a Edge.');
  }

  const handle = await window.showSaveFilePicker({
    suggestedName: 'historie-pocasi.json',
    types: [{ description: 'JSON historie počasí', accept: { 'application/json': ['.json'] } }],
  });
  const permission = await handle.requestPermission({ mode: 'readwrite' });
  if (permission !== 'granted') {
    throw new Error('Pro zápis historie je potřeba povolit přístup k vybranému souboru.');
  }

  const document = await readHistoryDocument(handle);
  const cutoff = Date.now() - DAY_MS;
  document.readings = document.readings.filter((record) => record.at >= cutoff && record.at <= Date.now());
  await writeHistoryDocument(handle, document);
  await storeHandle(handle);
}

/**
 * Uloží nejvýše jeden vzorek stanice za hodinu a promaže starší než 24 hodin.
 *
 * @param {import('./providers/weather-provider.js').WeatherReading} reading
 * @returns {Promise<void>}
 */
export async function saveReading(reading) {
  const handle = await getAuthorizedHandle();
  const now = Date.now();
  const cutoff = now - DAY_MS;
  const document = await readHistoryDocument(handle);
  const originalCount = document.readings.length;
  document.readings = document.readings.filter((record) => record.at >= cutoff && record.at <= now);
  let changed = document.readings.length !== originalCount;

  const stationId = normalizeStationId(reading.stationId);
  const bucket = Math.floor(now / HOUR_MS);
  let record = document.readings.find((item) => item.stationId === stationId && item.bucket === bucket);
  if (!record) {
    record = {
      stationId,
      bucket,
      at: now,
      temperatureC: finiteOrNull(reading.temperatureC),
      humidityPct: finiteOrNull(reading.humidityPct),
      pressureHpa: finiteOrNull(reading.pressureHpa),
    };
    document.readings.push(record);
    changed = true;
  } else {
    for (const key of ['temperatureC', 'humidityPct', 'pressureHpa']) {
      const value = finiteOrNull(reading[key]);
      if (record[key] === null && value !== null) {
        record[key] = value;
        changed = true;
      }
    }
  }

  if (changed) {
    document.updatedAt = new Date(now).toISOString();
    await writeHistoryDocument(handle, document);
  }
}

/**
 * Vrátí hodinové vzorky konkrétní stanice z posledních 24 hodin.
 *
 * @param {?string} stationId
 * @returns {Promise<Array<{at: number, temperatureC: ?number, humidityPct: ?number, pressureHpa: ?number}>>}
 */
export async function getHourlyReadings(stationId) {
  const handle = await getAuthorizedHandle();
  const document = await readHistoryDocument(handle);
  const cutoff = Date.now() - DAY_MS;
  const normalizedId = normalizeStationId(stationId);
  return document.readings
    .filter((record) => record.stationId === normalizedId && record.at >= cutoff && record.at <= Date.now())
    .map(({ at, temperatureC, humidityPct, pressureHpa }) => ({
      at,
      temperatureC,
      humidityPct,
      pressureHpa,
    }))
    .sort((a, b) => a.at - b.at);
}

/** Získá handle uložený v IndexedDB a ověří oprávnění k souboru. */
async function getAuthorizedHandle() {
  if (!('indexedDB' in window)) {
    throw new Error('Tento prohlížeč nepodporuje IndexedDB pro zapamatování souboru.');
  }
  const handle = await loadHandle();
  if (!handle) {
    throw new Error('Nejdřív vyber JSON soubor pro historii.');
  }

  const permission = await handle.queryPermission({ mode: 'readwrite' });
  if (permission !== 'granted') {
    throw new Error('Povol znovu přístup k JSON souboru tlačítkem „Vybrat soubor historie“.');
  }
  return handle;
}

/** Načte a ověří historii; prázdný nově vytvořený soubor dostane výchozí tvar. */
async function readHistoryDocument(handle) {
  const file = await handle.getFile();
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Soubor historie je příliš velký nebo obsahuje příliš mnoho dat.');
  }
  const text = await file.text();
  if (!text.trim()) {
    return emptyDocument();
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Vybraný soubor není platný JSON. Vyber nebo vytvoř jiný soubor.');
  }
  if (parsed?.format !== FORMAT || parsed?.version !== VERSION || !Array.isArray(parsed.readings)) {
    throw new Error('Soubor nemá očekávaný formát historie počasí.');
  }

  return {
    format: FORMAT,
    version: VERSION,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    readings: parsed.readings.map(normalizeRecord).filter(Boolean),
  };
}

/** Zapisuje JSON do vybraného souboru pomocí bezpečného writable streamu. */
async function writeHistoryDocument(handle, document) {
  const writable = await handle.createWritable();
  try {
    await writable.write(`${JSON.stringify(document, null, 2)}\n`);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
}

function emptyDocument() {
  return { format: FORMAT, version: VERSION, updatedAt: null, readings: [] };
}

function normalizeRecord(record) {
  if (
    !record ||
    typeof record.stationId !== 'string' ||
    !record.stationId ||
    record.stationId.length > 120 ||
    !Number.isInteger(record.bucket) ||
    !Number.isFinite(record.at)
  ) {
    return null;
  }
  return {
    stationId: record.stationId,
    bucket: record.bucket,
    at: record.at,
    temperatureC: finiteOrNull(record.temperatureC),
    humidityPct: finiteOrNull(record.humidityPct),
    pressureHpa: finiteOrNull(record.pressureHpa),
  };
}

function normalizeStationId(stationId) {
  return typeof stationId === 'string' && stationId.trim()
    ? stationId.trim().slice(0, 120)
    : 'default';
}

function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function openHandleDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(HANDLE_STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Nepodařilo se zapamatovat přístup k souboru.'));
  });
}

async function storeHandle(handle) {
  const database = await openHandleDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(HANDLE_STORE, 'readwrite');
    transaction.objectStore(HANDLE_STORE).put({ key: HANDLE_KEY, handle });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(new Error('Nepodařilo se zapamatovat přístup k souboru.'));
    transaction.onabort = () => reject(new Error('Uložení oprávnění k souboru bylo přerušeno.'));
  });
  database.close();
}

async function loadHandle() {
  const database = await openHandleDatabase();
  const handle = await new Promise((resolve, reject) => {
    const transaction = database.transaction(HANDLE_STORE, 'readonly');
    const request = transaction.objectStore(HANDLE_STORE).get(HANDLE_KEY);
    request.onsuccess = () => resolve(request.result?.handle ?? null);
    request.onerror = () => reject(new Error('Nepodařilo se načíst zapamatovaný soubor.'));
  });
  database.close();
  return handle;
}
