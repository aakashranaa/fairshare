import { supabase } from './supabase';

// Some columns/tables were added to the schema after launch. Detect them once at
// runtime so the app keeps working against a database that hasn't been migrated
// (the feature just degrades) instead of failing every save.

let currencyCols: Promise<boolean> | null = null;

/** expenses.currency / original_amount / fx_rate exist. */
export function hasCurrencyColumns(): Promise<boolean> {
    currencyCols ??= (async () => {
        try {
            const { error } = await supabase.from('expenses').select('currency, original_amount, fx_rate').limit(1);
            return !error;
        } catch {
            return false;
        }
    })();
    return currencyCols;
}

/** True for errors that mean "this table/column/function isn't in the database yet". */
export function isMissingSchema(error: unknown): boolean {
    const e = error as { code?: string; message?: string } | null;
    if (!e) return false;
    return ['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'].includes(e.code || '')
        || /does not exist|could not find/i.test(e.message || '');
}
