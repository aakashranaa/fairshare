// Indian-grouped rupee formatting: 38170 → "₹38,170.00".
const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Format a number as ₹ with Indian digit grouping and 2 decimals. */
export function money(n: number): string {
    return `₹${inr.format(Number.isFinite(n) ? n : 0)}`;
}

/** Same, but with a leading +/− sign (for balances). */
export function moneySigned(n: number): string {
    const sign = n >= 0 ? '+' : '−';
    return `${sign}₹${inr.format(Math.abs(Number.isFinite(n) ? n : 0))}`;
}
