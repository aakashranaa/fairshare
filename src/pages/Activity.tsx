import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Plus, Pencil, Trash2, ArrowRightLeft, UserPlus, UserMinus, MessageCircle, Activity as ActivityIcon } from 'lucide-react';
import { money } from '../lib/format';

interface Event {
    id: string;
    type: string;
    summary: string | null;
    amount: number | null;
    created_at: string;
    profiles?: { full_name: string | null } | null;
    groups?: { name: string | null } | null;
}

const ICON: Record<string, typeof Plus> = {
    expense_added: Plus, expense_edited: Pencil, expense_deleted: Trash2,
    settled: ArrowRightLeft, member_added: UserPlus, member_removed: UserMinus, comment_added: MessageCircle,
};
const VERB: Record<string, string> = {
    expense_added: 'added', expense_edited: 'edited', expense_deleted: 'deleted',
    settled: 'settled up', member_added: '', member_removed: '', comment_added: 'commented on',
};

function timeAgo(iso: string): string {
    const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function Activity() {
    const { user } = useAuth();
    const [events, setEvents] = useState<Event[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => { fetchActivity(); }, [user]);

    async function fetchActivity() {
        if (!user) return;
        try {
            const { data: gm } = await supabase.from('group_members').select('group_id').eq('user_id', user.id);
            const groupIds = (gm || []).map(m => m.group_id);
            if (!groupIds.length) { setLoading(false); return; }
            const { data } = await supabase
                .from('activity')
                .select('*, profiles:actor_id(full_name), groups:group_id(name)')
                .in('group_id', groupIds)
                .order('created_at', { ascending: false })
                .limit(60);
            setEvents((data || []) as Event[]);
        } catch (e) {
            console.error('Error fetching activity:', e);
        } finally {
            setLoading(false);
        }
    }

    if (loading) return <div className="text-subtitle" style={{ padding: 'var(--space-8)' }}>Loading activity…</div>;

    return (
        <div className="animate-fade-in">
            <h1 className="text-title" style={{ marginBottom: 'var(--space-1)' }}>Activity</h1>
            <p className="text-subtitle" style={{ marginBottom: 'var(--space-6)' }}>Everything happening across your groups.</p>

            {events.length === 0 ? (
                <div className="empty-cute">
                    <div className="emoji">🌱</div>
                    <h3>Nothing yet</h3>
                    <p>Add an expense or settle up and it'll show up here.</p>
                </div>
            ) : (
                <div className="card stagger" style={{ padding: 'var(--space-2)' }}>
                    {events.map(ev => {
                        const Icon = ICON[ev.type] || ActivityIcon;
                        const who = ev.profiles?.full_name || 'Someone';
                        const verb = VERB[ev.type] ?? '';
                        return (
                            <div key={ev.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-3)', borderRadius: 'var(--radius-md)' }}>
                                <div style={{ width: 34, height: 34, flexShrink: 0, borderRadius: 'var(--radius-full)', background: 'var(--color-primary-light)', color: 'var(--color-primary)', display: 'grid', placeItems: 'center' }}>
                                    <Icon size={16} />
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontSize: '0.92rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        <b>{who}</b>{' '}
                                        {ev.type === 'member_added' || ev.type === 'member_removed'
                                            ? <span>{ev.summary}</span>
                                            : <>{verb} {ev.summary && <span style={{ color: 'var(--color-text-muted)' }}>“{ev.summary}”</span>}</>}
                                    </div>
                                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                                        {ev.groups?.name || 'a group'} · {timeAgo(ev.created_at)}
                                    </div>
                                </div>
                                {ev.amount != null && <div style={{ fontWeight: 700, fontSize: '0.95rem', flexShrink: 0 }}>{money(Number(ev.amount))}</div>}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
