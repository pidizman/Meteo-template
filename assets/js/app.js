/**
 * Hlavní modul aplikace: registra metrik, render karet a stavového
 * indikátoru; periodické načítání přes zvolený provider.
 *
 * @module app
 */

import { CONFIG } from './config.js';
import { PLACEHOLDER, formatObservedAt, formatValue } from './formatters.js';
import { metricIconSvg } from './icons.js';
import { DemoProvider } from './providers/demo-provider.js';
import { StationProvider } from './providers/station-provider.js';

/**
 * @typedef {import('./providers/weather-provider.js').WeatherReading} WeatherReading
 */

/**
 * @typedef {Object} MetricDefinition
 * @property {string} id identifikátor použitý v DOM (metric-<id>, value-<id>…)
 * @property {string} label popisek karty
 * @property {string} unit jednotka zobrazená vedle hodnoty
 * @property {keyof WeatherReading} key klíč v normalizovaném readingu
 * @property {number} digits počet desetinných míst
 */

/**
 * Registr metrik — jediný zdroj pravdy pro vykreslení karet.
 * Nový metrik = jeden řádek sem + karta v index.html.
 *
 * @type {ReadonlyArray<MetricDefinition>}
 */
export const METRICS = [
  { id: 'temperature', label: 'Teplota', unit: '°C', key: 'temperatureC', digits: 1 },
  { id: 'humidity', label: 'Vlhkost', unit: '%', key: 'humidityPct', digits: 0 },
  { id: 'pressure', label: 'Tlak', unit: 'hPa', key: 'pressureHpa', digits: 0 },
];

/** Třída karty, která zatím nemá data. */
const UNAVAILABLE_CLASS = 'metric-card--unavailable';

/** Poznámka karty bez dat. */
const NO_DATA_NOTE = 'Čidlo zatím neposílá data';

/** Text erroru zobrazený u poslední aktualizace. */
const LOAD_ERROR_NOTE = 'Načtení se nezdařilo';

/**
 * Stavový indikátor + čas poslední aktualizace.
 *
 * @param {'ok'|'stale'|'error'} status
 * @param {?WeatherReading} [reading] podle ní se počítá stáří dat
 */
export function renderStatus(status, reading = null) {
  const indicator = document.getElementById('status-indicator');
  if (indicator) {
    indicator.classList.remove('status--ok', 'status--stale', 'status--error');
    indicator.classList.add(`status--${status}`);
    const titles = {
      ok: 'Data jsou aktuální',
      stale: 'Data jsou zpožděná',
      error: 'Načtení dat se nezdařilo',
    };
    indicator.setAttribute('title', titles[status] ?? '');
  }

  const updated = document.getElementById('last-updated');
  if (!updated) {
    return;
  }
  if (status === 'error') {
    updated.textContent = LOAD_ERROR_NOTE;
    updated.removeAttribute('datetime');
    return;
  }
  const iso = reading?.observedAt ?? null;
  updated.textContent = formatObservedAt(iso);
  if (iso) {
    updated.setAttribute('datetime', iso);
  } else {
    updated.removeAttribute('datetime');
  }
}

/**
 * Rozhodne, jak čerstvá data jsou: čerstvá ⇒ ok, starší než dvounásobek
 * intervalu ⇒ stale, chybějící čas ⇒ ok (stačí, že odpovídal fetch).
 *
 * @param {?WeatherReading} reading
 * @returns {'ok'|'stale'}
 */
function statusForReading(reading) {
  const iso = reading?.observedAt;
  if (!iso) {
    return 'ok';
  }
  const observed = new Date(iso).getTime();
  if (Number.isNaN(observed)) {
    return 'ok';
  }
  return Date.now() - observed > CONFIG.refreshIntervalMs * 2 ? 'stale' : 'ok';
}

/**
 * Naplní všechny karty metrik z readingu. Karta bez hodnoty zůstane visible,
 * jen přidá třídu `metric-card--unavailable` a poznámku o chybějícím čidlu.
 *
 * @param {!WeatherReading} reading normalizovaná data
 */
export function renderReading(reading) {
  for (const metric of METRICS) {
    const card = document.getElementById(`metric-${metric.id}`);
    const valueEl = document.getElementById(`value-${metric.id}`);
    const noteEl = document.getElementById(`note-${metric.id}`);
    const raw = reading[metric.key];
    const hasValue = typeof raw === 'number' && Number.isFinite(raw);

    if (card) {
      card.classList.toggle(UNAVAILABLE_CLASS, !hasValue);
    }
    if (valueEl) {
      const formatted = hasValue ? formatValue(raw, metric.digits) : PLACEHOLDER;
      valueEl.innerHTML = `${formatted}<span class="metric-card__unit">${metric.unit}</span>`;
    }
    if (noteEl) {
      noteEl.textContent = hasValue ? '' : NO_DATA_NOTE;
    }
  }
  renderStatus(statusForReading(reading), reading);
}

/**
 * Jedno kolo načtení + vykreslení; chyby polkne a označí je stavem error.
 *
 * @param {!import('./providers/weather-provider.js').WeatherProvider} provider
 * @returns {Promise<void>}
 */
async function refresh(provider) {
  try {
    const reading = await provider.fetchReading();
    renderReading(reading);
  } catch (error) {
    console.warn('[pocasi] Načtení selhalo:', error);
    renderStatus('error');
  }
}

/**
 * Sestaví providera podle CONFIG.endpointUrl (null ⇒ démonstrace ze JSON).
 *
 * @returns {import('./providers/weather-provider.js').WeatherProvider}
 */
function createProvider() {
  if (CONFIG.endpointUrl) {
    return new StationProvider({
      endpointUrl: CONFIG.endpointUrl,
      timeoutMs: CONFIG.requestTimeoutMs,
    });
  }
  return new DemoProvider({ dataUrl: CONFIG.demoDataUrl });
}

/**
 * Start aplikace: název stanice, doplnění ikon karet, první načtení
 * a periodická aktualizace.
 */
export function init() {
  const stationName = document.getElementById('station-name');
  if (stationName) {
    stationName.textContent = CONFIG.stationName;
  }

  // Ikony karet doplníme jen tehdy, pokud je HTML nenechalo prázdné.
  for (const metric of METRICS) {
    const iconSlot = document.querySelector(
      `#metric-${metric.id} .metric-card__icon`,
    );
    if (iconSlot && iconSlot.childElementCount === 0) {
      iconSlot.innerHTML = metricIconSvg(metric.id);
    }
  }

  const provider = createProvider();
  refresh(provider);
  setInterval(() => refresh(provider), CONFIG.refreshIntervalMs);
}

init();
