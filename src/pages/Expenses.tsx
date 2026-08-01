import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { CATEGORIES, catIcon, catLabel } from '../lib/categories';
import { money } from '../lib/format';
import { Search, ArrowRightLeft } from 'lucide-react';
import type { Expense } from '../types';

interface Row extends Expense {
    profiles?: { full_name: string | null } | null;
    groups?: { name: string | null } | null;
}

export function Expenses() {
    const { user } = useAuth();
    const [rows, setRows] = useState<Row[]>([]);
    const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
    const [loading, setLoading] = useState(true);

    const [q, setQ] = useState('');
    const [cat, setCat] = useState('all');
    const [groupId, setGroupId] = useState('all');

    useEffect(() => { fetchExpenses(); }, [user]);

    async function fetchExpenses() {
        if (!user) return;
        try {
            const { data: gm } = await supabase.from('group_members').select('group_id, groups:group_id(name)').eq('user_id', user.id);
            const gids = (gm || []).map(m => m.group_id);
            setGroups((gm || []).map((m: any) => ({ id: m.group_id, name: m.groups?.name || 'Group' })));
            if (!gids.length) { setLoading(false); return; }
            const { data } = await supabase
                .from('expenses')
                .select('*, profiles:paid_by(full_name), groups:group_id(name)')
                .in('group_id', gids)
                .order('expense_date', { ascending: false })
                .order('created_at', { ascending: false })
                .limit(300);
            setRows((data || []) as Row[]);
        } catch (e) {
            console.error('Error fetching expenses:', e);
        } finally {
            setLoading(false);
        }
    }

    const filtered = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return rows.filter(r => {
            if (groupId !== 'all' && r.group_id !== groupId) return false;
            if (cat !== 'all' && (r.category || 'general') !== cat) return false;
            if (needle) {
                const hay = `${r.description} ${r.notes || ''} ${r.groups?.name || ''} ${r.profiles?.full_name || ''}`.toLowerCase();
                if (!hay.includes(needle)) return false;
            }
            return true;
        });
    }, [rows, q, cat, groupId]);

    const total = useMemo(() => filtered.filter(r => !r.is_settlement).reduce((s, r) => s + Number(r.amount), 0), [filtered]);

    // categories that actually appear, for a tidy filter dropdown
    const presentCats = useMemo(() => {
        const set = new Set(rows.map(r => r.category || 'general'));
        return CATEGORIES.filter(c => set.has(c.key));
    }, [rows]);

    if (loading) return <div className="text-subtitle" style={{ padding: 'var(--space-8)' }}>Loading expenses…</div>;

    return (
        <div className="animate-fade-in">
            <h1 className="text-title" style={{ marginBottom: 'var(--space-1)' }}>Expenses</h1>
            <p className="text-subtitle" style={{ marginBottom: 'var(--space-6)' }}>Every expense across your groups, in one place.</p>

            {/* Filters */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', marginBottom: 'var(--space-5)' }}>
                <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 0 }}>
                    <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
                    <input
                        className="input"
                        placeholder="Search description, note, person…"
                        value={q}
                        onChange={e => setQ(e.target.value)}
                        style={{ paddingLeft: 36, width: '100%' }}
                    />
                </div>
                <select className="input" value={groupId} onChange={e => setGroupId(e.target.value)} style={{ flex: '0 1 180px' }}>
                    <option value="all">All groups</option>
                    {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <select className="input" value={cat} onChange={e => setCat(e.target.value)} style={{ flex: '0 1 180px' }}>
                    <option value="all">All categories</option>
                    {presentCats.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
            </div>

            {/* Summary strip */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 'var(--space-3)', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                <span>{filtered.length} {filtered.length === 1 ? 'expense' : 'expenses'}</span>
                <span>Total <b style={{ color: 'var(--color-text-main)' }}>{money(total)}</b></span>
            </div>

            {filtered.length === 0 ? (
                <div className="empty-cute">
                    <div className="emoji">🔍</div>
                    <h3>{rows.length ? 'No matches' : 'No expenses yet'}</h3>
                    <p>{rows.length ? 'Try a different search or filter.' : 'Add an expense inside any group and it shows up here.'}</p>
                </div>
            ) : (
                <div className="card stagger" style={{ padding: 'var(--space-2)' }}>
                    {filtered.map(r => {
                        const Icon = r.is_settlement ? ArrowRightLeft : catIcon(r.category);
                        return (
                            <Link
                                key={r.id}
                                to={`/groups/${r.group_id}`}
                                style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-3)', borderRadius: 'var(--radius-md)', color: 'inherit', textDecoration: 'none' }}
                            >
                                <div style={{ width: 38, height: 38, flexShrink: 0, borderRadius: 'var(--radius-md)', background: 'var(--color-primary-light)', color: 'var(--color-primary)', display: 'grid', placeItems: 'center' }}>
                                    <Icon size={18} />
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {r.is_settlement ? 'Settlement' : r.description}
                                    </div>
                                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {r.groups?.name || 'Group'} · {r.is_settlement ? 'transfer' : catLabel(r.category)} · {new Date(r.expense_date || r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                    </div>
                                </div>
                                <div style={{ fontWeight: 700, flexShrink: 0 }}>{money(Number(r.amount))}</div>
                            </Link>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
