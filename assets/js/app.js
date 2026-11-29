/**
 * Hlavní modul aplikace: registra metrik, render karet, banneru stavu oblohy
 * a stavového indikátoru; periodické načítání přes zvolený provider.
 *
 * @module app
 */

import { CONFIG } from './config.js';
import { PLACEHOLDER, formatObservedAt, formatValue } from './formatters.js';
import { metricIconSvg, weatherIconSvg } from './icons.js';
import { MockProvider } from './providers/mock-provider.js';
import { StationProvider } from './providers/station-provider.js';

/**
 * @typedef {import('./providers/weather-provider.js').WeatherCondition} WeatherCondition
 * @typedef {import('./providers/weather-provider.js').WeatherReading} WeatherReading
 */

/**
 * @typedef {Object} MetricDefinition
 * @property {string} id identifikátor použitý v DOM (metric-<id>, value-<id>…)
 * @property {string} label popisek karty
 * @property {string} unit jednotka zobrazená vedle hodnoty
 * @property {keyof WeatherReading} key klíč v normalizovaném readingu
 * @property {number} digits počet desetinných míst
 * @property {string} icon id ikony z icons.js
 */

/**
 * Registr metrik — jediný zdroj pravdy pro vykreslení karet.
 * Nový metrik = jeden řádek sem + karta v index.html.
 *
 * @type {ReadonlyArray<MetricDefinition>}
 */
export const METRICS = [
  { id: 'temperature', label: 'Teplota', unit: '°C', key: 'temperatureC', digits: 1, icon: 'temperature' },
  { id: 'humidity', label: 'Vlhkost', unit: '%', key: 'humidityPct', digits: 0, icon: 'humidity' },
  { id: 'pressure', label: 'Tlak', unit: 'hPa', key: 'pressureHpa', digits: 0, icon: 'pressure' },
  { id: 'wind', label: 'Vítr', unit: 'm/s', key: 'windSpeedMs', digits: 1, icon: 'wind' },
];

/** Český popis jednotlivých stavů oblohy. */
const CONDITION_LABELS = {
  clear: 'Jasno',
  'partly-cloudy': 'Polojasno',
  cloudy: 'Zataženo',
  rain: 'Déšť',
  snow: 'Sníh',
  fog: 'Mlha',
  storm: 'Bouřka',
  unknown: 'Hodnotu oblohy stanice nehlásí',
};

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
 * Nakreslí banner stavu oblohy: ikonu, text a datový atribut pro CSS tématiku.
 *
 * @param {?WeatherCondition} condition stav oblohy; null ⇒ unknown
 */
export function renderCondition(condition) {
  const badge = document.getElementById('condition-badge');
  const icon = document.getElementById('condition-icon');
  const text = document.getElementById('condition-text');
  const known =
    typeof condition === 'string' && Object.hasOwn(CONDITION_LABELS, condition)
      ? condition
      : 'unknown';

  if (badge) {
    badge.setAttribute('data-condition', known);
  }
  if (icon) {
    icon.innerHTML = weatherIconSvg(known);
  }
  if (text) {
    text.textContent = CONDITION_LABELS[known];
  }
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
  renderCondition(reading.condition);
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
 * Sestaví providera podle CONFIG.endpointUrl (null ⇒ mock).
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
  return new MockProvider();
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
      iconSlot.innerHTML = metricIconSvg(metric.icon);
    }
  }

  const provider = createProvider();
  refresh(provider);
  setInterval(() => refresh(provider), CONFIG.refreshIntervalMs);
}

init();
