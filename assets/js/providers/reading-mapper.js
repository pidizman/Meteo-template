/**
 * Mapování raw JSON payloadu stanice na normalizovaný WeatherReading.
 * Sdílejí ho StationProvider i DemoProvider — formát souboru i odpovědi
 * stanice je stejný (viz data/sample-reading.json).
 *
 * @module providers/reading-mapper
 */

/**
 * @typedef {import('./weather-provider.js').WeatherReading} WeatherReading
 */

/**
 * Zmapuje raw payload na normalizovaný reading.
 * Toleruje chybějící i neplatná pole (⇒ null).
 *
 * @param {unknown} raw odpovídá shape z data/sample-reading.json
 * @returns {WeatherReading}
 * @throws {Error} není-li objekt nebo vůbec neobsahuje data
 */
export function mapRawToReading(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Neočekávaný formát dat (očekávám objekt).');
  }
  const data = /** @type {Record<string, unknown>} */ (raw);

  return {
    temperatureC: toFiniteNumber(data.temperature_c),
    humidityPct: toFiniteNumber(data.humidity_pct),
    pressureHpa: toFiniteNumber(data.pressure_hpa),
    observedAt: toIsoString(data.observed_at),
    stationId:
      typeof data.station_id === 'string' && data.station_id.length > 0
        ? data.station_id
        : null,
  };
}

/**
 * Převede hodnotu na konečné číslo; textová čísla jsou rovněž akceptována.
 *
 * @param {unknown} value
 * @returns {?number}
 */
function toFiniteNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Zkontroluje, že řetězec je platné ISO datum; jinak null.
 *
 * @param {unknown} value
 * @returns {?string}
 */
function toIsoString(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
