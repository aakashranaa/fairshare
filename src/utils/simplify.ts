import type { Profile } from '../types';

interface Transaction {
    from: string; // Debtor ID
    to: string; // Creditor ID
    amount: number;
}

export interface SimplifiedDebt {
    fromUser: Profile;
    toUser: Profile;
    amount: number;
}

/**
 * Calculates simplified debts using a greedy algorithm.
 * 1. Calculate net balance for each user.
 * 2. Separate into debtors (-) and creditors (+).
 * 3. Match largest debtor with largest creditor iteratively.
 */
export function simplifyDebts(
    expenses: { id: string; paid_by: string; amount: number }[],
    splits: { expense_id: string; user_id: string; amount_owed: number }[],
    groupMembers: Profile[]
): SimplifiedDebt[] {
    const balances: Record<string, number> = {};

    // Initialize balances
    groupMembers.forEach(m => {
        balances[m.id] = 0;
    });

    // 1. Calculate Net Balances
    // + Credit (Paid for others)
    expenses.forEach(exp => {
        balances[exp.paid_by] = (balances[exp.paid_by] || 0) + exp.amount;
    });

    // - Debit (Owe for share)
    splits.forEach(split => {
        balances[split.user_id] = (balances[split.user_id] || 0) - split.amount_owed;
    });

    // 2. Separate into Debtors and Creditors
    const debtors: { id: string; amount: number }[] = [];
    const creditors: { id: string; amount: number }[] = [];

    Object.entries(balances).forEach(([id, amount]) => {
        // Round to avoid floating point dust
        const val = Math.round(amount * 100) / 100;
        if (val < -0.01) debtors.push({ id, amount: -val }); // Store debt as positive magnitude
        if (val > 0.01) creditors.push({ id, amount: val });
    });

    // 3. Greedy Matching
    // Sort both by magnitude descending
    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);

    const transactions: Transaction[] = [];

    let i = 0; // debtor index
    let j = 0; // creditor index

    while (i < debtors.length && j < creditors.length) {
        const debtor = debtors[i];
        const creditor = creditors[j];

        const amount = Math.min(debtor.amount, creditor.amount);

        // Record transaction
        if (amount > 0) {
            transactions.push({
                from: debtor.id,
                to: creditor.id,
                amount: Number(amount.toFixed(2))
            });
        }

        // Adjust remaining
        debtor.amount -= amount;
        creditor.amount -= amount;

        // Move pointers if settled (approx 0)
        if (debtor.amount < 0.01) i++;
        if (creditor.amount < 0.01) j++;
    }

    // 4. Map IDs back to Profile objects
    const memberMap = new Map(groupMembers.map(m => [m.id, m]));

    const result: SimplifiedDebt[] = transactions.map(t => ({
        fromUser: memberMap.get(t.from) || { id: t.from, full_name: 'Unknown', email: null, avatar_url: null },
        toUser: memberMap.get(t.to) || { id: t.to, full_name: 'Unknown', email: null, avatar_url: null },
        amount: t.amount
    }));

    return result;
}
