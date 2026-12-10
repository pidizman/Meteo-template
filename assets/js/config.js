/**
 * Centrální konfigurace šablony.
 *
 * @module config
 */

/**
 * Konfigurace aplikace.
 *
 * @type {{
 *   endpointUrl: ?string,
 *   stationId: string,
 *   demoDataUrl: string,
 *   historyApiUrl: string,
 *   refreshIntervalMs: number,
 *   requestTimeoutMs: number,
 *   stationName: string
 * }}
 */
export const CONFIG = {
  /** Identifikátor této stanice (musí souhlasit s Home Assistant/ESPHome). */
  stationId: 'weather-station-01',
  /** URL API s posledním měřením; null ⇒ demonstrační JSON data. */
  endpointUrl: '/api/latest?station_id=weather-station-01',
  /** Ukázková data pro zobrazení šablony (raw JSON stejného formátu). */
  demoDataUrl: './data/demo-reading.json',
  /** Sdílené API serveru; při odděleném hostingu použij reverse proxy. */
  historyApiUrl: '/api/readings',
  /** Jak často se mají data znovu načíst (ms). */
  refreshIntervalMs: 60_000,
  /** Maximální doba čekání na odpověď (ms). */
  requestTimeoutMs: 5_000,
  /** Název stanice zobrazený v horní liště. */
  stationName: 'Počasí Město Libavá',
};
