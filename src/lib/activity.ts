import { supabase } from './supabase';

export type ActivityType =
    | 'expense_added' | 'expense_edited' | 'expense_deleted'
    | 'settled' | 'member_added' | 'member_removed' | 'comment_added';

/** Append an event to a group's activity feed. Best-effort — never blocks the action. */
export async function logActivity(
    groupId: string,
    actorId: string,
    type: ActivityType,
    summary: string,
    amount?: number,
): Promise<void> {
    try {
        await supabase.from('activity').insert({
            group_id: groupId, actor_id: actorId, type, summary, amount: amount ?? null,
        });
    } catch {
        /* non-fatal: the feed is a nicety, not the source of truth */
    }
}
