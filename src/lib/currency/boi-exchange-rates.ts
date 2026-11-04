/**
 * Bank of Israel (BOI) Representative Exchange Rates
 *
 * Fetches the official representative exchange rates published daily by the
 * Bank of Israel at ~15:15 Israel time. These are the rates Israeli businesses
 * must use when converting foreign-currency invoices for VAT purposes (per
 * Israeli Tax Authority rules — חוק מע"מ, תשל"ו-1975, section 11).
 *
 * API: https://www.boi.org.il/PublicApi/GetExchangeRates
 * Documentation: https://www.boi.org.il/en/monetary-policy/exchange-rates/
 *
 * Caching:
 * - Rates are cached in-memory for 6 hours to avoid hammering the BOI API.
 * - On weekends and holidays (when BOI does not publish), the most recent
 *   available rate is returned (standard Israeli practice is to use the last
 *   published business day rate).
 */

const BOI_API_URL = 'https://www.boi.org.il/PublicApi/GetExchangeRates';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

/** ISO 4217 currencies supported by the Bank of Israel representative rates */
export const BOI_SUPPORTED_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'DKK', 'NOK', 'SEK',
  'HKD', 'SGD', 'ZAR', 'JOD', 'EGP',
] as const;

export type BoiCurrency = typeof BOI_SUPPORTED_CURRENCIES[number];

export interface BoiExchangeRate {
  /** ISO 4217 currency code */
  currency: string;
  /** How many units of this currency = 1 ILS rate basis (usually 1, but JPY may be 100) */
  unit: number;
  /** ILS per `unit` of this currency */
  rate: number;
  /** Date the rate was published (YYYY-MM-DD) */
  rateDate: string;
}

export interface FxConversionResult {
  /** Original amount in foreign currency */
  foreignAmount: number;
  /** ISO 4217 foreign currency code */
  foreignCurrency: string;
  /** Converted amount in ILS */
  amountIls: number;
  /** ILS per 1 unit of foreign currency */
  rate: number;
  /** Date the rate was published */
  rateDate: string;
}

// ── In-memory cache ────────────────────────────────────────────────────────────

interface RateCache {
  rates: Map<string, BoiExchangeRate>;
  fetchedAt: number;
}

let _cache: RateCache | null = null;

function isCacheValid(): boolean {
  return _cache !== null && Date.now() - _cache.fetchedAt < CACHE_TTL_MS;
}

// ── BOI API parsing ────────────────────────────────────────────────────────────

interface BoiApiRate {
  Key: string;
  CurrentExchangeRate: number;
  Unit: number;
  LastUpdate: string;
}

interface BoiApiResponse {
  exchangeRates: BoiApiRate[];
}

async function fetchRatesFromBoi(): Promise<Map<string, BoiExchangeRate>> {
  const url = `${BOI_API_URL}?ratesType=0&currencyCode=`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    // Node 18+ built-in fetch; abort after 10s
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`[boi-exchange-rates] BOI API returned ${response.status}`);
  }

  const data = (await response.json()) as BoiApiResponse;
  const rateMap = new Map<string, BoiExchangeRate>();

  for (const entry of data.exchangeRates ?? []) {
    const currency = String(entry.Key ?? '').toUpperCase().trim();
    if (!currency || !entry.CurrentExchangeRate) continue;

    const unit = Number(entry.Unit) || 1;
    rateMap.set(currency, {
      currency,
      unit,
      rate: Number(entry.CurrentExchangeRate),
      rateDate: String(entry.LastUpdate ?? '').slice(0, 10),
    });
  }

  return rateMap;
}

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Returns BOI representative rates for all currencies.
 * Uses in-memory cache with 6-hour TTL.
 */
export async function getBoiRates(): Promise<Map<string, BoiExchangeRate>> {
  if (isCacheValid()) {
    return _cache!.rates;
  }

  try {
    const rates = await fetchRatesFromBoi();
    _cache = { rates, fetchedAt: Date.now() };
    return rates;
  } catch (err) {
    // Return stale cache if available rather than crashing
    if (_cache) {
      console.warn('[boi-exchange-rates] Failed to refresh, using stale cache:', err);
      return _cache.rates;
    }
    throw err;
  }
}

/**
 * Get the exchange rate for a single currency.
 * Returns null if the currency is ILS or not found in the BOI rate list.
 */
export async function getBoiRate(currency: string): Promise<BoiExchangeRate | null> {
  const normalized = currency.toUpperCase().trim();
  if (normalized === 'ILS' || normalized === '₪') return null;

  try {
    const rates = await getBoiRates();
    return rates.get(normalized) ?? null;
  } catch {
    return null;
  }
}

/**
 * Convert a foreign-currency amount to ILS using the BOI representative rate.
 *
 * Returns null if:
 * - The currency is already ILS
 * - The BOI does not publish a rate for this currency (e.g. BTC, exotic currencies)
 * - The BOI API is unreachable and no cache is available
 *
 * For Israeli VAT purposes, the converted ILS amount is used to:
 * 1. Calculate the NIS base amount for Form 874 (שדה 1/5)
 * 2. Calculate VAT at 18% on the ILS equivalent (שדה 4/6)
 *
 * Note on weekend/holiday dates: BOI does not publish rates on Shabbat or Israeli
 * holidays. The cached rate from the last business day is automatically used,
 * which is the accepted Israeli tax practice.
 */
export async function convertToIls(
  amount: number,
  currency: string,
): Promise<FxConversionResult | null> {
  if (!amount || amount === 0) return null;

  const rateEntry = await getBoiRate(currency);
  if (!rateEntry) return null;

  // Rate is "ILS per unit" where unit can be 100 (JPY) or 1 (most currencies)
  const ilsPerOne = rateEntry.rate / rateEntry.unit;
  const amountIls = Math.round(amount * ilsPerOne * 100) / 100;

  return {
    foreignAmount: amount,
    foreignCurrency: currency.toUpperCase(),
    amountIls,
    rate: ilsPerOne,
    rateDate: rateEntry.rateDate,
  };
}

/** True if this currency is supported by the BOI rate feed */
export function isBoiSupportedCurrency(currency: string): boolean {
  return BOI_SUPPORTED_CURRENCIES.includes(
    currency.toUpperCase() as BoiCurrency,
  );
}
