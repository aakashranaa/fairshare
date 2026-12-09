import type { Profile } from '../types';
import { netBalances, type LedgerExpense, type LedgerSplit } from './balances';

export interface SimplifiedDebt {
    fromUser: Profile;
    toUser: Profile;
    amount: number;
}

export interface Transfer { from: string; to: string; amount: number }

/**
 * Fewest-payments settle-up plan from net balances (INR). Greedy: repeatedly match
 * the largest debtor with the largest creditor. Works in paise, so nothing is lost
 * to floating-point rounding.
 */
export function planTransfers(balances: Record<string, number>): Transfer[] {
    const debtors: { id: string; p: number }[] = [];
    const creditors: { id: string; p: number }[] = [];
    Object.entries(balances).forEach(([id, amount]) => {
        const p = Math.round(amount * 100);
        if (p < 0) debtors.push({ id, p: -p });
        if (p > 0) creditors.push({ id, p });
    });
    debtors.sort((a, b) => b.p - a.p);
    creditors.sort((a, b) => b.p - a.p);

    const out: Transfer[] = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
        const amt = Math.min(debtors[i].p, creditors[j].p);
        if (amt > 0) out.push({ from: debtors[i].id, to: creditors[j].id, amount: amt / 100 });
        debtors[i].p -= amt;
        creditors[j].p -= amt;
        if (debtors[i].p === 0) i++;
        if (creditors[j].p === 0) j++;
    }
    return out;
}

export function simplifyDebts(expenses: LedgerExpense[], splits: LedgerSplit[], groupMembers: Profile[]): SimplifiedDebt[] {
    const bal = netBalances(expenses, splits, groupMembers.map(m => m.id));
    const byId = new Map(groupMembers.map(m => [m.id, m]));
    const unknown = (id: string): Profile => ({ id, full_name: 'Former member', email: null, avatar_url: null });
    return planTransfers(bal).map(t => ({
        fromUser: byId.get(t.from) || unknown(t.from),
        toUser: byId.get(t.to) || unknown(t.to),
        amount: t.amount,
    }));
}
