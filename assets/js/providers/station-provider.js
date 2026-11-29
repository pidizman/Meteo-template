/**
 * Provider načítající data z reálné meteostanice přes HTTP JSON.
 * Očekává raw payload popsaný v data/sample-reading.json.
 *
 * @module providers/station-provider
 */

import { WeatherProvider } from './weather-provider.js';
import { mapRawToReading } from './reading-mapper.js';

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

    return mapRawToReading(raw);
  }
}
