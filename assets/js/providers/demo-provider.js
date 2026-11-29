/**
 * Provider předvádějící zobrazení šablony na ukázkových datech.
 * Načte statický JSON soubor (stejný formát jako odpovídá stanice) a vydá
 * jeho čtení s časem aktualizace „teď“, aby se aplikace tvářila živě.
 *
 * @module providers/demo-provider
 */

import { WeatherProvider } from './weather-provider.js';
import { mapRawToReading } from './reading-mapper.js';

/**
 * @typedef {import('./weather-provider.js').WeatherReading} WeatherReading
 */

/**
 * Démonstrační zdroj dat.
 */
export class DemoProvider extends WeatherProvider {
  /**
   * @param {Object} [options]
   * @param {string} [options.dataUrl='./data/demo-reading.json'] URL ukázkového JSON
   */
  constructor({ dataUrl = './data/demo-reading.json' } = {}) {
    super();
    /** @type {string} */
    this.dataUrl = dataUrl;
  }

  /**
   * Načte a normalizuje ukázkové čtení; čas měření přepíše na aktuální
   * okamžik (soubor je zmrazená vzorka, ne živá stanice).
   *
   * @returns {Promise<WeatherReading>}
   * @throws {Error} při selhání načtení nebo neplatném formátu
   */
  async fetchReading() {
    const response = await fetch(this.dataUrl, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(
        `Ukázková data se nepodařilo načíst (HTTP ${response.status}).`,
      );
    }
    const reading = mapRawToReading(await response.json());
    return {
      ...reading,
      temperatureC: vary(reading.temperatureC, 0.4, 1),
      humidityPct: vary(reading.humidityPct, 3, 0),
      pressureHpa: vary(reading.pressureHpa, 1, 0),
      observedAt: new Date().toISOString(),
    };
  }
}

/**
 * Přidá malý náhodný posun kolem vzorové hodnoty. Null zůstává null.
 *
 * @param {?number} value výchozí hodnota z JSON
 * @param {number} spread maximální velikost změny v obou směrech
 * @param {number} digits počet desetinných míst výsledku
 * @returns {?number}
 */
function vary(value, spread, digits) {
  if (value === null) {
    return null;
  }
  const offset = (Math.random() * 2 - 1) * spread;
  const scale = 10 ** digits;
  return Math.round((value + offset) * scale) / scale;
}
