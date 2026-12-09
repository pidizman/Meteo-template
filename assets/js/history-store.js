/** Klient pro čtení sdílené hodinové historie z backendu. */

/**
 * Načte hodinové vzorky konkrétní stanice ze serveru.
 *
 * @param {?string} stationId identifikátor stanice
 * @param {string} endpointUrl adresa endpointu `/api/readings`
 * @returns {Promise<Array<{at: number, temperatureC: ?number, humidityPct: ?number, pressureHpa: ?number}>>}
 */
export async function getHourlyReadings(stationId, endpointUrl) {
  const url = new URL(endpointUrl, window.location.href);
  url.searchParams.set('station_id', stationId || 'default');
  url.searchParams.set('hours', '24');

  const response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Načtení historie selhalo (HTTP ${response.status}).`);
  }

  const payload = await response.json();
  if (!payload || !Array.isArray(payload.readings)) {
    throw new Error('Server vrátil neplatný formát historie.');
  }

  return payload.readings
    .filter((record) => record && Number.isFinite(record.at))
    .map((record) => ({
      at: record.at,
      temperatureC: finiteOrNull(record.temperatureC),
      humidityPct: finiteOrNull(record.humidityPct),
      pressureHpa: finiteOrNull(record.pressureHpa),
    }));
}

/** @param {unknown} value @returns {?number} */
function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
