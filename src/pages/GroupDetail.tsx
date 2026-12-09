import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
    Plus, ArrowLeft, ArrowRight, Trash2, Edit2, Mail, MessageCircle, Search, Link2, Share2,
    Download, HandCoins, CloudOff, MoreHorizontal, UserPlus, Undo2, X, Crown, LogOut, ChevronRight,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Profile } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { planTransfers } from '../utils/simplify';
import { netBalances, spendStats } from '../utils/balances';
import { logActivity } from '../lib/activity';
import { CATEGORIES, catColor, catIcon, catLabel } from '../lib/categories';
import { money } from '../lib/format';
import { currencyInfo, fmtCurrency, fromInr, loadCurrencyPref } from '../lib/currency';
import { isMissingSchema } from '../lib/features';
import {
    discardPending, fetchGroupBundle, flushOutbox, isNetworkError, loadCachedBundle, pendingAsRows,
    type ExpenseRow, type GroupBundle,
} from '../lib/groupData';
import { downloadText, expensesCsv, settleUpText, shareText } from '../lib/export';
import { ConfirmModal } from '../components/ConfirmModal';
import { ExpenseForm } from '../components/ExpenseForm';
import { SettleSheet } from '../components/SettleSheet';
import { Sheet } from '../components/Sheet';
import { Avatar } from '../components/Avatar';
import { PushCard, PushMenuItem } from '../components/PushCard';

type Tab = 'expenses' | 'balances' | 'insights';

interface Comment {
    id: string;
    user_id: string | null;
    body: string;
    created_at: string;
    profiles?: { full_name: string | null } | null;
}

const dayLabel = (iso: string) => {
    const d = new Date(iso + 'T00:00:00');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
};
const expDay = (e: ExpenseRow) => e.expense_date || e.created_at.slice(0, 10);
const first = (s?: string | null) => (s || 'Member').split(' ')[0];

