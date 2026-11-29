/**
 * Hlavní modul aplikace: metriky, hodinová historie, grafy a periodické načítání.
 *
 * @module app
 */

import { CONFIG } from './config.js';
import { PLACEHOLDER, formatObservedAt, formatValue } from './formatters.js';
import { connectHistoryFile, getHourlyReadings, saveReading } from './history-store.js';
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

const UNAVAILABLE_CLASS = 'metric-card--unavailable';
const NO_DATA_NOTE = 'Čidlo zatím neposílá data';
const LOAD_ERROR_NOTE = 'Načtení se nezdařilo';
const SVG_NS = 'http://www.w3.org/2000/svg';
const CHART = Object.freeze({ width: 720, height: 320, left: 68, right: 20, top: 24, bottom: 52 });

/** Hodinové vzorky načtené ze zvoleného souboru pro aktivní stanici. */
let hourlyReadings = [];
let activeStationId = 'default';
let latestReading = null;
let historyError = false;
let historyReady = false;
let historyMessage = '';

/**
 * Stavový indikátor + čas poslední aktualizace.
 * @param {'ok'|'stale'|'error'} status
 * @param {?WeatherReading} [reading]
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

/** @param {?WeatherReading} reading @returns {'ok'|'stale'} */
function statusForReading(reading) {
  const observed = reading?.observedAt ? new Date(reading.observedAt).getTime() : NaN;
  if (Number.isNaN(observed)) {
    return 'ok';
  }
  return Date.now() - observed > CONFIG.refreshIntervalMs * 2 ? 'stale' : 'ok';
}

/**
 * Vykreslí aktuální hodnoty a min/max z uložené historie.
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

    renderRange(metric, historyFor(metric.id));
  }
  renderStatus(statusForReading(reading), reading);
}

/** Aktualizuje popisek min/max a informaci o počtu uložených hodin. */
function historyFor(metricId) {
  const metric = METRICS.find((item) => item.id === metricId);
  if (!metric) {
    return [];
  }
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return hourlyReadings
    .filter((record) => record.at >= cutoff && record.at <= Date.now())
    .map((record) => ({ at: record.at, value: record[metric.key] }))
    .filter((point) => typeof point.value === 'number' && Number.isFinite(point.value))
    .sort((a, b) => a.at - b.at);
}

/** Vykreslí sdílený stav historie a rozsah každé metriky. */
function renderHistoryRanges() {
  const status = document.getElementById('history-status');
  if (status) {
    const supported = typeof window.showSaveFilePicker === 'function';
    status.textContent = !supported
      ? 'Automatické ukládání do JSON souboru vyžaduje Chrome nebo Edge. V prohlížeči teď není podporováno.'
      : historyMessage
        ? historyMessage
        : historyReady
          ? 'Historie se ukládá do JSON souboru. Pro sdílení mezi zařízeními použij soubor v synchronizované cloudové složce.'
          : 'Vyber JSON soubor historie. Pro synchronizaci mezi zařízeními ho umísti do sdílené cloudové složky.';
    status.classList.toggle('history-status--error', historyError || !supported);
  }
  for (const metric of METRICS) {
    renderRange(metric, historyFor(metric.id));
  }
}

function renderRange(metric, history) {
  const range = document.getElementById(`range-${metric.id}`);
  const count = document.getElementById(`history-count-${metric.id}`);
  if (!range || !count) {
    return;
  }

  if (history.length === 0) {
    range.textContent = '24 h · min – · max –';
    count.textContent = historyError && historyReady
      ? 'Soubor historie nedostupný'
      : historyReady
        ? 'Graf za 24 h · zatím bez měření'
        : 'Vyber soubor pro graf';
    return;
  }

  const values = history.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  range.textContent = `24 h · min ${formatValue(min, metric.digits)} ${metric.unit} · max ${formatValue(max, metric.digits)} ${metric.unit}`;
  count.textContent = `Graf za 24 h · ${history.length} ${history.length === 1 ? 'uložený bod' : 'uložených bodů'}`;
}

/**
 * Otevře graf vybrané metriky v nativním modálním dialogu.
 * @param {string} metricId
 */
