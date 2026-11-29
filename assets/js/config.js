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
 *   demoDataUrl: string,
 *   historyApiUrl: string,
 *   refreshIntervalMs: number,
 *   requestTimeoutMs: number,
 *   stationName: string
 * }}
 */
export const CONFIG = {
  /** URL reálné stanice s JSON čtením; null ⇒ démonstrace z demoDataUrl. */
  endpointUrl: null,
  /** Ukázková data pro zobrazení šablony (raw JSON stejného formátu). */
  demoDataUrl: './data/demo-reading.json',
  /** API stejného originu (při odděleném hostingu použijte reverse proxy). */
  historyApiUrl: '/api/readings',
  /** Jak často se mají data znovu načíst (ms). */
  refreshIntervalMs: 60_000,
  /** Maximální doba čekání na odpověď (ms). */
  requestTimeoutMs: 5_000,
  /** Název stanice zobrazený v horní liště. */
  stationName: 'Moje meteostanice',
};
