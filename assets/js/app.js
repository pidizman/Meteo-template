/**
 * Hlavní modul aplikace: metriky, hodinová historie, grafy a periodické načítání.
 *
 * @module app
 */

import { CONFIG } from './config.js';
import { PLACEHOLDER, formatObservedAt, formatValue } from './formatters.js';
import { getHourlyReadings } from './history-store.js';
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
const CHART_DESKTOP = Object.freeze({
  width: 720, height: 320, left: 68, right: 20, top: 24, bottom: 52,
  rangeHours: 24, xIntervals: 3, xLabelEvery: 1, pointRadius: 5, mobile: false,
});
const CHART_MOBILE = Object.freeze({
  width: 360, height: 320, left: 88, right: 12, top: 24, bottom: 58,
  rangeHours: 24, xIntervals: 3, xLabelEvery: 1, pointRadius: 5, mobile: true
});
const EXACT_TIMESTAMP_FORMATTER = new Intl.DateTimeFormat('cs-CZ', {
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
});

/** Hodinové vzorky načtené ze sdíleného API pro aktivní stanici. */
let hourlyReadings = [];
let activeStationId = CONFIG.stationId;
let historyError = false;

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
    status.textContent = historyError
      ? 'Sdílená historie není dostupná — hodnoty se zobrazují, ale historii nelze načíst ani uložit.'
      : 'Historie se ukládá na server a je dostupná na dalších zařízeních.';
    status.classList.toggle('history-status--error', historyError);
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
    count.textContent = historyError
      ? 'Historie serveru nedostupná'
      : 'Graf za 24 h · zatím bez měření';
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
  const chartSpec = getChartSpec();
  const now = Date.now();
  const graphCutoff = now - chartSpec.rangeHours * 60 * 60 * 1000;
  const graphHistory = history.filter((point) => point.at >= graphCutoff);
  const title = document.getElementById('history-title');
  const summary = document.getElementById('history-summary');
  const empty = document.getElementById('history-empty');
  const chart = document.getElementById('history-chart');
  const plot = document.getElementById('history-chart-content');
  const tooltip = document.getElementById('chart-point-tooltip');
  if (!title || !summary || !empty || !chart || !plot || !tooltip) {
    return;
  }

  title.textContent = `${metric.label} · graf za ${chartSpec.rangeHours} h`;
  document.getElementById('chart-title').textContent = title.textContent;
  document.getElementById('chart-description').textContent =
    `Graf zobrazuje hodinové vzorky za ${chartSpec.rangeHours} hodin. Minimum a maximum počítáme za 24 hodin.`;
  chart.dataset.metric = metric.id;
  chart.dataset.rangeHours = String(chartSpec.rangeHours);
  chart.setAttribute('viewBox', `0 0 ${chartSpec.width} ${chartSpec.height}`);
  plot.replaceChildren();
  tooltip.hidden = true;
  tooltip.textContent = '';

  const stats = history.length > 0
    ? `Min/max za 24 h: ${formatValue(Math.min(...history.map((point) => point.value)), metric.digits)} ${metric.unit} · ${formatValue(Math.max(...history.map((point) => point.value)), metric.digits)} ${metric.unit} · ${formatHourlyCount(history.length)}`
    : historyError
      ? 'Historii se nepodařilo načíst ze serveru.'
      : 'Za posledních 24 hodin zatím není uložené žádné měření.';
  summary.textContent = stats;
  empty.textContent = historyError
    ? 'Sdílený server historie není dostupný. Aktuální hodnoty zůstávají zobrazené a aplikace se o synchronizaci pokusí znovu.'
    : history.length > 0
      ? `V posledních ${chartSpec.rangeHours} hodinách nejsou body grafu. Min/max výše stále zahrnuje celé období 24 hodin.`
      : 'Zatím není k dispozici žádná historie. Graf se začne plnit hodinovými záznamy, jakmile server dostane data ze stanice.';
  empty.classList.toggle('is-hidden', graphHistory.length > 0);
  chart.classList.toggle('is-hidden', graphHistory.length === 0);

  if (graphHistory.length > 0) {
    drawChart(plot, graphHistory, metric, now, chartSpec, tooltip);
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

/** Vybere časové rozmezí a rozměry grafu podle viewportu. */
function getChartSpec() {
  return window.matchMedia('(max-width: 560px)').matches ? CHART_MOBILE : CHART_DESKTOP;
}

/** Vypočítá přehledné dílky hodnotové osy podle rozsahu dat. */
function getYAxisTicks(dataMin, dataMax, metric, mobile) {
  const dataRange = dataMax - dataMin;
  let step;
  if (metric.id === 'temperature' && mobile && dataRange <= 5) {
    step = 0.5;
  } else {
    const roughStep = (dataRange || (metric.id === 'temperature' && mobile ? 0.5 : 1)) / 5;
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    const normalized = roughStep / magnitude;
    const niceFraction = [1, 2, 5, 10].find((candidate) => normalized <= candidate) ?? 10;
    step = niceFraction * magnitude;
    if (metric.digits === 0) {
      step = Math.max(1, step);
    }
  }

  const constantRange = dataMin === dataMax;
  const axisDataMin = constantRange ? dataMin - step : dataMin;
  const axisDataMax = constantRange ? dataMax + step : dataMax;
  const min = Math.floor(axisDataMin / step + 1e-9) * step;
  let max = Math.ceil(axisDataMax / step - 1e-9) * step;
  if (max <= min) {
    max = min + step;
  }
  const count = Math.round((max - min) / step);
  return Array.from({ length: count + 1 }, (_, index) => Number((min + index * step).toFixed(8)));
}

/** Na osách nechá celé stupně bez desetinné nuly; půlstupně zůstanou vidět. */
function formatAxisValue(value, metric) {
  if (metric.id === 'temperature' && Math.abs(value - Math.round(value)) < 1e-8) {
    return formatValue(value, 0);
  }
  return formatValue(value, metric.digits);
}

/** Nakreslí SVG graf; každý bod je myší i klávesnicí ovladatelný. */
function drawChart(plot, history, metric, now, spec, tooltip) {
  const { width, height, left, right, top, bottom, rangeHours, xIntervals, xLabelEvery, pointRadius, mobile } = spec;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const rangeMs = rangeHours * 60 * 60 * 1000;
  const rangeStart = now - rangeMs;
  const values = history.map((point) => point.value);
  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const ticks = getYAxisTicks(dataMin, dataMax, metric, mobile);
  const min = ticks[0];
  const max = ticks[ticks.length - 1];
  const x = (at) => left + ((at - rangeStart) / rangeMs) * plotWidth;
  const y = (value) => top + ((max - value) / (max - min)) * plotHeight;

  for (const value of ticks) {
    const yPosition = y(value);
    plot.append(
      svgElement('line', { x1: left, y1: yPosition, x2: width - right, y2: yPosition, class: 'chart-grid-line' }),
      svgElement('text', { x: left - 10, y: yPosition + 5, 'text-anchor': 'end', class: 'chart-axis-label chart-y-axis-label' }, `${formatAxisValue(value, metric)} ${metric.unit}`),
    );
  }

  const timeFormatter = new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  for (let index = 0; index <= xIntervals; index += 1) {
    const fraction = index / xIntervals;
    const at = rangeStart + fraction * rangeMs;
    const xPosition = left + fraction * plotWidth;
    plot.append(svgElement('line', { x1: xPosition, y1: top, x2: xPosition, y2: height - bottom, class: 'chart-grid-line chart-grid-line--vertical' }));
    if (index % xLabelEvery === 0) {
      const anchor = index === 0 ? 'start' : index === xIntervals ? 'end' : 'middle';
      plot.append(
        svgElement('text', { x: xPosition, y: height - 18, 'text-anchor': anchor, class: 'chart-axis-label chart-x-axis-label' }, timeFormatter.format(new Date(at))),
      );
    }
  }

  const points = history.map((point) => `${x(point.at)},${y(point.value)}`).join(' ');
  if (history.length > 1) {
    plot.append(svgElement('polyline', { points, class: 'chart-line' }));
  }

  for (const point of history) {
    const detail = `${EXACT_TIMESTAMP_FORMATTER.format(new Date(point.at))} · ${formatValue(point.value, 2)} ${metric.unit}`;
    const circle = svgElement('circle', {
      cx: x(point.at),
      cy: y(point.value),
      r: pointRadius,
      class: 'chart-point',
      role: 'button',
      tabindex: '0',
      'aria-label': detail,
    });
    circle.addEventListener('click', () => showPointDetails(point, metric, tooltip));
    circle.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showPointDetails(point, metric, tooltip);
      }
    });
    plot.append(circle);
  }
}

/** Ukáže přesný čas uložení a hodnotu zaokrouhlenou na dvě desetinná místa. */
function showPointDetails(point, metric, tooltip) {
  tooltip.textContent = `${EXACT_TIMESTAMP_FORMATTER.format(new Date(point.at))} · ${formatValue(point.value, 2)} ${metric.unit}`;
  tooltip.hidden = false;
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

/** Načte aktuální měření i historii; chyba jedné části neblokuje druhou. */
async function refresh(provider) {
  try {
    const reading = await provider.fetchReading();
    activeStationId = reading.stationId || CONFIG.stationId;
    renderReading(reading);
  } catch (error) {
    console.warn('[pocasi] Načtení aktuálních hodnot selhalo:', error);
    renderStatus('error');
  }

  try {
    hourlyReadings = await getHourlyReadings(activeStationId, CONFIG.historyApiUrl);
    historyError = false;
  } catch (error) {
    historyError = true;
    console.warn('[pocasi] Načtení historie selhalo:', error);
  }
  renderHistoryRanges();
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
