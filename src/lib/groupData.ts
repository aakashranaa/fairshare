import { supabase } from './supabase';
import { notifyGroup } from './push';
import { logActivity } from './activity';
import type { Expense, Group, Profile } from '../types';

export interface ExpenseRow extends Expense {
    profiles?: { full_name: string | null } | null;
    settle_method?: string | null;
    currency?: string | null;
    original_amount?: number | null;
    fx_rate?: number | null;
    /** Client-only: saved on this device, not yet synced. */
    pending?: boolean;
}

export interface SplitRow { expense_id: string; user_id: string; amount_owed: number }

export interface GroupBundle {
    group: Group;
    members: Profile[];
    expenses: ExpenseRow[];
    splits: SplitRow[];
    commentCounts: Record<string, number>;
    fetchedAt: string;
}

const cacheKey = (id: string) => `fs-group-${id}`;
const OUTBOX = 'fs-outbox';

export function isNetworkError(error: unknown): boolean {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    const msg = String((error as { message?: string })?.message ?? error ?? '');
    return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg);
}

/** Load everything a group page needs. Caches the result so it can be shown offline. */
export async function fetchGroupBundle(groupId: string): Promise<GroupBundle> {
    const [g, m, e] = await Promise.all([
        supabase.from('groups').select('*').eq('id', groupId).single(),
        supabase.from('group_members').select('user_id, profiles:user_id (*)').eq('group_id', groupId),
        supabase.from('expenses').select('*, profiles:paid_by (full_name)').eq('group_id', groupId)
            .order('expense_date', { ascending: false, nullsFirst: false })
            .order('created_at', { ascending: false }),
    ]);
    if (g.error) throw g.error;
    if (m.error) throw m.error;
    if (e.error) throw e.error;

    const members = ((m.data || []) as unknown as { profiles: Profile | null }[])
        .map(r => r.profiles).filter((p): p is Profile => !!p);
    const expenses = ((e.data || []) as ExpenseRow[]).map(x => ({ ...x, amount: Number(x.amount) }));
    const ids = expenses.map(x => x.id);

    let splits: SplitRow[] = [];
    const commentCounts: Record<string, number> = {};
    if (ids.length) {
        // Chunk the id list so a long trip never builds an over-long URL.
        for (let i = 0; i < ids.length; i += 150) {
            const chunk = ids.slice(i, i + 150);
            const [s, c] = await Promise.all([
                supabase.from('expense_splits').select('expense_id, user_id, amount_owed').in('expense_id', chunk),
                supabase.from('comments').select('expense_id').in('expense_id', chunk),
            ]);
            if (s.error) throw s.error;
            splits = splits.concat((s.data || []).map(r => ({ ...r, amount_owed: Number(r.amount_owed) })));
            (c.data || []).forEach(r => { commentCounts[r.expense_id] = (commentCounts[r.expense_id] || 0) + 1; });
        }
    }

    const bundle: GroupBundle = { group: g.data as Group, members, expenses, splits, commentCounts, fetchedAt: new Date().toISOString() };
    try { localStorage.setItem(cacheKey(groupId), JSON.stringify(bundle)); } catch { /* storage full: skip cache */ }
    return bundle;
}

export function loadCachedBundle(groupId: string): GroupBundle | null {
    try {
        const raw = localStorage.getItem(cacheKey(groupId));
        return raw ? JSON.parse(raw) as GroupBundle : null;
    } catch {
        return null;
    }
}

// ── Saving expenses (with an offline outbox) ──────────────────────────────

export interface ExpenseWrite {
    id: string;
    group_id: string;
    fields: Record<string, unknown>;   // amount (INR), description, paid_by, category, ...
    splits: { user_id: string; amount_owed: number }[];
    actorId: string;
    activity: 'expense_added' | 'expense_edited' | 'settled';
    summary: string;
    queuedAt?: string;
}

/** Write an expense and its splits. Idempotent: safe to retry with the same id. */
async function writeExpense(w: ExpenseWrite, isNew: boolean): Promise<void> {
    const row = { id: w.id, group_id: w.group_id, ...w.fields };
    const { error } = isNew
        ? await supabase.from('expenses').upsert(row, { onConflict: 'id' })
        : await supabase.from('expenses').update(w.fields).eq('id', w.id);
    if (error) throw error;

    const del = await supabase.from('expense_splits').delete().eq('expense_id', w.id);
    if (del.error) throw del.error;
    const ins = await supabase.from('expense_splits').insert(w.splits.map(s => ({ ...s, expense_id: w.id })));
    if (ins.error) {
        // A new expense without splits would credit the payer with no matching debts.
        if (isNew && !isNetworkError(ins.error)) await supabase.from('expenses').delete().eq('id', w.id);
        throw ins.error;
    }
    logActivity(w.group_id, w.actorId, w.activity, w.summary, Number(w.fields.amount));
    notifyGroup(w.id, w.activity);
}

export type SaveResult = 'saved' | 'queued';

/**
 * Save a new or edited expense. A NEW expense made while offline goes into a
 * device outbox and is synced automatically when the connection returns.
 */
export async function saveExpense(w: ExpenseWrite, isNew: boolean): Promise<SaveResult> {
    try {
        await writeExpense(w, isNew);
        return 'saved';
    } catch (error) {
        if (isNew && isNetworkError(error)) {
            queue({ ...w, queuedAt: new Date().toISOString() });
            return 'queued';
        }
        throw error;
    }
}

function readOutbox(): ExpenseWrite[] {
    try { return JSON.parse(localStorage.getItem(OUTBOX) || '[]') as ExpenseWrite[]; } catch { return []; }
}
function writeOutbox(items: ExpenseWrite[]) {
    try { localStorage.setItem(OUTBOX, JSON.stringify(items)); } catch { /* ignore */ }
    window.dispatchEvent(new Event('fs-outbox'));
}
function queue(w: ExpenseWrite) {
    writeOutbox([...readOutbox().filter(x => x.id !== w.id), w]);
}

export function pendingFor(groupId?: string): ExpenseWrite[] {
    const all = readOutbox();
    return groupId ? all.filter(x => x.group_id === groupId) : all;
}

export function discardPending(id: string) {
    writeOutbox(readOutbox().filter(x => x.id !== id));
}

let flushing: Promise<number> | null = null;

/** Push queued expenses to the server. Returns how many were synced. */
export function flushOutbox(): Promise<number> {
    if (flushing) return flushing;
    flushing = (async () => {
        let synced = 0;
        for (const w of readOutbox()) {
            try {
                await writeExpense(w, true);
                writeOutbox(readOutbox().filter(x => x.id !== w.id));
                synced++;
            } catch (error) {
                if (isNetworkError(error)) break;   // still offline: try again later
                console.error('Could not sync queued expense', error);
            }
        }
        return synced;
    })().finally(() => { flushing = null; });
    return flushing;
}

/** Pending outbox items shaped like expense rows, for showing in the list. */
export function pendingAsRows(groupId: string, members: Profile[]): { expenses: ExpenseRow[]; splits: SplitRow[] } {
    const names = new Map(members.map(m => [m.id, m.full_name]));
    const items = pendingFor(groupId);
    return {
        expenses: items.map(w => ({
            ...(w.fields as unknown as Expense),
            id: w.id, group_id: w.group_id, created_at: w.queuedAt || new Date().toISOString(),
            amount: Number(w.fields.amount),
            profiles: { full_name: names.get(String(w.fields.paid_by)) ?? null },
            pending: true,
        })),
        splits: items.flatMap(w => w.splits.map(s => ({ ...s, expense_id: w.id }))),
    };
}

export function newId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
}
