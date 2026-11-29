/**
 * Inline SVG ikony pro karty metrik a banner stavu oblohy.
 * Vše ručně kreslené, stroke-based, barva děděná přes currentColor.
 *
 * @module icons
 */

/**
 * Obal ikony jednotným SVG elementem.
 *
 * @param {string} body vnitřek SVG (cesty, kruhy…)
 * @param {number} [size=24] rozměr v px
 * @returns {string} inline SVG řetězec
 */
function svg(body, size = 24) {
  return (
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" ` +
    `stroke="currentColor" stroke-width="2" stroke-linecap="round" ` +
    `stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`
  );
}

/**
 * Základní obrys mraku (uzavřená dráha).
 *
 * @param {number} [dx=0] vodorovný posun
 * @param {number} [dy=0] svislý posun
 * @returns {string}
 */
function cloud(dx = 0, dy = 0) {
  const path =
    'M7 18.5h10a4.25 4.25 0 0 0 .55-8.45A6 6 0 0 0 6.05 8.7a4.5 4.5 0 0 0 .95 9.8Z';
  const shift = dx || dy ? ` transform="translate(${dx} ${dy})"` : '';
  return `<path d="${path}"${shift}/>`;
}

/** Slunce se šesti paprsky. */
const SUN_BODY =
  '<circle cx="12" cy="12" r="4"/>' +
  '<path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2' +
  'M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>';

/** Ikony metrik, klíč = id metriky v registru. */
const METRIC_ICONS = {
  temperature: svg(
    '<path d="M10 13.6V5.5a2 2 0 1 1 4 0v8.1a4 4 0 1 1-4 0Z"/>' +
      '<path d="M12 9.5v5"/>' +
      '<circle cx="12" cy="17.6" r="1.4" fill="currentColor" stroke="none"/>',
  ),
  humidity: svg(
    '<path d="M12 2.8c3.4 3.7 6 6.9 6 9.8a6 6 0 1 1-12 0c0-2.9 2.6-6.1 6-9.8Z"/>' +
      '<path d="M9.2 13.6a3 3 0 0 0 2.1 2.7"/>',
  ),
  pressure: svg(
    '<path d="M3.5 16.5a8.5 8.5 0 0 1 17 0"/>' +
      '<path d="M12 16.5 16 11"/>' +
      '<circle cx="12" cy="16.5" r="1.2" fill="currentColor" stroke="none"/>' +
      '<path d="m4.6 12.6 1.5.9M19.4 12.6l-1.5.9M12 8v1.8"/>',
  ),
  wind: svg(
    '<path d="M2.5 7.5c1.8-1.8 3.7-1.8 5.5 0s3.7 1.8 5.5 0 3.7-1.8 5.5 0"/>' +
      '<path d="M2.5 12c1.8-1.8 3.7-1.8 5.5 0s3.7 1.8 5.5 0 3.7-1.8 5.5 0"/>' +
      '<path d="M2.5 16.5c1.8-1.8 3.7-1.8 5.5 0s3.7 1.8 5.5 0 3.7-1.8 5.5 0"/>',
  ),
};

/** Ikony stavů oblohy, klíč = WeatherCondition (plus „unknown“). */
const CONDITION_ICONS = {
  clear: svg(SUN_BODY),
  'partly-cloudy': svg(
    '<circle cx="8" cy="7.5" r="3"/>' +
      '<path d="M8 2.2v1.6M2.7 7.5h1.6M4.3 3.8l1.1 1.1M11.7 3.8l-1.1 1.1"/>' +
      cloud(2.4, 1),
  ),
  cloudy: svg(cloud()),
  rain: svg(
    cloud(0, -3) + '<path d="m9 18.2-.8 3M13 18.2l-.8 3M17 18.2l-.8 3"/>',
  ),
  snow: svg(
    cloud(0, -3) + '<path d="M9 19h.01M12.5 19h.01M16 19h.01M10.8 21.5h.01M14.3 21.5h.01"/>',
  ),
  fog: svg(
    cloud(0, -4) + '<path d="M4.5 16.5h15M6.5 19h11M8.5 21.5h7"/>',
  ),
  storm: svg(
    cloud(0, -4.5) + '<path d="m12.8 15.5-3 4h2.8l-1.6 4"/>',
  ),
  unknown: svg(
    '<circle cx="12" cy="12" r="9" stroke-dasharray="2.8 2.6"/>' +
      '<path d="M9.6 9.4a2.5 2.5 0 1 1 3.3 2.4c-.7.3-.9 1-.9 1.7"/>' +
      '<path d="M12 17.2h.01"/>',
  ),
};

/**
 * Vrátí inline SVG ikonu příslušející metrice.
 *
 * @param {string} metricId id metriky z registru METRICS
 * @returns {string} inline SVG řetězec (univerzální ikona pro neznámé id)
 */
export function metricIconSvg(metricId) {
  return METRIC_ICONS[metricId] ?? METRIC_ICONS.pressure;
}

/**
 * Vrátí inline SVG ikonu příslušející stavu oblohy.
 *
 * @param {?string} condition stav oblohy; null/neznámý ⇒ generic „unknown“
 * @returns {string} inline SVG řetězec
 */
export function weatherIconSvg(condition) {
  return CONDITION_ICONS[condition] ?? CONDITION_ICONS.unknown;
}