function openHistory(metricId) {
  const metric = METRICS.find((item) => item.id === metricId);
  const dialog = document.getElementById('history-dialog');
  if (!metric || !dialog || typeof dialog.showModal !== 'function') {
    return;
  }

  const history = historyFor(metric.id);
  const title = document.getElementById('history-title');
  const summary = document.getElementById('history-summary');
  const empty = document.getElementById('history-empty');
  const chart = document.getElementById('history-chart');
  const plot = document.getElementById('history-chart-content');
  if (!title || !summary || !empty || !chart || !plot) {
    return;
  }

  title.textContent = `${metric.label} za posledních 24 hodin`;
  document.getElementById('chart-title').textContent = title.textContent;
  document.getElementById('chart-description').textContent =
    `Hodinový průběh veličiny ${metric.label.toLowerCase()} za posledních 24 hodin.`;
  chart.dataset.metric = metric.id;
  plot.replaceChildren();
  const stats = history.length > 0
    ? `Minimum ${formatValue(Math.min(...history.map((point) => point.value)), metric.digits)} ${metric.unit} · maximum ${formatValue(Math.max(...history.map((point) => point.value)), metric.digits)} ${metric.unit} · ${formatHourlyCount(history.length)}`
    : historyError && historyReady
      ? 'Historický soubor se nepodařilo přečíst.'
      : !historyReady
        ? 'Nejdřív vyber JSON soubor pro historii.'
        : 'Za posledních 24 hodin zatím není uložené žádné měření.';
  summary.textContent = stats;
  empty.textContent = historyError && historyReady
    ? 'Přístup k souboru historie není dostupný. Znovu vyber soubor a potvrď oprávnění.'
    : !historyReady
      ? 'Vyber JSON soubor historie. Pokud ho umístíš do cloudově synchronizované složky, můžeš ho používat i na dalších zařízeních.'
      : 'Zatím není k dispozici žádná historie. Soubor se bude doplňovat hodinovými záznamy, když bude stránka otevřená a dostane data ze stanice.';
  empty.classList.toggle('is-hidden', history.length > 0);
  chart.classList.toggle('is-hidden', history.length === 0);

  if (history.length > 0) {
    drawChart(plot, history, metric, Date.now());
  }
  dialog.showModal();
}

/** Vytvoří přirozeně skloňovaný popisek počtu uložených hodin. */
function formatHourlyCount(count) {
  if (count === 1) {
    return '1 hodinový záznam';
  }
  if (count >= 2 && count <= 4) {
    return `${count} hodinové záznamy`;
  }
  return `${count} hodinových záznamů`;
}

/** Nakreslí SVG graf s časovou osou posledních 24 hodin. */
function drawChart(plot, history, metric, now) {
  const { width, height, left, right, top, bottom } = CHART;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const values = history.map((point) => point.value);
  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const padding = dataMin === dataMax ? Math.max(Math.abs(dataMin) * 0.04, 1) : (dataMax - dataMin) * 0.16;
  const min = dataMin - padding;
  const max = dataMax + padding;
  const x = (at) => left + ((at - (now - 24 * 60 * 60 * 1000)) / (24 * 60 * 60 * 1000)) * plotWidth;
  const y = (value) => top + ((max - value) / (max - min)) * plotHeight;

  for (let index = 0; index <= 4; index += 1) {
    const fraction = index / 4;
    const yPosition = top + fraction * plotHeight;
    const value = max - fraction * (max - min);
    plot.append(
      svgElement('line', { x1: left, y1: yPosition, x2: width - right, y2: yPosition, class: 'chart-grid-line' }),
      svgElement('text', { x: left - 12, y: yPosition + 4, 'text-anchor': 'end', class: 'chart-axis-label' }, `${formatValue(value, metric.digits)} ${metric.unit}`),
    );
  }

  const timeFormatter = new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  for (let index = 0; index <= 4; index += 1) {
    const at = now - 24 * 60 * 60 * 1000 + index * 6 * 60 * 60 * 1000;
    const xPosition = left + (index / 4) * plotWidth;
    plot.append(
      svgElement('line', { x1: xPosition, y1: top, x2: xPosition, y2: height - bottom, class: 'chart-grid-line chart-grid-line--vertical' }),
      svgElement('text', { x: xPosition, y: height - 20, 'text-anchor': index === 0 ? 'start' : index === 4 ? 'end' : 'middle', class: 'chart-axis-label' }, timeFormatter.format(new Date(at))),
    );
  }

  const points = history.map((point) => `${x(point.at)},${y(point.value)}`).join(' ');
  if (history.length > 1) {
    plot.append(svgElement('polyline', { points, class: 'chart-line' }));
  }
  for (const point of history) {
    plot.append(svgElement('circle', { cx: x(point.at), cy: y(point.value), r: 4.5, class: 'chart-point' }));
  }
}

