/**
 * Provider načítající data z reálné meteostanice přes HTTP JSON.
 * Očekává raw payload popsaný v data/sample-reading.json.
 *
 * @module providers/station-provider
 */

import { WeatherProvider } from './weather-provider.js';

/** Povolené hodnoty stavu oblohy (shodné s WeatherCondition). */
const KNOWN_CONDITIONS = new Set([
  'clear',
  'partly-cloudy',
  'cloudy',
  'rain',
  'snow',
  'fog',
  'storm',
]);

/**
 * @typedef {import('./weather-provider.js').WeatherReading} WeatherReading
 */

/**
 * Provider čtoucí data z koncového bodu stanice (`CONFIG.endpointUrl`).
 * Používá `fetch` s `AbortController` timeoutem a mapuje raw payload
 * na normalizovaný {@link WeatherReading}. Chybějící pole ⇒ `null`.
 */
export class StationProvider extends WeatherProvider {
  /**
   * @param {Object} options
   * @param {string} options.endpointUrl URL vracející JSON se čtením stanice
   * @param {number} [options.timeoutMs=5000] maximální doba požadavku
   */
  constructor({ endpointUrl, timeoutMs = 5_000 }) {
    super();
    if (typeof endpointUrl !== 'string' || endpointUrl.length === 0) {
      throw new Error('StationProvider vyžaduje neprázdné endpointUrl.');
    }
    /** @type {string} */
    this.endpointUrl = endpointUrl;
    /** @type {number} */
    this.timeoutMs = timeoutMs;
  }

  /**
   * Načte a normalizuje čtení stanice.
   *
   * @returns {Promise<WeatherReading>}
   * @throws {Error} při selhání sítě, timeoutu nebo neplatném formátu
   */
  async fetchReading() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    /** @type {Response} */
    let response;
    /** @type {unknown} */
    let raw;
    try {
      response = await fetch(this.endpointUrl, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(`Stanice odpověděla HTTP ${response.status}.`);
      }
      raw = await response.json();
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Vypršel časový limit požadavku na stanici.');
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }

    return this.mapRawToReading(raw);
  }

  /**
   * Zmapuje raw payload stanice na normalizovaný reading.
   * Toleruje chybějící i neplatná pole (⇒ null).
   *
   * @param {unknown} raw odpovídá shape z data/sample-reading.json
   * @returns {WeatherReading}
   * @throws {Error} není-li objekt nebo vůbec neobsahuje data
   */
  mapRawToReading(raw) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new Error('Neočekávaný formát odpovědi stanice (očekávám objekt).');
    }
    const data = /** @type {Record<string, unknown>} */ (raw);

    return {
      temperatureC: toFiniteNumber(data.temperature_c),
      humidityPct: toFiniteNumber(data.humidity_pct),
      pressureHpa: toFiniteNumber(data.pressure_hpa),
      windSpeedMs: toFiniteNumber(data.wind_speed_ms),
      condition: toCondition(data.condition),
      observedAt: toIsoString(data.observed_at),
      stationId:
        typeof data.station_id === 'string' && data.station_id.length > 0
          ? data.station_id
          : null,
    };
  }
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
 * Zvaliduje stav oblohy; neznámý řetězec ⇒ null.
 *
 * @param {unknown} value
 * @returns {?import('./weather-provider.js').WeatherCondition}
 */
function toCondition(value) {
  return typeof value === 'string' && KNOWN_CONDITIONS.has(value)
    ? /** @type {import('./weather-provider.js').WeatherCondition} */ (value)
    : null;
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
