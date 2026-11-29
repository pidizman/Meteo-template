/**
 * Inline SVG ikony pro karty metrik.
 * Vše ručně kreslené, stroke-based, barva děděná přes currentColor.
 *
 * @module icons
 */

/**
 * Obal ikony jednotným SVG elementem.
 *
 * @param {string} body vnitřek SVG (cesty, kruhy…)
 * @returns {string} inline SVG řetězec
 */
function svg(body) {
  return (
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
    `stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`
  );
}

/** Univerzální ikona pro metriku, kterou registr nezná. */
const GENERIC_ICON = svg(
  '<circle cx="12" cy="12" r="9" stroke-dasharray="2.8 2.6"/>' +
    '<path d="M12 8.5v7M12 8.5h.01"/>',
);

/** Ikony metrik, klíč = id metriky v registru METRICS. */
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
};

/**
 * Vrátí inline SVG ikonu příslušející metrice.
 *
 * @param {string} metricId id metriky z registru METRICS
 * @returns {string} inline SVG řetězec (univerzální ikona pro neznámé id)
 */
export function metricIconSvg(metricId) {
  return METRIC_ICONS[metricId] ?? GENERIC_ICON;
}
