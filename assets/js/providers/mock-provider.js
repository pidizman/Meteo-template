/**
 * Simulace meteostanice, která zatím měří jen teplotu.
 * Vlhkost, tlak a vítr vrací záměrně null, aby šlo vyzkoušet
 * chování karet „bez dat“. Condition se řídí jednoduchým stavovým automatem.
 *
 * @module providers/mock-provider
 */

import { WeatherProvider } from './weather-provider.js';

/**
 * @typedef {import('./weather-provider.js').WeatherCondition} WeatherCondition
 * @typedef {import('./weather-provider.js').WeatherReading} WeatherReading
 */

/** Průměrné měsíční teploty pro ČR (°C), index = měsíc 0–11. */
const SEASONAL_BASE_C = [-1, 0.5, 4.5, 9.5, 14.5, 17.5, 19.5, 19, 14, 8.5, 3.5, 0];

/** Amplitúda denního chodu teploty (°C). */
const DAILY_SWING_C = 2.5;

/** Jak rychle teplota dotahuje cílovou hodnotu (setrvačnost, 0–1). */
const INERTIA = 0.4;

/** Maximální šum jedné aktualizace (°C). */
const NOISE_C = 0.3;

/**
 * Přechodový řetězec stavů oblohy: současný stav → { další stav: váha }.
 * Stavy bez výstupu se nikdy nezvolí; součet vah řádku nemusí být 1.
 */
const CONDITION_CHAIN = {
  clear: { clear: 0.5, 'partly-cloudy': 0.35, cloudy: 0.15 },
  'partly-cloudy': { clear: 0.25, 'partly-cloudy': 0.3, cloudy: 0.35, rain: 0.1 },
  cloudy: { 'partly-cloudy': 0.2, cloudy: 0.35, rain: 0.3, snow: 0.1, storm: 0.05 },
  rain: { cloudy: 0.35, rain: 0.4, 'partly-cloudy': 0.15, storm: 0.1 },
  snow: { cloudy: 0.4, snow: 0.4, 'partly-cloudy': 0.2 },
  storm: { rain: 0.5, cloudy: 0.3, 'partly-cloudy': 0.2 },
};

/** Počáteční stavy vybrané podle denní doby (jen pro první načtení). */
const INITIAL_CONDITIONS = ['clear', 'partly-cloudy', 'cloudy', 'rain'];

/**
 * Provider simulující stanici s jediným čidlem – teplotou.
 * Hodnoty jsou realisticky „lenivé“: drží se té předchozí a jen pomalu
 * dotahují sezónně + denně odvozený cíl.
 */
export class MockProvider extends WeatherProvider {
  /** Poslední simulovaná teplota (°C) nebo null před prvním čtením. */
  #lastTemperatureC = null;

  /** Poslední simulovaný stav oblohy. */
  #lastCondition = null;

  /**
   * @param {Object} [options]
   * @param {string} [options.stationId='MOCK-01'] simulovaný identifikátor
   */
  constructor({ stationId = 'MOCK-01' } = {}) {
    super();
    /** @type {string} */
    this.stationId = stationId;
  }

  /**
   * Vrátí simulované čtení: teplotu s šumem a setrvačností,
   * ostatní metriky null, stav oblohy z řetězce, čas teď.
   *
   * @returns {Promise<WeatherReading>}
   */
  async fetchReading() {
    this.#lastTemperatureC = this.#nextTemperature();
    this.#lastCondition = this.#nextCondition();

    return {
      temperatureC: this.#lastTemperatureC,
      humidityPct: null,
      pressureHpa: null,
      windSpeedMs: null,
      condition: this.#lastCondition,
      observedAt: new Date().toISOString(),
      stationId: this.stationId,
    };
  }

  /**
   * Cíl = sezónní průměr měsíce + denní chod (minimum ~05:00, maximum ~17:00).
   * Nová hodnota dotahuje cíl z té předchozí (setrvačnost) plus lehký šum.
   *
   * @returns {number} teplota zaokrouhlená na 1 desetinné místo
   */
  #nextTemperature() {
    const now = new Date();
    const base = SEASONAL_BASE_C[now.getMonth()];
    const hour = now.getHours() + now.getMinutes() / 60;
    const daily = -DAILY_SWING_C * Math.cos(((hour - 5) / 24) * 2 * Math.PI);
    const target = base + daily;
    const noise = (Math.random() * 2 - 1) * NOISE_C;

    if (this.#lastTemperatureC === null) {
      return roundTo1(target + noise);
    }
    const drifted =
      this.#lastTemperatureC + (target - this.#lastTemperatureC) * INERTIA + noise;
    return roundTo1(drifted);
  }

  /**
   * Posun ve stavovém automatu oblohy; při prvním volení losuje z počátečních stavů.
   *
   * @returns {WeatherCondition}
   */
  #nextCondition() {
    if (this.#lastCondition === null) {
      return pickWeighted({
        clear: 0.3,
        'partly-cloudy': 0.3,
        cloudy: 0.25,
        rain: 0.15,
      });
    }
    return pickWeighted(
      CONDITION_CHAIN[this.#lastCondition] ?? { 'partly-cloudy': 1 },
    );
  }
}

/**
 * Vybere klíč z váženého { klíč: váha }, váhy se normalizují na součet 1.
 *
 * @param {!Object<string, number>} weights
 * @returns {WeatherCondition}
 */
function pickWeighted(weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = Math.random() * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll <= 0) {
      return /** @type {WeatherCondition} */ (key);
    }
  }
  return entries[entries.length - 1][0];
}

/**
 * Zaokrouhlí na 1 desetinné místo.
 *
 * @param {number} value
 * @returns {number}
 */
function roundTo1(value) {
  return Math.round(value * 10) / 10;
}
