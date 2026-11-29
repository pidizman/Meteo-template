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
 *   refreshIntervalMs: number,
 *   requestTimeoutMs: number,
 *   stationName: string
 * }}
 */
export const CONFIG = {
  /** URL, ze které stanice vrací JSON; null ⇒ MOCK. */
  endpointUrl: null,
  /** Jak často se mají data znovu načíst (ms). */
  refreshIntervalMs: 60_000,
  /** Maximální doba čekání na odpověď stanice (ms). */
  requestTimeoutMs: 5_000,
  /** Název stanice zobrazený v horní liště. */
  stationName: 'Moje meteostanice',
};
