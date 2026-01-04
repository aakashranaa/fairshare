import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import type { Expense } from '../types';
import { Receipt } from 'lucide-react';

export function Activity() {
    const { user } = useAuth();
    const [activities, setActivities] = useState<Expense[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchActivity();
    }, [user]);

    async function fetchActivity() {
        if (!user) return;
        try {
            // 1. Get my groups
            const { data: memberData, error: memberError } = await supabase
                .from('group_members')
                .select('group_id')
                .eq('user_id', user.id);

            if (memberError) throw memberError;
            const groupIds = memberData.map(m => m.group_id);

            if (groupIds.length === 0) {
                setLoading(false);
                return;
            }

            // 2. Get expenses in those groups
            const { data, error } = await supabase
                .from('expenses')
                .select('*, profiles:paid_by(full_name), groups:group_id(name)')
                .in('group_id', groupIds)
                .order('created_at', { ascending: false })
                .limit(20);

            if (error) throw error;
            setActivities(data || []);
        } catch (error) {
            console.error('Error fetching activity:', error);
        } finally {
            setLoading(false);
        }
    }

    if (loading) return <div>Loading activity...</div>;

    return (
        <div>
            <h1 className="text-title" style={{ marginBottom: 'var(--space-6)' }}>Recent Activity</h1>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                {activities.map(item => (
                    <div key={item.id} className="card" style={{ padding: 'var(--space-4)', display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
                        <div style={{ width: 40, height: 40, borderRadius: 'var(--radius-full)', background: 'var(--color-surface-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <Receipt size={20} />
                        </div>
                        <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600 }}>
                                {(item as any).profiles?.full_name || 'Someone'} added "{item.description}"
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                                in {(item as any).groups?.name || 'Unknown Group'} • {new Date(item.created_at).toLocaleDateString()}
                            </div>
                        </div>
                        <div style={{ fontWeight: 700 }}>
                            ₹{item.amount.toFixed(2)}
                        </div>
                    </div>
                ))}
                {activities.length === 0 && (
                    <div style={{ textAlign: 'center', color: 'var(--color-text-muted)', paddingTop: 'var(--space-8)' }}>
                        No recent activity.
                    </div>
                )}
            </div>
        </div>
    );
}
