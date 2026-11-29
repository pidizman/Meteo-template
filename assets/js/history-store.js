/**
 * Hodinový archiv měření v localStorage aktuálního prohlížeče.
 * Historie není sdílená mezi zařízeními a začne se plnit až po nasazení.
 *
 * @module history-store
 */

const STORAGE_KEY = 'weather-station.hourly-history.v1';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Povolené metriky a odpovídající klíče normalizovaného čtení. */
const METRIC_KEYS = Object.freeze({
  temperature: 'temperatureC',
  humidity: 'humidityPct',
  pressure: 'pressureHpa',
});

/**
 * Uloží nejvýše jeden vzorek pro aktuální hodinu a odstraní záznamy starší
 * než 24 hodin. Pokud v tomto hodinovém vzorku dříve chyběla metrika a nyní
 * už hodnotu má, doplní ji bez přepisování již uložených hodnot.
 *
 * @param {import('./providers/weather-provider.js').WeatherReading} reading
 * @param {number} [now=Date.now()] čas zachycení (umožňuje deterministické testy)
 * @returns {boolean} zda se podařilo archiv zapsat
 */
export function recordHourlyReading(reading, now = Date.now()) {
  try {
    const cutoff = now - DAY_MS;
    const bucket = Math.floor(now / HOUR_MS);
    const allRecords = readRecords();
    const records = allRecords.filter((record) => record.at >= cutoff);
    const current = records.find((record) => record.bucket === bucket);
    let changed = records.length !== allRecords.length;

    if (current) {
      for (const [metricId, key] of Object.entries(METRIC_KEYS)) {
        const value = finiteOrNull(reading[key]);
        if (current[metricId] === null && value !== null) {
          current[metricId] = value;
          changed = true;
        }
      }
    } else {
      records.push({
        bucket,
        at: now,
        temperature: finiteOrNull(reading.temperatureC),
        humidity: finiteOrNull(reading.humidityPct),
        pressure: finiteOrNull(reading.pressureHpa),
      });
      changed = true;
    }

    if (changed) {
      records.sort((a, b) => a.at - b.at);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    }
    return true;
  } catch {
    // Soukromé okno, zakázané úložiště nebo plný disk nesmí zastavit dashboard.
    return false;
  }
}

/**
 * Vrátí historické hodnoty jedné metriky z posledních 24 hodin.
 *
 * @param {'temperature'|'humidity'|'pressure'} metricId
 * @param {number} [now=Date.now()]
 * @returns {Array<{at: number, value: number}>}
 */
export function getMetricHistory(metricId, now = Date.now()) {
  if (!Object.hasOwn(METRIC_KEYS, metricId)) {
    return [];
  }

  const key = METRIC_KEYS[metricId];
  const cutoff = now - DAY_MS;
  return readRecords()
    .filter((record) => record.at >= cutoff && record.at <= now && Number.isFinite(record[metricId]))
    .map((record) => ({ at: record.at, value: record[metricId] }))
    .sort((a, b) => a.at - b.at);
}

/** Načte a bezpečně normalizuje archiv; poškozené záznamy ignoruje. */
function readRecords() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((record) => record && Number.isFinite(record.at) && Number.isInteger(record.bucket))
      .map((record) => ({
        bucket: record.bucket,
        at: record.at,
        temperature: finiteOrNull(record.temperature),
        humidity: finiteOrNull(record.humidity),
        pressure: finiteOrNull(record.pressure),
      }));
  } catch {
    return [];
  }
}

/** @param {unknown} value @returns {?number} */
function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
