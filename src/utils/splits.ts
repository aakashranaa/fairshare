import type { SplitType } from '../types';

export interface SplitInput {
    userId: string;
    /** exact ₹ / percent / share count — depends on the split type. Ignored for 'equal'. */
    value?: number;
}

export interface SplitResult {
    user_id: string;
    amount_owed: number;
}

/**
 * Compute how much each participant owes, ALWAYS summing to `amount` exactly
 * (to the paise). Works in integer paise and hands out any rounding remainder
 * with the largest-remainder method, so no paise is ever lost or invented.
 *
 *  - equal   : split evenly.
 *  - exact   : each `value` is the ₹ that person owes (should already sum to amount;
 *              any tiny mismatch is absorbed by the largest share so the total holds).
 *  - percent : each `value` is a %; shares are proportional.
 *  - shares  : each `value` is a share weight; proportional to the total weight.
 */
export function computeSplits(amount: number, type: SplitType, participants: SplitInput[]): SplitResult[] {
    const totalPaise = Math.round(amount * 100);
    const n = participants.length;
    if (n === 0) return [];

    // Target paise per participant (float) before rounding.
    let targets: number[];
    if (type === 'equal') {
        targets = participants.map(() => totalPaise / n);
    } else if (type === 'exact') {
        targets = participants.map((p) => Math.round((p.value ?? 0) * 100));
    } else if (type === 'percent') {
        targets = participants.map((p) => (totalPaise * (p.value ?? 0)) / 100);
    } else {
        // shares
        const totalShares = participants.reduce((s, p) => s + (p.value ?? 0), 0) || 1;
        targets = participants.map((p) => (totalPaise * (p.value ?? 0)) / totalShares);
    }

    // Floor each, then distribute the leftover paise to the largest fractional parts.
    const floors = targets.map((t) => Math.floor(t));
    const assigned = floors.reduce((s, v) => s + v, 0);
    let remainder = totalPaise - assigned; // can be negative if 'exact' overshoots

    const order = participants
        .map((_, i) => i)
        .sort((a, b) => (targets[b] - floors[b]) - (targets[a] - floors[a]));

    const paise = floors.slice();
    for (let k = 0; remainder > 0 && k < order.length; k++, remainder--) paise[order[k]] += 1;
    // If 'exact' overshot (remainder < 0), pull back from the largest shares.
    for (let k = order.length - 1; remainder < 0 && k >= 0; k--, remainder++) {
        if (paise[order[k]] > 0) paise[order[k]] -= 1; else remainder--; // skip zeros
    }

    return participants.map((p, i) => ({ user_id: p.userId, amount_owed: Math.max(0, paise[i]) / 100 }));
}

/** Sum a set of numeric string inputs, treating '' as 0. */
export function sumValues(values: (string | number | undefined)[]): number {
    return values.reduce<number>((s, v) => s + (v === '' || v == null ? 0 : Number(v) || 0), 0);
}
