/**
 * Formátování hodnot a časů pro české prostředí (cs-CZ).
 * Čistě přes Intl, bez externích závislostí.
 *
 * @module formatters
 */

/** Pozadí pro chybějící hodnotu (půlčára). */
export const PLACEHOLDER = '–';

/** Jeden den v milisekundách. */
const DAY_MS = 86_400_000;

/** Cache: počet číslic → formátovač, ať netvoříme instance znovu a znovu. */
const numberFormatters = new Map();
const exactNumberFormatter = new Intl.NumberFormat('cs-CZ', {
  maximumFractionDigits: 10,
});

/** Formátovač času „14:32“. */
const timeFormatter = new Intl.DateTimeFormat('cs-CZ', {
  hour: '2-digit',
  minute: '2-digit',
});

/** Formátovač absolutního data a času „29. 11. 2026, 14:32“. */
const fullFormatter = new Intl.DateTimeFormat('cs-CZ', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/**
 * Vrátí česky formátované číslo (desetinná čárka, tisícky tečkou).
 *
 * @param {?number} value hodnota k formátování; null/nejisté číslo ⇒ placeholder
 * @param {number} [digits=0] počet desetinných míst
 * @returns {string}
 */
export function formatValue(value, digits = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return PLACEHOLDER;
  }
  let formatter = numberFormatters.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('cs-CZ', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    numberFormatters.set(digits, formatter);
  }
  return formatter.format(value);
}

/**
 * Formátuje přesnou uloženou hodnotu bez zaokrouhlení na rozlišení karty.
 *
 * @param {?number} value
 * @returns {string}
 */
export function formatExactValue(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return PLACEHOLDER;
  }
  return exactNumberFormatter.format(value);
}

/**
 * Převede ISO 8601 řetězec na „lidský“ český údaj o čase měření:
 * „dnes 14:32“, „včera 09:05“, jinak absolutní datum a čas.
 *
 * @param {?string} iso čas měření v ISO 8601 (nebo null)
 * @returns {string}
 */
export function formatObservedAt(iso) {
  const date = parseIso(iso);
  if (!date) {
    return 'bez údaje o čase';
  }

  const todayStart = startOfDay(new Date());
  const observedStart = startOfDay(date);
  const dayDiff = Math.round((todayStart - observedStart) / DAY_MS);

  if (dayDiff === 0) {
    return `dnes ${timeFormatter.format(date)}`;
  }
  if (dayDiff === 1) {
    return `včera ${timeFormatter.format(date)}`;
  }
  return fullFormatter.format(date);
}

/**
 * Parsuje ISO řetězec na Date; neplatný vstup ⇒ null.
 *
 * @param {?string} iso
 * @returns {?Date}
 */
function parseIso(iso) {
  if (typeof iso !== 'string' || iso.length === 0) {
    return null;
  }
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Půlnoc zadaného data (místní čas).
 *
 * @param {!Date} date
 * @returns {number} epoch ms
 */
function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}
