import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Plus, CloudOff } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { money } from '../lib/format';
import { netBalances } from '../utils/balances';
import { isNetworkError } from '../lib/groupData';
import { PushCard } from '../components/PushCard';

interface GroupBalance { id: string; name: string; balance: number; total: number; members: number }
const CACHE = 'fs-dashboard';

export function Dashboard() {
    const { user } = useAuth();
    const [groups, setGroups] = useState<GroupBalance[]>(() => {
        try { return JSON.parse(localStorage.getItem(CACHE) || '[]'); } catch { return []; }
    });
    const [loading, setLoading] = useState(groups.length === 0);
    const [offline, setOffline] = useState(false);

    useEffect(() => {
        if (!user) return;
        (async () => {
            try {
                const { data: gm, error } = await supabase.from('group_members').select('group_id, groups:group_id(name, archived)').eq('user_id', user.id);
                if (error) throw error;
                const ids = (gm || []).map(r => r.group_id);
                if (!ids.length) { setGroups([]); return; }
                const [{ data: members }, { data: expenses, error: e2 }] = await Promise.all([
                    supabase.from('group_members').select('group_id, user_id').in('group_id', ids),
                    supabase.from('expenses').select('id, group_id, paid_by, amount, is_settlement').in('group_id', ids),
                ]);
                if (e2) throw e2;
                const expIds = (expenses || []).map(e => e.id);
                let splits: { expense_id: string; user_id: string; amount_owed: number }[] = [];
                for (let i = 0; i < expIds.length; i += 150) {
                    const { data: s, error: e3 } = await supabase.from('expense_splits').select('expense_id, user_id, amount_owed').in('expense_id', expIds.slice(i, i + 150));
                    if (e3) throw e3;
                    splits = splits.concat(s || []);
                }
                const out: GroupBalance[] = (gm || []).map((r) => {
                    const g = r.groups as unknown as { name: string } | null;
                    const exps = (expenses || []).filter(e => e.group_id === r.group_id);
                    const ids = new Set(exps.map(e => e.id));
                    const mem = (members || []).filter(m => m.group_id === r.group_id).map(m => m.user_id);
                    const bal = netBalances(exps, splits.filter(s => ids.has(s.expense_id)), mem);
                    return {
                        id: r.group_id, name: g?.name || 'Group', balance: bal[user.id] || 0, members: mem.length,
                        total: exps.filter(e => !e.is_settlement).reduce((s, e) => s + Number(e.amount), 0),
                    };
                }).sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
                setGroups(out); setOffline(false);
                try { localStorage.setItem(CACHE, JSON.stringify(out)); } catch { /* ignore */ }
            } catch (err) {
                if (isNetworkError(err)) setOffline(true);
                else console.error('Error loading dashboard', err);
            } finally {
                setLoading(false);
            }
        })();
    }, [user]);

    const owed = groups.filter(g => g.balance > 0).reduce((s, g) => s + g.balance, 0);
    const owe = groups.filter(g => g.balance < 0).reduce((s, g) => s - g.balance, 0);
    const net = owed - owe;
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const firstName = ((user?.user_metadata?.full_name as string) || user?.email?.split('@')[0] || 'there').split(' ')[0];

    if (loading) return (
        <div>
            <div className="skeleton" style={{ height: 36, width: 260, marginBottom: 20 }} />
            <div className="skeleton" style={{ height: 120, marginBottom: 16 }} />
            <div className="skeleton" style={{ height: 200 }} />
        </div>
    );

    return (
        <div className="animate-fade-in stack">
            <PushCard />
            <div>
                <h1 className="greeting">{greet}, <span className="accent">{firstName}</span> <span className="wave">👋</span></h1>
                <p className="text-subtitle" style={{ marginTop: 4 }}>
                    {Math.abs(net) < 0.005 ? "You're all squared up." : net > 0 ? "Overall, friends owe you." : 'Overall, you owe a little.'}
                </p>
            </div>
            {offline && <div className="banner banner--warn"><CloudOff size={16} /> Offline — showing your last saved balances.</div>}

            <div className="kpis">
                <div className="card kpi"><div className="stat-label">Net balance</div><div className={`stat-big ${net > 0.004 ? 'pos' : net < -0.004 ? 'neg' : ''}`}>{net >= 0 ? '' : '−'}{money(Math.abs(net))}</div></div>
                <div className="card kpi"><div className="stat-label">You are owed</div><div className="stat-mid pos">{money(owed)}</div></div>
                <div className="card kpi"><div className="stat-label">You owe</div><div className="stat-mid neg">{money(owe)}</div></div>
            </div>

            <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <h2 className="card-title" style={{ margin: 0 }}>Your groups</h2>
                    <Link to="/groups" className="btn btn-secondary btn-sm"><Plus size={15} /> New</Link>
                </div>
                {groups.length === 0 ? (
                    <div className="empty-cute" style={{ padding: 'var(--space-8) 0' }}>
                        <div className="emoji">🏔️</div>
                        <h3>Start your trip group</h3>
                        <p>Create a group, share the invite link on WhatsApp, and start adding expenses.</p>
                        <Link to="/groups" className="btn btn-primary" style={{ marginTop: 16 }}><Plus size={18} /> Create a group</Link>
                    </div>
                ) : groups.map(g => (
                    <Link key={g.id} to={`/groups/${g.id}`} className="member-row row--link">
                        <span className="avatar" style={{ width: 40, height: 40, borderRadius: 12, fontSize: '1rem' }}>{g.name.charAt(0).toUpperCase()}</span>
                        <div className="exp-main">
                            <div className="exp-title">{g.name}</div>
                            <div className="exp-sub">{g.members} members · {money(g.total)} spent</div>
                        </div>
                        <div className={`bal ${g.balance > 0.004 ? 'pos' : g.balance < -0.004 ? 'neg' : ''}`}>
                            {Math.abs(g.balance) < 0.005 ? 'settled' : `${g.balance > 0 ? 'you get' : 'you owe'} ${money(Math.abs(g.balance))}`}
                        </div>
                        <ChevronRight size={16} className="muted" />
                    </Link>
                ))}
            </div>
        </div>
    );
}
