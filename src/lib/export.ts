import type { Profile } from '../types';
import type { ExpenseRow, SplitRow } from './groupData';
import type { Transfer } from '../utils/simplify';
import { catLabel } from './categories';
import { fmtCurrency } from './currency';
import { money } from './format';

const nameMap = (members: Profile[]) => new Map(members.map(m => [m.id, m.full_name || m.email || 'Member']));

function csvCell(v: unknown): string {
    let s = v == null ? '' : String(v);
    // Stop spreadsheet apps from treating a cell as a formula.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row per expense, with each member's share as its own column. */
export function expensesCsv(expenses: ExpenseRow[], splits: SplitRow[], members: Profile[]): string {
    const names = nameMap(members);
    const share = new Map<string, Map<string, number>>();
    splits.forEach(s => {
        if (!share.has(s.expense_id)) share.set(s.expense_id, new Map());
        share.get(s.expense_id)!.set(s.user_id, s.amount_owed);
    });
    const header = ['Date', 'Description', 'Category', 'Type', 'Paid by', 'Amount (INR)', 'Original amount', ...members.map(m => `${names.get(m.id)} share`), 'Notes'];
    const rows = [...expenses].reverse().map(e => [
        e.expense_date || e.created_at.slice(0, 10),
        e.description,
        e.is_settlement ? '' : catLabel(e.category),
        e.is_settlement ? 'Payment' : 'Expense',
        names.get(e.paid_by) || '',
        Number(e.amount).toFixed(2),
        e.currency && e.currency !== 'INR' && e.original_amount ? fmtCurrency(Number(e.original_amount), e.currency) : '',
        ...members.map(m => { const v = share.get(e.id)?.get(m.id); return v ? v.toFixed(2) : ''; }),
        e.notes || '',
    ]);
    return [header, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
}

export function downloadText(filename: string, text: string, type = 'text/csv') {
    const blob = new Blob(['﻿' + text], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Plain-text summary for WhatsApp: totals, who paid what, and who pays whom. */
export function settleUpText(groupName: string, total: number, members: Profile[], stats: Record<string, { paid: number; share: number }>, transfers: Transfer[]): string {
    const names = nameMap(members);
    const lines = [`*${groupName}* — FairShare summary`, `Total spent: ${money(total)}`, ''];
    lines.push('*Spent per person*');
    members.forEach(m => lines.push(`• ${names.get(m.id)}: paid ${money(stats[m.id]?.paid || 0)}, share ${money(stats[m.id]?.share || 0)}`));
    lines.push('', transfers.length ? '*To settle up*' : '*Everyone is settled up* 🎉');
    transfers.forEach(t => lines.push(`• ${names.get(t.from)} → ${names.get(t.to)}: ${money(t.amount)}`));
    return lines.join('\n');
}

/** Share via the phone's share sheet, falling back to copying. Returns how it went. */
export async function shareText(text: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
    try {
        if (navigator.share) { await navigator.share({ title, text }); return 'shared'; }
    } catch (e) {
        if ((e as Error).name === 'AbortError') return 'failed';
    }
    try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
