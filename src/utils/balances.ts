export interface LedgerExpense { id: string; paid_by: string; amount: number | string; is_settlement?: boolean | null }
export interface LedgerSplit { expense_id: string; user_id: string; amount_owed: number | string }

/**
 * Net balance per member, in INR: positive = the group owes them, negative = they owe.
 * Works in integer paise so the balances always sum to exactly zero.
 */
export function netBalances(expenses: LedgerExpense[], splits: LedgerSplit[], memberIds: string[]): Record<string, number> {
    const paise: Record<string, number> = {};
    memberIds.forEach(id => { paise[id] = 0; });
    const known = new Set(expenses.map(e => e.id));
    expenses.forEach(e => { paise[e.paid_by] = (paise[e.paid_by] || 0) + Math.round(Number(e.amount) * 100); });
    splits.forEach(s => {
        if (!known.has(s.expense_id)) return;
        paise[s.user_id] = (paise[s.user_id] || 0) - Math.round(Number(s.amount_owed) * 100);
    });
    return Object.fromEntries(Object.entries(paise).map(([k, v]) => [k, v / 100]));
}

export interface MemberStats { paid: number; share: number }

/** What each member paid out of pocket and what their share of real (non-settlement) spending was. */
export function spendStats(expenses: LedgerExpense[], splits: LedgerSplit[], memberIds: string[]): Record<string, MemberStats> {
    const out: Record<string, MemberStats> = {};
    memberIds.forEach(id => { out[id] = { paid: 0, share: 0 }; });
    const real = new Map(expenses.filter(e => !e.is_settlement).map(e => [e.id, e]));
    real.forEach(e => {
        out[e.paid_by] ??= { paid: 0, share: 0 };
        out[e.paid_by].paid += Number(e.amount);
    });
    splits.forEach(s => {
        if (!real.has(s.expense_id)) return;
        out[s.user_id] ??= { paid: 0, share: 0 };
        out[s.user_id].share += Number(s.amount_owed);
    });
    for (const v of Object.values(out)) { v.paid = Math.round(v.paid * 100) / 100; v.share = Math.round(v.share * 100) / 100; }
    return out;
}
