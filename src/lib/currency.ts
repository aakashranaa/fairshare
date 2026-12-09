// Every balance in FairShare is kept in INR (the base currency). An expense can be
// *entered* in another currency — it is converted to INR at save time and the
// original amount + rate are remembered for display.

export interface CurrencyInfo {
    code: string;
    symbol: string;
    label: string;
    /** Default rate: how many units of this currency make 1 INR. */
    perInr: number;
    /** True when the rate is fixed by law (NPR is pegged to INR). */
    pegged?: boolean;
}

export const BASE = 'INR';

export const CURRENCIES: CurrencyInfo[] = [
    { code: 'INR', symbol: '₹', label: 'Indian rupee', perInr: 1 },
    // Nepal Rastra Bank pegs the Nepali rupee at 1.6 NPR = 1 INR.
    { code: 'NPR', symbol: 'रू', label: 'Nepali rupee', perInr: 1.6, pegged: true },
    { code: 'USD', symbol: '$', label: 'US dollar', perInr: 1 / 85 },
    { code: 'EUR', symbol: '€', label: 'Euro', perInr: 1 / 92 },
];

export const CURRENCY_MAP: Record<string, CurrencyInfo> = Object.fromEntries(CURRENCIES.map(c => [c.code, c]));

export function currencyInfo(code?: string | null): CurrencyInfo {
    return CURRENCY_MAP[code || BASE] || CURRENCY_MAP[BASE];
}

/** INR value of `amount` units of `code` at `perInr` (units per 1 INR), rounded to paise. */
export function toInr(amount: number, perInr: number): number {
    if (!(perInr > 0)) return 0;
    return Math.round((amount / perInr) * 100) / 100;
}

/** Amount in `code` for an INR value, for display. */
export function fromInr(inr: number, perInr: number): number {
    return Math.round(inr * perInr * 100) / 100;
}

const grouped = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** e.g. "रू 1,600" / "$12.5" — compact, for secondary labels. */
export function fmtCurrency(amount: number, code: string): string {
    const c = currencyInfo(code);
    const sep = c.symbol.length > 1 ? ' ' : '';
    return `${c.symbol}${sep}${grouped.format(Number.isFinite(amount) ? amount : 0)}`;
}

// Per-group preferences live on the device (no schema change needed).
const prefKey = (groupId: string) => `fs-cur-${groupId}`;

export interface CurrencyPref { code: string; perInr: number }

export function loadCurrencyPref(groupId: string): CurrencyPref {
    try {
        const raw = localStorage.getItem(prefKey(groupId));
        if (raw) {
            const p = JSON.parse(raw) as CurrencyPref;
            if (CURRENCY_MAP[p.code] && p.perInr > 0) return p;
        }
    } catch { /* ignore */ }
    return { code: BASE, perInr: 1 };
}

export function saveCurrencyPref(groupId: string, pref: CurrencyPref): void {
    try { localStorage.setItem(prefKey(groupId), JSON.stringify(pref)); } catch { /* ignore */ }
}