export function GroupDetail() {
    const { groupId } = useParams<{ groupId: string }>();
    const { user } = useAuth();
    const toast = useToast();
    const me = user?.id || '';

    const [bundle, setBundle] = useState<GroupBundle | null>(null);
    const [loading, setLoading] = useState(true);
    const [offline, setOffline] = useState(false);
    const [notFound, setNotFound] = useState(false);
    const [outboxTick, setOutboxTick] = useState(0);
    const [tab, setTab] = useState<Tab>('expenses');
    const [query, setQuery] = useState('');
    const [catFilter, setCatFilter] = useState('all');

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<ExpenseRow | null>(null);
    const [settleOpen, setSettleOpen] = useState(false);
    const [settlePreset, setSettlePreset] = useState<{ from: string; to: string; amount: number } | null>(null);
    const [toDelete, setToDelete] = useState<ExpenseRow | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const [addMemberOpen, setAddMemberOpen] = useState(false);
    const [membersOpen, setMembersOpen] = useState(false);
    const [toRemove, setToRemove] = useState<Profile | null>(null);
    const navigate = useNavigate();
    const [memberQuery, setMemberQuery] = useState('');
    const [memberResults, setMemberResults] = useState<Profile[]>([]);
    const [notifying, setNotifying] = useState(false);
    const [showNpr, setShowNpr] = useState(false);

    const [commentExpense, setCommentExpense] = useState<ExpenseRow | null>(null);
    const [comments, setComments] = useState<Comment[]>([]);
    const [commentsLoading, setCommentsLoading] = useState(false);
    const [commentBody, setCommentBody] = useState('');
    const [commentSubmitting, setCommentSubmitting] = useState(false);

    const load = useCallback(async () => {
        if (!groupId) return;
        try {
            await flushOutbox();
            const b = await fetchGroupBundle(groupId);
            setBundle(b); setOffline(false); setNotFound(false);
        } catch (error) {
            const cached = loadCachedBundle(groupId);
            if (isNetworkError(error) && cached) { setBundle(cached); setOffline(true); }
            else if (isNetworkError(error)) setOffline(true);
            else { console.error('Error loading group', error); setNotFound(true); }
        } finally {
            setLoading(false);
        }
    }, [groupId]);

    useEffect(() => {
        const cached = groupId ? loadCachedBundle(groupId) : null;
        if (cached) { setBundle(cached); setLoading(false); }   // instant paint, then refresh
        load();
    }, [groupId, load]);

    useEffect(() => {
        const onOnline = () => load();
        const onOutbox = () => setOutboxTick(t => t + 1);
        window.addEventListener('online', onOnline);
        window.addEventListener('fs-outbox', onOutbox);
        // Pick up changes friends made while the app sat in the background.
        const onVisible = () => { if (document.visibilityState === 'visible') load(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            window.removeEventListener('online', onOnline);
            window.removeEventListener('fs-outbox', onOutbox);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [load]);

    // ── Derived data ───────────────────────────────────────────────────────
    const data = useMemo(() => {
        if (!bundle || !groupId) return null;
        const pending = pendingAsRows(groupId, bundle.members);
        const pendingIds = new Set(pending.expenses.map(e => e.id));
        const expenses = [...pending.expenses, ...bundle.expenses.filter(e => !pendingIds.has(e.id))];
        const splits = [...pending.splits, ...bundle.splits.filter(s => !pendingIds.has(s.expense_id))];
        const memberIds = bundle.members.map(m => m.id);
        const balances = netBalances(expenses, splits, memberIds);
        const transfers = planTransfers(balances);
        const stats = spendStats(expenses, splits, memberIds);
        const real = expenses.filter(e => !e.is_settlement);
        const total = real.reduce((s, e) => s + Number(e.amount), 0);
        const splitsByExpense = new Map<string, typeof splits>();
        splits.forEach(s => { if (!splitsByExpense.has(s.expense_id)) splitsByExpense.set(s.expense_id, []); splitsByExpense.get(s.expense_id)!.push(s); });
        return { expenses, real, splits, splitsByExpense, balances, transfers, stats, total, pendingCount: pending.expenses.length };
    }, [bundle, groupId, outboxTick]); // eslint-disable-line react-hooks/exhaustive-deps

    const members = useMemo(() => bundle?.members || [], [bundle]);
    const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members]);
    const nameOf = (id: string) => (id === me ? 'You' : first(byId.get(id)?.full_name || byId.get(id)?.email));
    const myBalance = data?.balances[me] || 0;
    const npr = currencyInfo('NPR');
    const nprRate = groupId ? (loadCurrencyPref(groupId).code === 'NPR' ? loadCurrencyPref(groupId).perInr : npr.perInr) : npr.perInr;
    const fmt = (inr: number) => (showNpr ? fmtCurrency(fromInr(inr, nprRate), 'NPR') : money(inr));

    // ── Actions ────────────────────────────────────────────────────────────
    function openAdd() { setEditing(null); setFormOpen(true); }
    function openEdit(e: ExpenseRow) {
        if (offline) { toast.error("You're offline — edits need a connection."); return; }
        setEditing(e); setFormOpen(true);
    }

    function afterSave(result: 'saved' | 'queued', verb = 'Saved') {
        if (result === 'queued') toast.toast("📶 You're offline — saved on this phone, will sync automatically.");
        else toast.success(`${verb} ✓`);
        setOutboxTick(t => t + 1);
        load();
    }

    async function confirmDelete() {
        const e = toDelete;
        if (!e || !groupId) return;
        setToDelete(null);
        if (e.pending) { discardPending(e.id); toast.success('Removed.'); return; }
        const { error } = await supabase.from('expenses').delete().eq('id', e.id);
        if (error) { toast.error(isNetworkError(error) ? "You're offline — try again when connected." : 'Failed to delete.'); return; }
        logActivity(groupId, me, 'expense_deleted', e.description, Number(e.amount));
        toast.success(e.is_settlement ? 'Payment removed.' : 'Expense deleted.');
        load();
    }

    async function invite() {
        if (!groupId || !bundle) return;
        setMenuOpen(false);
        const { data: row, error } = await supabase.from('group_invites').insert({ group_id: groupId, created_by: me }).select('token').single();
        if (error) {
            toast.error(isMissingSchema(error) ? 'Invite links need the one-time database update (migrations/2026-12-trip.sql).' : 'Could not create an invite link.');
            return;
        }
        const url = `${window.location.origin}/join/${row.token}`;
        const how = await shareText(`Join "${bundle.group.name}" on FairShare to split our expenses: ${url}`, 'Join on FairShare');
        if (how === 'copied') toast.success('Invite link copied — paste it in your WhatsApp group.');
    }

    async function shareSummary() {
        if (!bundle || !data) return;
        setMenuOpen(false);
        const how = await shareText(settleUpText(bundle.group.name, data.total, members, data.stats, data.transfers), bundle.group.name);
        if (how === 'copied') toast.success('Summary copied — paste it anywhere.');
    }

    function exportCsv() {
        if (!bundle || !data) return;
        setMenuOpen(false);
        const safe = bundle.group.name.replace(/[^\w-]+/g, '_');
        downloadText(`${safe}_expenses.csv`, expensesCsv(data.expenses, data.splits, members));
    }

    async function notifyMembers() {
        if (!groupId) return;
        setMenuOpen(false);
        if (!members.some(m => m.id !== me)) { toast.error('Add some friends to the group first!'); return; }
        setNotifying(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const res = await fetch('/api/notify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
                body: JSON.stringify({ groupId }),
            });
            const out = await res.json();
            if (!res.ok) throw new Error(out.error || 'Failed to send');
            if (out.sent > 0) toast.success(`📧 Emailed ${out.sent} ${out.sent === 1 ? 'friend' : 'friends'}.`);
            else toast.error('No emails went out — members may not have a reachable email.');
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not send emails.');
        } finally {
            setNotifying(false);
        }
    }

    async function searchUsers(q: string) {
        setMemberQuery(q);
        if (q.trim().length < 2) { setMemberResults([]); return; }
        const safe = q.replace(/[%,()]/g, '');
        const { data: rows } = await supabase.from('profiles').select('*').or(`email.ilike.%${safe}%,full_name.ilike.%${safe}%`).limit(6);
        const existing = new Set(members.map(m => m.id));
        setMemberResults(((rows || []) as Profile[]).filter(p => !existing.has(p.id)));
    }

    async function addMember(p: Profile) {
        if (!groupId) return;
        const { error } = await supabase.from('group_members').insert({ group_id: groupId, user_id: p.id });
        if (error) { toast.error('Only the group creator can add people directly — share an invite link instead.'); return; }
        logActivity(groupId, me, 'member_added', `added ${p.full_name || p.email || 'a member'}`);
        toast.success(`${first(p.full_name || p.email)} added.`);
        setAddMemberOpen(false); setMemberQuery(''); setMemberResults([]);
        load();
    }

    async function confirmRemove() {
        const p = toRemove;
        setToRemove(null);
        if (!p || !groupId || !bundle) return;
        if (offline) { toast.error('You need a connection to change members.'); return; }
        const leaving = p.id === me;
        const { data: gone, error } = await supabase.from('group_members').delete()
            .eq('group_id', groupId).eq('user_id', p.id).select('user_id');
        if (error || !gone?.length) {
            toast.error(leaving ? 'Could not leave the group.' : 'Could not remove — only the group admin can remove people.');
            return;
        }
        const name = p.full_name || p.email || 'a member';
        logActivity(groupId, me, 'member_removed', leaving ? 'left the group' : `removed ${name}`);
        if (leaving) { toast.success(`You left ${bundle.group.name}.`); navigate('/groups'); return; }
        toast.success(`${first(name)} removed.`);
        setBundle(prev => prev ? { ...prev, members: prev.members.filter(x => x.id !== p.id) } : prev);
        load();
    }

    async function openComments(e: ExpenseRow) {
        setCommentExpense(e); setComments([]); setCommentBody(''); setCommentsLoading(true);
        const { data: rows } = await supabase.from('comments')
            .select('id, user_id, body, created_at, profiles:user_id(full_name)')
            .eq('expense_id', e.id).order('created_at', { ascending: true });
        setComments((rows || []) as unknown as Comment[]);
        setCommentsLoading(false);
    }

    async function postComment() {
        const body = commentBody.trim();
        if (!body || !commentExpense || !groupId) return;
        setCommentSubmitting(true);
        const { data: row, error } = await supabase.from('comments')
            .insert({ expense_id: commentExpense.id, group_id: groupId, user_id: me, body })
            .select('id, user_id, body, created_at, profiles:user_id(full_name)').single();
        setCommentSubmitting(false);
        if (error) { toast.error('Failed to post comment.'); return; }
        setComments(prev => [...prev, row as unknown as Comment]);
        setCommentBody('');
        logActivity(groupId, me, 'comment_added', commentExpense.description);
        load();
    }

    // ── Render ─────────────────────────────────────────────────────────────
    if (loading) return (
        <div className="animate-fade-in">
            <div className="skeleton" style={{ height: 22, width: 90, marginBottom: 'var(--space-4)' }} />
            <div className="skeleton" style={{ height: 130, marginBottom: 'var(--space-4)' }} />
            <div className="skeleton" style={{ height: 260 }} />
        </div>
    );
    if (notFound || !bundle || !data) return (
        <div className="empty-cute animate-fade-in">
            <div className="emoji">{offline ? '📶' : '🕵️'}</div>
            <h3>{offline ? "You're offline" : 'Group not found'}</h3>
            <p>{offline ? 'Open this group once while online and it will be available offline after that.' : "It may have been deleted, or you're not a member."}</p>
            <Link to="/groups" className="btn btn-secondary" style={{ marginTop: 'var(--space-4)' }}><ArrowLeft size={16} /> Back to groups</Link>
        </div>
    );

    const { group } = bundle;
    const needle = query.trim().toLowerCase();
    const listed = data.expenses.filter(e => {
        if (e.is_settlement && catFilter !== 'all') return false;
        if (catFilter !== 'all' && (e.category || 'general') !== catFilter) return false;
        if (needle && !`${e.description} ${e.notes || ''} ${byId.get(e.paid_by)?.full_name || ''}`.toLowerCase().includes(needle)) return false;
        return true;
    });
    const days: { day: string; items: ExpenseRow[]; total: number }[] = [];
    listed.forEach(e => {
        const d = expDay(e);
        let bucket = days.find(x => x.day === d);
        if (!bucket) { bucket = { day: d, items: [], total: 0 }; days.push(bucket); }
        bucket.items.push(e);
        if (!e.is_settlement) bucket.total += Number(e.amount);
    });
    days.sort((a, b) => b.day.localeCompare(a.day));

    const presentCats = CATEGORIES.filter(c => data.real.some(e => (e.category || 'general') === c.key));
    const catTotals = presentCats.map(c => ({ ...c, total: data.real.filter(e => (e.category || 'general') === c.key).reduce((s, e) => s + Number(e.amount), 0) }))
        .sort((a, b) => b.total - a.total);
    const maxCat = Math.max(1, ...catTotals.map(c => c.total));
    const dayTotals = [...new Set(data.real.map(expDay))].sort().map(d => ({ d, total: data.real.filter(e => expDay(e) === d).reduce((s, e) => s + Number(e.amount), 0) }));
    const maxDay = Math.max(1, ...dayTotals.map(d => d.total));
    const myShare = data.stats[me]?.share || 0;
    const payments = data.expenses.filter(e => e.is_settlement);
    const isAdmin = group.created_by === me;
    const adminFirst = [...members].sort((a, b) => (b.id === group.created_by ? 1 : 0) - (a.id === group.created_by ? 1 : 0));
    const removeBlock = (m: Profile) => {
        const b = data.balances[m.id] || 0;
        if (Math.abs(b) >= 0.005) {
            const you = m.id === me;
            const verb = b > 0 ? (you ? 'still get back' : 'still gets back') : (you ? 'still owe' : 'still owes');
            return `${you ? 'You' : first(m.full_name || m.email)} ${verb} ${fmt(Math.abs(b))}. Settle up first.`;
        }
        return null;
    };

    return (
        <div className="group-page">
            <ConfirmModal isOpen={!!toDelete} title={toDelete?.is_settlement ? 'Remove payment?' : 'Delete expense?'}
                message={toDelete?.is_settlement ? 'The amount will count as owed again.' : `"${toDelete?.description}" will be removed for everyone in the group.`}
                onConfirm={confirmDelete} onCancel={() => setToDelete(null)} />

            <ConfirmModal isOpen={!!toRemove} title={toRemove?.id === me ? 'Leave group?' : 'Remove member?'}
                message={toRemove?.id === me
                    ? `You'll no longer see "${group.name}". Someone can add you back later.`
                    : `${toRemove?.full_name || toRemove?.email} will be removed from "${group.name}". Their past expenses stay in the history.`}
                onConfirm={confirmRemove} onCancel={() => setToRemove(null)}
                confirmLabel={toRemove?.id === me ? 'Leave' : 'Remove'} />

            <Link to="/groups" className="back-link"><ArrowLeft size={16} /> Groups</Link>

            {offline && (
                <div className="banner banner--warn"><CloudOff size={16} /> Offline — showing saved data. New expenses are kept on this phone and sync when you're back online.</div>
            )}
            {!offline && data.pendingCount > 0 && (
                <div className="banner"><CloudOff size={16} /> {data.pendingCount} expense{data.pendingCount > 1 ? 's' : ''} waiting to sync…</div>
            )}

            <PushCard />

            {/* Hero */}
            <section className="hero card">
                <div className="hero__top">
                    <div style={{ minWidth: 0 }}>
                        <h1 className="hero__title">{group.name}</h1>
                        <button type="button" className="avatar-stack avatar-stack--btn" onClick={() => setMembersOpen(true)} aria-label="See group members">
                            {members.slice(0, 6).map(m => <Avatar key={m.id} name={m.full_name || m.email} id={m.id} size={26} />)}
                            <span className="avatar-stack__count">{members.length} {members.length === 1 ? 'member' : 'members'}</span>
                            <ChevronRight size={16} className="avatar-stack__chev" />
                        </button>
                    </div>
                    <div className="hero__menu">
                        <button className="icon-btn" onClick={() => setMenuOpen(o => !o)} aria-label="More actions"><MoreHorizontal size={20} /></button>
                        {menuOpen && (
                            <>
                                <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
                                <div className="menu card">
                                    <button onClick={invite}><Link2 size={16} /> Invite with a link</button>
                                    <button onClick={shareSummary}><Share2 size={16} /> Share settle-up summary</button>
                                    <button onClick={exportCsv}><Download size={16} /> Export to spreadsheet (CSV)</button>
                                    <PushMenuItem />
                                    <button onClick={notifyMembers} disabled={notifying}><Mail size={16} /> {notifying ? 'Sending…' : 'Email the group'}</button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
                <div className="hero__stats">
                    <div>
                        <div className="stat-label">{myBalance > 0.004 ? 'You are owed' : myBalance < -0.004 ? 'You owe' : 'Your balance'}</div>
                        <div className={`stat-big ${myBalance > 0.004 ? 'pos' : myBalance < -0.004 ? 'neg' : ''}`}>
                            {Math.abs(myBalance) < 0.005 ? 'Settled ✓' : fmt(Math.abs(myBalance))}
                        </div>
                    </div>
                    <div>
                        <div className="stat-label">Trip total</div>
                        <div className="stat-mid">{fmt(data.total)}</div>
                    </div>
                    <div>
                        <div className="stat-label">Your share</div>
                        <div className="stat-mid">{fmt(myShare)}</div>
                    </div>
                </div>
                <div className="hero__actions">
                    <button className="btn btn-primary" onClick={openAdd}><Plus size={18} /> Add expense</button>
                    <button className="btn btn-secondary" onClick={() => { setSettlePreset(null); setSettleOpen(true); }}><HandCoins size={18} /> Settle up</button>
                    <button className="btn btn-secondary hide-sm" onClick={invite}><Link2 size={18} /> Invite</button>
                </div>
            </section>

            <div className="tabs-row">
                <div className="segmented tabs" role="tablist">
                    {([['expenses', 'Expenses'], ['balances', 'Balances'], ['insights', 'Insights']] as [Tab, string][]).map(([t, l]) => (
                        <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{l}</button>
                    ))}
                </div>
                <button className={`chip ${showNpr ? 'chip--primary' : ''}`} onClick={() => setShowNpr(s => !s)} title="Show amounts in Nepali rupees">
                    {showNpr ? 'रू NPR' : '₹ INR'}
                </button>
            </div>

            {/* ── EXPENSES ── */}
            {tab === 'expenses' && (
                <section>
                    {data.expenses.length > 0 && (
                        <div className="filter-bar">
                            <div className="search">
                                <Search size={16} />
                                <input className="input" placeholder="Search expenses" value={query} onChange={e => setQuery(e.target.value)} />
                                {query && <button className="icon-btn" onClick={() => setQuery('')} aria-label="Clear"><X size={14} /></button>}
                            </div>
                            {presentCats.length > 1 && (
                                <div className="chip-scroll">
                                    <button className={`cat-chip ${catFilter === 'all' ? 'active' : ''}`} onClick={() => setCatFilter('all')}>All</button>
                                    {presentCats.map(c => (
                                        <button key={c.key} className={`cat-chip ${catFilter === c.key ? 'active' : ''}`} style={{ ['--cat' as string]: c.color }} onClick={() => setCatFilter(c.key)}>
                                            <c.Icon size={13} /> {c.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {data.expenses.length === 0 ? (
                        <div className="empty-cute">
                            <div className="emoji">🏔️</div>
                            <h3>No expenses yet</h3>
                            <p>Add the first one — taxis, momos, hotel, permits.<br />Pay in NPR? Pick NPR and it converts at the fixed 1.6 rate.</p>
                            <button className="btn btn-primary" style={{ marginTop: 'var(--space-4)' }} onClick={openAdd}><Plus size={18} /> Add expense</button>
                        </div>
                    ) : days.length === 0 ? (
                        <div className="empty-cute"><div className="emoji">🔍</div><h3>Nothing matches</h3></div>
                    ) : days.map(({ day, items, total }) => (
                        <div key={day} className="day-group">
                            <div className="day-head">
                                <span>{dayLabel(day)}</span>
                                {total > 0 && <span>{fmt(total)}</span>}
                            </div>
                            <div className="card list-card">
                                {items.map(e => {
                                    const Icon = catIcon(e.category);
                                    const mine = data.splitsByExpense.get(e.id)?.find(s => s.user_id === me)?.amount_owed || 0;
                                    const lent = e.paid_by === me ? Number(e.amount) - mine : 0;
                                    if (e.is_settlement) {
                                        const to = data.splitsByExpense.get(e.id)?.[0]?.user_id;
                                        return (
                                            <div key={e.id} className="exp-row exp-row--payment">
                                                <div className="exp-icon" style={{ ['--cat' as string]: 'var(--color-success)' }}><HandCoins size={18} /></div>
                                                <div className="exp-main">
                                                    <div className="exp-title">{nameOf(e.paid_by)} paid {to ? nameOf(to) : 'someone'}</div>
                                                    <div className="exp-sub">{e.settle_method ? e.settle_method.toUpperCase() : 'Payment'}{e.notes ? ` · ${e.notes}` : ''}{e.pending ? ' · waiting to sync' : ''}</div>
                                                </div>
                                                <div className="exp-amt">{fmt(Number(e.amount))}</div>
                                                <button className="icon-btn" onClick={() => setToDelete(e)} aria-label="Remove payment" title="Remove payment"><Undo2 size={15} /></button>
                                            </div>
                                        );
                                    }
                                    return (
                                        <div key={e.id} className="exp-row" onClick={() => (e.pending ? setToDelete(e) : openEdit(e))} role="button" tabIndex={0}
                                            onKeyDown={ev => { if (ev.key === 'Enter' && !e.pending) openEdit(e); }}>
                                            <div className="exp-icon" style={{ ['--cat' as string]: catColor(e.category) }}><Icon size={18} /></div>
                                            <div className="exp-main">
                                                <div className="exp-title">{e.description}</div>
                                                <div className="exp-sub">
                                                    {nameOf(e.paid_by)} paid
                                                    {e.currency && e.currency !== 'INR' && e.original_amount ? ` ${fmtCurrency(Number(e.original_amount), e.currency)}` : ''}
                                                    {e.pending && <span className="chip chip--warn">waiting to sync</span>}
                                                    {bundle.commentCounts[e.id] ? ` · 💬 ${bundle.commentCounts[e.id]}` : ''}
                                                    {e.notes && !e.pending ? ` · ${e.notes}` : ''}
                                                </div>
                                            </div>
                                            <div className="exp-right">
                                                <div className="exp-amt">{fmt(Number(e.amount))}</div>
                                                <div className={`exp-you ${lent > 0.004 ? 'pos' : mine > 0 && e.paid_by !== me ? 'neg' : ''}`}>
                                                    {lent > 0.004 ? `you lent ${fmt(lent)}` : mine > 0 && e.paid_by !== me ? `you owe ${fmt(mine)}` : mine === 0 && e.paid_by !== me ? 'not involved' : 'your own'}
                                                </div>
                                            </div>
                                            <div className="exp-actions" onClick={ev => ev.stopPropagation()}>
                                                {!e.pending && (
                                                    <button className="icon-btn" onClick={() => openComments(e)} aria-label="Comments" title="Comments">
                                                        <MessageCircle size={15} />{bundle.commentCounts[e.id] ? <span className="badge">{bundle.commentCounts[e.id]}</span> : null}
                                                    </button>
                                                )}
                                                {!e.pending && <button className="icon-btn hide-sm" onClick={() => openEdit(e)} aria-label="Edit" title="Edit"><Edit2 size={15} /></button>}
                                                <button className="icon-btn danger" onClick={() => setToDelete(e)} aria-label="Delete" title="Delete"><Trash2 size={15} /></button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </section>
            )}

            {/* ── BALANCES ── */}
            {tab === 'balances' && (
                <section className="stack">
                    <div className="card">
                        <h2 className="card-title">Suggested payments</h2>
                        <p className="card-sub">The fewest payments that square everyone up.</p>
                        {data.transfers.length === 0 ? (
                            <div className="all-square">🎉 Everyone is settled up.</div>
                        ) : data.transfers.map((t, i) => (
                            <div key={i} className="transfer">
                                <Avatar name={byId.get(t.from)?.full_name} id={t.from} size={32} />
                                <div className="transfer__text">
                                    <b>{nameOf(t.from)}</b> <span className="muted">{t.from === me ? 'pay' : 'pays'}</span> <b>{t.to === me ? 'you' : nameOf(t.to)}</b>
                                    <div className="transfer__amt">{fmt(t.amount)}</div>
                                </div>
                                <ArrowRight size={16} className="muted hide-sm" />
                                <Avatar name={byId.get(t.to)?.full_name} id={t.to} size={32} />
                                <button className="btn btn-secondary btn-sm" onClick={() => { setSettlePreset(t); setSettleOpen(true); }}>Record</button>
                            </div>
                        ))}
                    </div>

                    <div className="card">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <h2 className="card-title">Members</h2>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <button className="btn btn-secondary btn-sm" onClick={() => setMembersOpen(true)}>{isAdmin ? 'Manage' : 'View all'}</button>
                            </div>
                        </div>
                        <div className="member-list">
                            {members.map(m => {
                                const b = data.balances[m.id] || 0;
                                return (
                                    <div key={m.id} className="member-row">
                                        <Avatar name={m.full_name || m.email} id={m.id} size={36} />
                                        <div className="exp-main">
                                            <div className="exp-title">{m.full_name || m.email}{m.id === me ? ' (you)' : ''}</div>
                                            <div className="exp-sub">paid {fmt(data.stats[m.id]?.paid || 0)} · share {fmt(data.stats[m.id]?.share || 0)}</div>
                                        </div>
                                        <div className={`bal ${b > 0.004 ? 'pos' : b < -0.004 ? 'neg' : ''}`}>
                                            {Math.abs(b) < 0.005 ? 'settled' : `${b > 0 ? 'gets back' : 'owes'} ${fmt(Math.abs(b))}`}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {payments.length > 0 && (
                        <div className="card">
                            <h2 className="card-title">Payments recorded</h2>
                            {payments.map(p => {
                                const to = data.splitsByExpense.get(p.id)?.[0]?.user_id;
                                return (
                                    <div key={p.id} className="member-row">
                                        <div className="exp-icon" style={{ ['--cat' as string]: 'var(--color-success)' }}><HandCoins size={16} /></div>
                                        <div className="exp-main">
                                            <div className="exp-title">{nameOf(p.paid_by)} → {to ? nameOf(to) : '?'}</div>
                                            <div className="exp-sub">{dayLabel(expDay(p))}{p.settle_method ? ` · ${p.settle_method.toUpperCase()}` : ''}{p.notes ? ` · ${p.notes}` : ''}</div>
                                        </div>
                                        <div className="exp-amt">{fmt(Number(p.amount))}</div>
                                        <button className="icon-btn" onClick={() => setToDelete(p)} aria-label="Undo payment" title="Undo"><Undo2 size={15} /></button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            {/* ── INSIGHTS ── */}
            {tab === 'insights' && (
                <section className="stack">
                    {data.real.length === 0 ? (
                        <div className="empty-cute"><div className="emoji">📊</div><h3>No spending yet</h3><p>Charts show up once you add expenses.</p></div>
                    ) : (
                        <>
                            <div className="kpis">
                                <div className="card kpi"><div className="stat-label">Total spent</div><div className="stat-mid">{fmt(data.total)}</div></div>
                                <div className="card kpi"><div className="stat-label">Per person (avg)</div><div className="stat-mid">{fmt(data.total / Math.max(1, members.length))}</div></div>
                                <div className="card kpi"><div className="stat-label">Per day (avg)</div><div className="stat-mid">{fmt(data.total / Math.max(1, dayTotals.length))}</div></div>
                                <div className="card kpi"><div className="stat-label">Expenses</div><div className="stat-mid">{data.real.length}</div></div>
                            </div>

                            <div className="card">
                                <h2 className="card-title">By category</h2>
                                {catTotals.map(c => (
                                    <div key={c.key} className="bar-row">
                                        <div className="bar-row__label"><c.Icon size={14} style={{ color: c.color }} /> {c.label}</div>
                                        <div className="bar-track"><div className="bar-fill" style={{ width: `${(c.total / maxCat) * 100}%`, background: c.color }} /></div>
                                        <div className="bar-row__val">{fmt(c.total)} <span className="muted">{Math.round((c.total / data.total) * 100)}%</span></div>
                                    </div>
                                ))}
                            </div>

                            <div className="card">
                                <h2 className="card-title">Who spent what</h2>
                                <p className="card-sub">Share = what each person consumed. Paid = what they paid out of pocket.</p>
                                {members.map(m => {
                                    const s = data.stats[m.id] || { paid: 0, share: 0 };
                                    return (
                                        <div key={m.id} className="bar-row">
                                            <div className="bar-row__label"><Avatar name={m.full_name || m.email} id={m.id} size={20} /> {nameOf(m.id)}</div>
                                            <div className="bar-track"><div className="bar-fill" style={{ width: `${(s.share / Math.max(1, ...Object.values(data.stats).map(x => x.share))) * 100}%` }} /></div>
                                            <div className="bar-row__val">{fmt(s.share)} <span className="muted">paid {fmt(s.paid)}</span></div>
                                        </div>
                                    );
                                })}
                            </div>

                            {dayTotals.length > 1 && (
                                <div className="card">
                                    <h2 className="card-title">By day</h2>
                                    <div className="day-chart" role="img" aria-label="Spending per day">
                                        {dayTotals.map(d => (
                                            <div key={d.d} className="day-chart__col" title={`${dayLabel(d.d)}: ${fmt(d.total)}`}>
                                                <div className="day-chart__bar" style={{ height: `${Math.max(4, (d.total / maxDay) * 100)}%` }} />
                                                <div className="day-chart__lbl">{new Date(d.d + 'T00:00:00').getDate()}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="hint" style={{ textAlign: 'center' }}>Categories: {catTotals.map(c => catLabel(c.key)).join(' · ')}</div>
                        </>
                    )}
                </section>
            )}

            {/* Floating add button (phones) */}
            <button className="fab" onClick={openAdd} aria-label="Add expense"><Plus size={26} /></button>

            <ExpenseForm open={formOpen} onClose={() => setFormOpen(false)} groupId={group.id} members={members} meId={me}
                editing={editing} editingSplits={editing ? data.splitsByExpense.get(editing.id) || [] : []}
                onSaved={r => afterSave(r, editing ? 'Updated' : 'Added')}
                onDelete={() => { const e = editing; setFormOpen(false); if (e) setToDelete(e); }}
                onComments={() => { const e = editing; setFormOpen(false); if (e) openComments(e); }} />

            <SettleSheet open={settleOpen} onClose={() => setSettleOpen(false)} groupId={group.id} members={members} meId={me}
                preset={settlePreset} onSaved={q => afterSave(q ? 'queued' : 'saved', 'Payment recorded')} />

            <Sheet open={membersOpen} onClose={() => setMembersOpen(false)} title="Members"
                subtitle={`${members.length} ${members.length === 1 ? 'person' : 'people'} in ${group.name}`}>
                <div className="form-stack">
                    {isAdmin && (
                        <div className="member-actions">
                            <button className="btn btn-primary" onClick={() => { setMembersOpen(false); setAddMemberOpen(true); }}><UserPlus size={16} /> Add member</button>
                            <button className="btn btn-secondary" onClick={() => { setMembersOpen(false); invite(); }}><Link2 size={16} /> Invite link</button>
                        </div>
                    )}
                    {!isAdmin && <button className="btn btn-secondary" onClick={() => { setMembersOpen(false); invite(); }}><Link2 size={16} /> Share invite link</button>}
                    <div className="member-list">
                        {adminFirst.map(m => {
                            const b = data.balances[m.id] || 0;
                            const canRemove = isAdmin && m.id !== me;
                            const block = removeBlock(m);
                            return (
                                <div key={m.id} className="member-row">
                                    <Avatar name={m.full_name || m.email} id={m.id} size={38} />
                                    <div className="exp-main">
                                        <div className="exp-title">
                                            {m.full_name || m.email}{m.id === me ? ' (you)' : ''}
                                            {m.id === group.created_by && <span className="role-badge"><Crown size={11} /> Admin</span>}
                                        </div>
                                        <div className="exp-sub">
                                            {Math.abs(b) < 0.005 ? 'settled' : `${b > 0 ? 'gets back' : 'owes'} ${fmt(Math.abs(b))}`}
                                            {m.full_name && m.email ? ` · ${m.email}` : ''}
                                        </div>
                                    </div>
                                    {canRemove && (
                                        <button className="icon-btn icon-btn--danger" aria-label={`Remove ${m.full_name || m.email}`}
                                            onClick={() => block ? toast.error(block) : setToRemove(m)}><X size={18} /></button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    {!isAdmin && (
                        <button className="btn btn-secondary btn-danger-text" onClick={() => {
                            const me_ = members.find(m => m.id === me);
                            if (!me_) return;
                            const block = removeBlock(me_);
                            if (block) toast.error(block); else { setMembersOpen(false); setToRemove(me_); }
                        }}><LogOut size={16} /> Leave group</button>
                    )}
                    {isAdmin && <div className="hint">Only you (the admin) can add or remove people. Members with money still owed must settle up before they can be removed.</div>}
                </div>
            </Sheet>

            <Sheet open={addMemberOpen} onClose={() => setAddMemberOpen(false)} title="Add someone"
                subtitle="Search people who already have a FairShare account. Not signed up yet? Send them an invite link.">
                <div className="form-stack">
                    <input className="input" placeholder="Name or email" value={memberQuery} onChange={e => searchUsers(e.target.value)} autoFocus />
                    {memberResults.map(p => (
                        <button key={p.id} className="member-row member-row--btn" onClick={() => addMember(p)}>
                            <Avatar name={p.full_name || p.email} id={p.id} size={32} />
                            <div className="exp-main" style={{ textAlign: 'left' }}>
                                <div className="exp-title">{p.full_name || 'No name'}</div>
                                <div className="exp-sub">{p.email}</div>
                            </div>
                            <Plus size={18} />
                        </button>
                    ))}
                    {memberQuery.length >= 2 && memberResults.length === 0 && <div className="hint">No one found.</div>}
                    <button className="btn btn-secondary" onClick={() => { setAddMemberOpen(false); invite(); }}><Link2 size={16} /> Share an invite link instead</button>
                </div>
            </Sheet>

            <Sheet open={!!commentExpense} onClose={() => setCommentExpense(null)} title={commentExpense?.description || ''}
                subtitle={commentExpense ? `${fmt(Number(commentExpense.amount))} · comments` : ''}
                footer={
                    <form onSubmit={e => { e.preventDefault(); postComment(); }} style={{ display: 'flex', gap: 8 }}>
                        <input className="input" placeholder="Add a comment…" value={commentBody} onChange={e => setCommentBody(e.target.value)} style={{ flex: 1 }} />
                        <button type="submit" className="btn btn-primary" disabled={commentSubmitting || !commentBody.trim()}>Send</button>
                    </form>
                }>
                <div className="comments">
                    {commentsLoading ? <div className="hint">Loading…</div>
                        : comments.length === 0 ? <div className="hint" style={{ textAlign: 'center', padding: '24px 0' }}>💬 No comments yet.</div>
                        : comments.map(c => {
                            const mine = c.user_id === me;
                            return (
                                <div key={c.id} className={`bubble-wrap ${mine ? 'mine' : ''}`}>
                                    <div className="bubble-meta">{mine ? 'You' : first(c.profiles?.full_name)} · {new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
                                    <div className="bubble">{c.body}</div>
                                </div>
                            );
                        })}
                </div>
            </Sheet>
        </div>
    );
}