/** Vytvoří SVG uzel a případně bezpečně vloží text. */
function svgElement(name, attributes, text = '') {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  if (text) {
    element.textContent = text;
  }
  return element;
}

/** Načte aktuální měření a uloží ho do zvoleného JSON souboru. */
async function refresh(provider) {
  try {
    const reading = await provider.fetchReading();
    const stationId = reading.stationId || 'default';
    if (stationId !== activeStationId) {
      hourlyReadings = [];
      historyError = false;
    }
    activeStationId = stationId;
    latestReading = reading;
    renderReading(reading);

    try {
      await saveReading(reading);
      hourlyReadings = await getHourlyReadings(activeStationId);
      historyError = false;
      historyReady = true;
      historyMessage = '';
    } catch (error) {
      const fileNotSelected = error.message.startsWith('Nejdřív vyber JSON soubor');
      historyError = !fileNotSelected;
      historyMessage = fileNotSelected ? '' : `Historii se nepodařilo uložit: ${error.message}`;
    }
    renderHistoryRanges();
  } catch (error) {
    console.warn('[pocasi] Načtení selhalo:', error);
    renderStatus('error');
  }
}

/** Sestaví providera podle konfigurace. */
function createProvider() {
  if (CONFIG.endpointUrl) {
    return new StationProvider({ endpointUrl: CONFIG.endpointUrl, timeoutMs: CONFIG.requestTimeoutMs });
  }
  return new DemoProvider({ dataUrl: CONFIG.demoDataUrl });
}

/** Spustí aplikaci a naváže klikání/klávesnici na karty historie. */
export function init() {
  const stationName = document.getElementById('station-name');
  if (stationName) {
    stationName.textContent = CONFIG.stationName;
  }

  for (const metric of METRICS) {
    const iconSlot = document.querySelector(`#metric-${metric.id} .metric-card__icon`);
    if (iconSlot && iconSlot.childElementCount === 0) {
      iconSlot.innerHTML = metricIconSvg(metric.id);
    }
  }

  const cards = document.querySelectorAll('.metric-card[data-metric]');
  for (const card of cards) {
    card.addEventListener('click', () => openHistory(card.dataset.metric));
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openHistory(card.dataset.metric);
      }
    });
  }

  const historyButton = document.getElementById('history-file-button');
  historyButton?.addEventListener('click', async () => {
    if (typeof window.showSaveFilePicker !== 'function') {
      historyError = true;
      renderHistoryRanges();
      return;
    }

    const originalText = historyButton.textContent;
    historyButton.disabled = true;
    historyButton.textContent = 'Otevírám soubor…';
    try {
      await connectHistoryFile();
      historyError = false;
      historyReady = true;
      historyMessage = '';
      if (latestReading) {
        await saveReading(latestReading);
      }
      hourlyReadings = await getHourlyReadings(activeStationId);
      renderHistoryRanges();
    } catch (error) {
      if (error?.name !== 'AbortError') {
        historyError = true;
        historyMessage = error.message;
        renderHistoryRanges();
      }
    } finally {
      historyButton.disabled = false;
      historyButton.textContent = originalText;
    }
  });

  document.getElementById('history-close')?.addEventListener('click', () => {
    document.getElementById('history-dialog')?.close();
  });
  document.getElementById('history-dialog')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) {
      event.currentTarget.close();
    }
  });

  const provider = createProvider();
  refresh(provider);
  setInterval(() => refresh(provider), CONFIG.refreshIntervalMs);
}

init();
