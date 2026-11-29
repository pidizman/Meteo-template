/**
 * Abstraktní rozhraní zdroje dat o počasí.
 * Implementace: MockProvider (simulace), StationProvider (reálná stanice).
 *
 * @module providers/weather-provider
 */

/**
 * @typedef {'clear'|'partly-cloudy'|'cloudy'|'rain'|'snow'|'fog'|'storm'} WeatherCondition
 *
 * @typedef {Object} WeatherReading
 * @property {?number} temperatureC  teplota ve °C (null = není k dispozici)
 * @property {?number} humidityPct   relativní vlhkost v % (null = není k dispozici)
 * @property {?number} pressureHpa   tlak v hPa (null = není k dispozici)
 * @property {?number} windSpeedMs   rychlost větru v m/s (null = není k dispozici)
 * @property {?WeatherCondition} condition      stav oblohy (null = neznámý)
 * @property {?string} observedAt    čas měření, ISO 8601
 * @property {?string} stationId     identifikátor stanice
 */

/**
 * Základní třída pro všechny zdroje dat o počasí.
 * Potomci musí přepsat {@link WeatherProvider#fetchReading}.
 */
export class WeatherProvider {
  /**
   * Vrátí aktuální naměřená data v normalizovaném tvaru.
   *
   * @returns {Promise<WeatherReading>}
   * @throws {Error} zavoláno na abstraktní třídě
   */
  async fetchReading() {
    throw new Error('WeatherProvider.fetchReading() je abstractní – použijte potomka.');
  }
}
