import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Group, Expense, Profile } from '../types';
import { Plus, UserPlus, ArrowLeft, ArrowRight, Trash2, Edit2, Mail, MessageCircle, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { simplifyDebts, type SimplifiedDebt } from '../utils/simplify';
import { computeSplits, sumValues } from '../utils/splits';
import { logActivity } from '../lib/activity';
import { CATEGORIES, catIcon } from '../lib/categories';
import { money } from '../lib/format';
import type { SplitType } from '../types';
import { ConfirmModal } from '../components/ConfirmModal';

const todayStr = () => new Date().toISOString().slice(0, 10);

interface GroupMember extends Profile {
    // Joined table properties
}

interface Comment {
    id: string;
    user_id: string | null;
    body: string;
    created_at: string;
    profiles?: { full_name: string | null } | null;
}

export function GroupDetail() {
    const { groupId } = useParams<{ groupId: string }>();
    const { user } = useAuth();
    const toast = useToast();

    const [group, setGroup] = useState<Group | null>(null);
    const [members, setMembers] = useState<GroupMember[]>([]);
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [debts, setDebts] = useState<SimplifiedDebt[]>([]);
    const [loading, setLoading] = useState(true);

    // Modal states
    const [showAddMember, setShowAddMember] = useState(false);
    const [showAddExpense, setShowAddExpense] = useState(false);
    const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);

    // Form states
    const [newMemberEmail, setNewMemberEmail] = useState('');
    const [expenseAmount, setExpenseAmount] = useState('');
    const [expenseDesc, setExpenseDesc] = useState('');
    const [expensePaidBy, setExpensePaidBy] = useState<string>('');
    const [expenseCategory, setExpenseCategory] = useState('general');
    const [expenseDate, setExpenseDate] = useState(todayStr());
    const [expenseNotes, setExpenseNotes] = useState('');
    const [splitType, setSplitType] = useState<SplitType>('equal');
    // per-member value for exact (₹) / percent (%) / shares — keyed by member id
    const [splitValues, setSplitValues] = useState<Record<string, string>>({});
    const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [settlingTo, setSettlingTo] = useState<string | null>(null);
    const [notifying, setNotifying] = useState(false);
    const [settleDebt, setSettleDebt] = useState<SimplifiedDebt | null>(null);
    const [settleAmount, setSettleAmount] = useState('');
    const [settleMethod, setSettleMethod] = useState('upi');
    const [settleNote, setSettleNote] = useState('');

    // Comments (per-expense thread)
    const [commentExpense, setCommentExpense] = useState<Expense | null>(null);
    const [comments, setComments] = useState<Comment[]>([]);
    const [commentsLoading, setCommentsLoading] = useState(false);
    const [commentBody, setCommentBody] = useState('');
    const [commentSubmitting, setCommentSubmitting] = useState(false);
    const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});

    // Split Selection State
    const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(new Set());

    // Initialize selection when opening modal or members change
    useEffect(() => {
        if (showAddExpense && !editingExpenseId) {
            setSelectedMemberIds(new Set(members.map(m => m.id)));
        }
    }, [showAddExpense, members, editingExpenseId]);

    function toggleMemberSelection(memberId: string) {
        const newSet = new Set(selectedMemberIds);
        if (newSet.has(memberId)) {
            if (newSet.size > 1) newSet.delete(memberId);
        } else {
            newSet.add(memberId);
        }
        setSelectedMemberIds(newSet);
    }

    const [searchResults, setSearchResults] = useState<Profile[]>([]);

    async function searchUsers(query: string) {
        if (query.length < 2) {
            setSearchResults([]);
            return;
        }
        const { data } = await supabase
            .from('profiles')
            .select('*')
            .or(`email.ilike.%${query}%,full_name.ilike.%${query}%`)
            .limit(5);

        // Filter out existing members
        const existingIds = new Set(members.map(m => m.id));
        const filtered = (data || []).filter((u: Profile) => !existingIds.has(u.id));
        setSearchResults(filtered);
    }

    async function addMemberToGroup(userToAdd: Profile) {
        if (!groupId) return;
        try {
            const { error } = await supabase
                .from('group_members')
                .insert({ group_id: groupId, user_id: userToAdd.id });

            if (error) throw error;

            if (user) logActivity(groupId, user.id, 'member_added', `added ${userToAdd.full_name || userToAdd.email || 'a member'}`);
            setShowAddMember(false);
            setNewMemberEmail('');
            setSearchResults([]);
            fetchGroupDetails();
        } catch (error) {
            console.error('Error adding member', error);
            toast.error('Failed to add member.');
        }
    }

    useEffect(() => {
        if (groupId) {
            fetchGroupDetails();
        }
    }, [groupId]);

    async function fetchGroupDetails() {
        if (!groupId) return;
        try {
            // 1. Fetch Group
            const { data: groupData, error: groupError } = await supabase
                .from('groups')
                .select('*')
                .eq('id', groupId)
                .single();

            if (groupError) throw groupError;
            setGroup(groupData);

            // 2. Fetch Members
            const { data: memberData, error: memberError } = await supabase
                .from('group_members')
                .select('user_id, profiles:user_id (*)')
                .eq('group_id', groupId);

            if (memberError) throw memberError;
            const flatMembers = memberData.map((m: any) => m.profiles) as GroupMember[];
            setMembers(flatMembers);

            // 3. Fetch Expenses
            const { data: expenseData, error: expenseError } = await supabase
                .from('expenses')
                .select('*, profiles:paid_by (full_name)')
                .eq('group_id', groupId)
                .order('expense_date', { ascending: false, nullsFirst: false })
                .order('created_at', { ascending: false });

            if (expenseError) throw expenseError;
            setExpenses(expenseData || []);

            // 4. Fetch All Splits for this group (needed for simplification logic)
            // First get all expense IDs
            const expenseIds = expenseData?.map(e => e.id) || [];
            if (expenseIds.length > 0) {
                const { data: splitData, error: splitError } = await supabase
                    .from('expense_splits')
                    .select('*')
                    .in('expense_id', expenseIds);

                if (splitError) throw splitError;

                // Calculate Simplification
                const simplified = simplifyDebts(expenseData || [], splitData || [], flatMembers);
                setDebts(simplified);

                // Comment counts per expense (for the 💬 badge on each card)
                const { data: commentRows } = await supabase
                    .from('comments')
                    .select('expense_id')
                    .in('expense_id', expenseIds);
                const counts: Record<string, number> = {};
                (commentRows || []).forEach(c => { counts[c.expense_id] = (counts[c.expense_id] || 0) + 1; });
                setCommentCounts(counts);
            } else {
                setDebts([]);
                setCommentCounts({});
            }

        } catch (error) {
            console.error('Error fetching group details:', error);
        } finally {
            setLoading(false);
        }
    }

    async function confirmDeleteExpense() {
        if (!expenseToDelete) return;

        try {
            const { error } = await supabase
                .from('expenses')
                .delete()
                .eq('id', expenseToDelete.id);

            if (error) throw error;

            if (groupId && user) logActivity(groupId, user.id, 'expense_deleted', expenseToDelete.description, expenseToDelete.amount);
            setExpenseToDelete(null);
            fetchGroupDetails();
        } catch (error) {
            console.error('Error deleting expense:', error);
            toast.error('Failed to delete expense.');
        }
    }

    async function handleEditExpense(expense: Expense) {
        setEditingExpenseId(expense.id);
        setExpenseDesc(expense.description);
        setExpenseAmount(expense.amount.toString());
        setExpensePaidBy(expense.paid_by);
        setExpenseCategory(expense.category || 'general');
        setExpenseDate(expense.expense_date || (expense.created_at ? expense.created_at.slice(0, 10) : todayStr()));
        setExpenseNotes(expense.notes || '');

        // Load existing per-member amounts as EXACT values so editing preserves the
        // original split (whatever type it was originally entered as).
        const { data: splits } = await supabase.from('expense_splits').select('user_id, amount_owed').eq('expense_id', expense.id);
        if (splits && splits.length) {
            setSelectedMemberIds(new Set(splits.map(s => s.user_id)));
            setSplitType('exact');
            setSplitValues(Object.fromEntries(splits.map(s => [s.user_id, String(s.amount_owed)])));
        } else {
            setSelectedMemberIds(new Set(members.map(m => m.id)));
            setSplitType('equal');
            setSplitValues({});
        }

        setShowAddExpense(true);
    }

    async function handleAddExpense(e: React.FormEvent) {
        e.preventDefault();
        if (!user || !groupId || !expenseAmount || !expenseDesc) return;
        setSubmitting(true);

        const amount = parseFloat(expenseAmount);
        // Who actually paid — defaults to you, but can be any group member so
        // anyone can log an expense on someone else's behalf.
        const payer = expensePaidBy || user.id;

        // Validate the split BEFORE hitting the DB, so a bad split never half-saves.
        const participants = members.filter(m => selectedMemberIds.has(m.id));
        if (participants.length === 0) { toast.error('Pick at least one person to split with.'); setSubmitting(false); return; }
        const vals = participants.map(m => splitValues[m.id]);
        if (splitType === 'exact' && Math.abs(sumValues(vals) - amount) > 0.01) {
            toast.error(`Exact amounts must add up to ₹${amount.toFixed(2)} (currently ₹${sumValues(vals).toFixed(2)}).`); setSubmitting(false); return;
        }
        if (splitType === 'percent' && Math.abs(sumValues(vals) - 100) > 0.01) {
            toast.error(`Percentages must add up to 100% (currently ${sumValues(vals)}%).`); setSubmitting(false); return;
        }
        if (splitType === 'shares' && sumValues(vals) <= 0) {
            toast.error('Enter at least one share.'); setSubmitting(false); return;
        }

        try {
            let expenseId = editingExpenseId;
            const fields = {
                amount, description: expenseDesc, paid_by: payer,
                category: expenseCategory, expense_date: expenseDate || todayStr(), notes: expenseNotes || null,
            };

            if (editingExpenseId) {
                const { error: updateError } = await supabase.from('expenses').update(fields).eq('id', editingExpenseId);
                if (updateError) throw updateError;
                await supabase.from('expense_splits').delete().eq('expense_id', editingExpenseId);
            } else {
                const { data: expenseData, error: expenseError } = await supabase
                    .from('expenses').insert({ group_id: groupId, ...fields }).select().single();
                if (expenseError) throw expenseError;
                expenseId = expenseData.id;
            }

            if (!expenseId) throw new Error("No expense ID");

            // Compute per-person shares (paise-exact) for the chosen split type.
            const splitInputs = participants.map(m => ({
                userId: m.id,
                value: splitType === 'equal' ? undefined : (Number(splitValues[m.id]) || 0),
            }));
            const splitsArray = computeSplits(amount, splitType, splitInputs).map(s => ({
                expense_id: expenseId!,
                user_id: s.user_id,
                amount_owed: s.amount_owed,
            }));

            const { error: splitError } = await supabase
                .from('expense_splits')
                .insert(splitsArray);

            if (splitError) {
                // Roll back an orphan expense so balances don't silently skew
                // (a new expense with no splits credits the payer with no debits).
                if (!editingExpenseId && expenseId) {
                    await supabase.from('expenses').delete().eq('id', expenseId);
                }
                throw splitError;
            }

            const wasEditing = !!editingExpenseId;
            logActivity(groupId, user.id, editingExpenseId ? 'expense_edited' : 'expense_added', expenseDesc, amount);

            setExpenseAmount('');
            setExpenseDesc('');
            setEditingExpenseId(null);
            setShowAddExpense(false);
            toast.success(wasEditing ? 'Expense updated.' : `Added “${expenseDesc}” · ₹${amount.toFixed(2)}`);
            fetchGroupDetails();

        } catch (error) {
            console.error('Error saving expense:', error);
            toast.error('Failed to save expense.');
        } finally {
            setSubmitting(false);
        }
    }

    // Record that YOU paid off a debt (cash/UPI outside the app). Modelled as a
    // settlement expense: you (debtor) "pay" the amount, split fully onto the
    // creditor — which cancels the debt in the balance math. RLS only lets the
    // debtor (paid_by = you) record it.
    async function recordSettlement(debt: SimplifiedDebt, amount: number, method: string, note: string) {
        if (!user || !groupId || debt.fromUser.id !== user.id) return;
        if (!(amount > 0) || amount - debt.amount > 0.01) { toast.error(`Enter an amount up to ₹${debt.amount.toFixed(2)}.`); return; }
        setSettlingTo(debt.toUser.id);
        try {
            const methodLabel = method === 'upi' ? 'UPI' : method === 'bank' ? 'bank transfer' : 'cash';
            const { data: exp, error: expErr } = await supabase
                .from('expenses')
                .insert({
                    group_id: groupId,
                    paid_by: user.id,
                    amount,
                    description: `Settlement to ${debt.toUser.full_name || 'member'}`,
                    is_settlement: true,
                    settle_method: method,
                    notes: note || null,
                })
                .select()
                .single();
            if (expErr) throw expErr;

            const { error: splitErr } = await supabase
                .from('expense_splits')
                .insert({ expense_id: exp.id, user_id: debt.toUser.id, amount_owed: amount });
            if (splitErr) {
                await supabase.from('expenses').delete().eq('id', exp.id);
                throw splitErr;
            }
            logActivity(groupId, user.id, 'settled', `paid ${debt.toUser.full_name || 'member'} by ${methodLabel}`, amount);
            setSettleDebt(null);
            toast.success(`Settled ₹${amount.toFixed(2)} with ${debt.toUser.full_name || 'member'} 🎉`);
            fetchGroupDetails();
        } catch (error) {
            console.error('Error recording settlement:', error);
            toast.error('Failed to record settlement.');
        } finally {
            setSettlingTo(null);
        }
    }

    // ── Comments ────────────────────────────────────────────────────────────
    async function openComments(expense: Expense) {
        setCommentExpense(expense);
        setComments([]);
        setCommentBody('');
        setCommentsLoading(true);
        try {
            const { data } = await supabase
                .from('comments')
                .select('id, user_id, body, created_at, profiles:user_id(full_name)')
                .eq('expense_id', expense.id)
                .order('created_at', { ascending: true });
            setComments((data || []) as unknown as Comment[]);
        } catch (e) {
            console.error('Error loading comments:', e);
        } finally {
            setCommentsLoading(false);
        }
    }

    async function postComment() {
        const body = commentBody.trim();
        if (!body || !commentExpense || !user || !groupId) return;
        setCommentSubmitting(true);
        try {
            const { data, error } = await supabase
                .from('comments')
                .insert({ expense_id: commentExpense.id, group_id: groupId, user_id: user.id, body })
                .select('id, user_id, body, created_at, profiles:user_id(full_name)')
                .single();
            if (error) throw error;
            setComments(prev => [...prev, data as unknown as Comment]);
            setCommentCounts(prev => ({ ...prev, [commentExpense.id]: (prev[commentExpense.id] || 0) + 1 }));
            setCommentBody('');
            logActivity(groupId, user.id, 'comment_added', commentExpense.description);
        } catch (e) {
            console.error('Error posting comment:', e);
            toast.error('Failed to post comment.');
        } finally {
            setCommentSubmitting(false);
        }
    }

    // Email the other members a friendly "new expenses — please review" nudge
    // (not a payment demand). Server verifies membership + sends via Resend.
    async function notifyMembers() {
        if (!groupId) return;
        const others = members.filter(m => m.id !== user?.id);
        if (others.length === 0) { toast.error('Add some friends to the group first!'); return; }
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
            if (out.sent > 0) {
                toast.success(`📧 Emailed ${out.sent} ${out.sent === 1 ? 'friend' : 'friends'} to review the expenses!`);
            } else {
                toast.error('No emails went out — members may not have a reachable email yet.');
            }
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not send emails.');
        } finally {
            setNotifying(false);
        }
    }

    if (loading) return (
        <div className="animate-fade-in">
            <div className="skeleton" style={{ height: 22, width: 90, marginBottom: 'var(--space-4)' }} />
            <div className="skeleton" style={{ height: 40, width: '60%', maxWidth: 320, marginBottom: 'var(--space-6)' }} />
            <div className="skeleton" style={{ height: 200 }} />
        </div>
    );
    if (!group) return (
        <div className="empty-cute animate-fade-in">
            <div className="emoji">🕵️</div>
            <h3>Group not found</h3>
            <p>It may have been deleted, or you're not a member.</p>
            <Link to="/groups" className="btn btn-secondary" style={{ marginTop: 'var(--space-4)' }}><ArrowLeft size={16} /> Back to groups</Link>
        </div>
    );

    const visibleExpenses = expenses.filter(e => !e.is_settlement);

    return (
        <div>
            <ConfirmModal
                isOpen={!!expenseToDelete}
                title="Delete Expense"
                message="Are you sure you want to delete this expense? This action cannot be undone."
                onConfirm={confirmDeleteExpense}
                onCancel={() => setExpenseToDelete(null)}
            />

            {/* Settle-up modal — method + partial amount + note */}
            {settleDebt && (
                <div onClick={() => setSettleDebt(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 'var(--space-4)' }}>
                    <div className="card animate-scale-in" onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 400 }}>
                        <h3 style={{ marginBottom: 'var(--space-1)' }}>Settle up</h3>
                        <p style={{ fontSize: '0.9rem', color: 'var(--color-text-muted)', marginBottom: 'var(--space-4)' }}>
                            Record that you paid <b>{settleDebt.toUser.full_name || 'member'}</b>. You owe {money(settleDebt.amount)}.
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                            <div>
                                <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Amount</label>
                                <input type="number" className="input" step="0.01" min="0" max={settleDebt.amount} value={settleAmount} onChange={e => setSettleAmount(e.target.value)} />
                                {Number(settleAmount) < settleDebt.amount - 0.01 && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: 4 }}>Partial — {money(settleDebt.amount - Number(settleAmount))} will remain.</div>}
                            </div>
                            <div>
                                <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Method</label>
                                <div style={{ display: 'flex', gap: 4, background: 'var(--color-surface-hover)', borderRadius: 'var(--radius-md)', padding: 4 }}>
                                    {[['upi', 'UPI'], ['cash', 'Cash'], ['bank', 'Bank']].map(([m, label]) => (
                                        <button key={m} type="button" onClick={() => setSettleMethod(m)}
                                            style={{ flex: 1, padding: '7px 4px', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', fontWeight: settleMethod === m ? 600 : 500, background: settleMethod === m ? 'var(--color-surface)' : 'transparent', color: settleMethod === m ? 'var(--color-primary)' : 'var(--color-text-muted)', boxShadow: settleMethod === m ? 'var(--shadow-sm)' : 'none' }}>{label}</button>
                                    ))}
                                </div>
                            </div>
                            <div>
                                <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Note <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>(optional)</span></label>
                                <input type="text" className="input" placeholder="e.g. UPI ref 4471" value={settleNote} onChange={e => setSettleNote(e.target.value)} />
                            </div>
                            <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-1)' }}>
                                <button className="btn btn-primary" disabled={settlingTo === settleDebt.toUser.id} onClick={() => recordSettlement(settleDebt, Number(settleAmount), settleMethod, settleNote)}>
                                    {settlingTo === settleDebt.toUser.id ? 'Recording…' : 'Record payment'}
                                </button>
                                <button className="btn btn-secondary" onClick={() => setSettleDebt(null)}>Cancel</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Comment thread modal */}
            {commentExpense && (
                <div onClick={() => setCommentExpense(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 'var(--space-4)' }}>
                    <div className="card animate-scale-in" onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 440, display: 'flex', flexDirection: 'column', maxHeight: '80vh' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-2)', marginBottom: 'var(--space-3)' }}>
                            <div style={{ minWidth: 0 }}>
                                <h3 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{commentExpense.description}</h3>
                                <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>{money(commentExpense.amount)} · comments</p>
                            </div>
                            <button onClick={() => setCommentExpense(null)} style={{ color: 'var(--color-text-muted)', padding: 4 }} title="Close"><X size={18} /></button>
                        </div>

                        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', minHeight: 60, marginBottom: 'var(--space-3)' }}>
                            {commentsLoading ? (
                                <div style={{ fontSize: '0.9rem', color: 'var(--color-text-muted)' }}>Loading…</div>
                            ) : comments.length === 0 ? (
                                <div style={{ fontSize: '0.9rem', color: 'var(--color-text-muted)', textAlign: 'center', padding: 'var(--space-6) 0' }}>💬 No comments yet — start the thread.</div>
                            ) : comments.map(c => {
                                const mine = c.user_id === user?.id;
                                return (
                                    <div key={c.id} style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                                        <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginBottom: 2 }}>
                                            {mine ? 'You' : (c.profiles?.full_name || 'Member')} · {new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                        </div>
                                        <div style={{ background: mine ? 'var(--color-primary)' : 'var(--color-surface-hover)', color: mine ? '#fff' : 'var(--color-text-main)', padding: '8px 12px', borderRadius: 'var(--radius-md)', fontSize: '0.9rem', maxWidth: '85%', wordBreak: 'break-word' }}>
                                            {c.body}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <form onSubmit={e => { e.preventDefault(); postComment(); }} style={{ display: 'flex', gap: 'var(--space-2)' }}>
                            <input type="text" className="input" placeholder="Add a comment…" value={commentBody} onChange={e => setCommentBody(e.target.value)} autoFocus style={{ flex: 1 }} />
                            <button type="submit" className="btn btn-primary" disabled={commentSubmitting || !commentBody.trim()}>{commentSubmitting ? '…' : 'Send'}</button>
                        </form>
                    </div>
                </div>
            )}

            <Link to="/groups" style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)', color: 'var(--color-text-muted)', marginBottom: 'var(--space-4)' }}>
                <ArrowLeft size={16} /> Back to Groups
            </Link>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-6)', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
                <h1 className="text-title" style={{ marginRight: 'auto' }}>{group.name}</h1>
                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                    <button className="btn btn-secondary" onClick={notifyMembers} disabled={notifying} title="Email friends to review the expenses">
                        <Mail size={18} />
                        {notifying ? 'Sending…' : 'Email group'}
                    </button>
                    {group.created_by === user?.id && (
                        <button className="btn btn-secondary" onClick={() => setShowAddMember(true)}>
                            <UserPlus size={18} />
                            Add member
                        </button>
                    )}
                    <button className="btn btn-primary" onClick={() => {
                        setEditingExpenseId(null);
                        setExpenseAmount('');
                        setExpenseDesc('');
                        setExpensePaidBy(user?.id || '');
                        setExpenseCategory('general');
                        setExpenseDate(todayStr());
                        setExpenseNotes('');
                        setSplitType('equal');
                        setSplitValues({});
                        setShowAddExpense(true);
                    }}>
                        <Plus size={18} />
                        Add expense
                    </button>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 'var(--space-6)' }}>
                {/* Left Column: Expenses */}
                <div>
                    <h2 className="text-title" style={{ fontSize: '1.25rem', marginBottom: 'var(--space-4)' }}>Expenses</h2>

                    {showAddExpense && (
                        <div className="card animate-fade-in" style={{ marginBottom: 'var(--space-4)' }}>
                            <h3 style={{ marginBottom: 'var(--space-4)' }}>{editingExpenseId ? 'Edit Expense' : 'Add New Expense'}</h3>
                            <form onSubmit={handleAddExpense} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                                <div>
                                    <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Description</label>
                                    <input type="text" className="input" placeholder="e.g. Dinner at Mario's" value={expenseDesc} onChange={e => setExpenseDesc(e.target.value)} autoFocus required />
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Amount</label>
                                        <input type="number" className="input" placeholder="0.00" step="0.01" min="0" value={expenseAmount} onChange={e => setExpenseAmount(e.target.value)} required />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Date</label>
                                        <input type="date" className="input" value={expenseDate} onChange={e => setExpenseDate(e.target.value)} />
                                    </div>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Paid by</label>
                                        <select className="input" value={expensePaidBy} onChange={e => setExpensePaidBy(e.target.value)}>
                                            {members.map(m => (
                                                <option key={m.id} value={m.id}>
                                                    {m.id === user?.id ? `${m.full_name || m.email} (You)` : (m.full_name || m.email)}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Category</label>
                                        <select className="input" value={expenseCategory} onChange={e => setExpenseCategory(e.target.value)}>
                                            {CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                                        </select>
                                    </div>
                                </div>

                                <div>
                                    <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Split</label>
                                    {/* split-type selector */}
                                    <div style={{ display: 'flex', gap: 4, background: 'var(--color-surface-hover)', borderRadius: 'var(--radius-md)', padding: 4, marginBottom: 'var(--space-2)' }}>
                                        {([['equal', 'Equally'], ['exact', 'Exact ₹'], ['percent', '%'], ['shares', 'Shares']] as [SplitType, string][]).map(([t, label]) => (
                                            <button key={t} type="button"
                                                onClick={() => setSplitType(t)}
                                                style={{
                                                    flex: 1, padding: '6px 4px', fontSize: '0.8rem', borderRadius: 'var(--radius-sm)',
                                                    fontWeight: splitType === t ? 600 : 500,
                                                    background: splitType === t ? 'var(--color-surface)' : 'transparent',
                                                    color: splitType === t ? 'var(--color-primary)' : 'var(--color-text-muted)',
                                                    boxShadow: splitType === t ? 'var(--shadow-sm)' : 'none',
                                                }}>{label}</button>
                                        ))}
                                    </div>
                                    <div style={{ maxHeight: 170, overflowY: 'auto', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', padding: 'var(--space-2)', display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                                        <div style={{ fontSize: '0.8rem', color: 'var(--color-primary)', cursor: 'pointer', marginBottom: 'var(--space-1)' }} onClick={() => setSelectedMemberIds(new Set(members.map(m => m.id)))}>Select all</div>
                                        {members.map(m => {
                                            const on = selectedMemberIds.has(m.id);
                                            return (
                                                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: '0.9rem' }}>
                                                    <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', cursor: 'pointer', flex: 1, minWidth: 0 }}>
                                                        <input type="checkbox" checked={on} onChange={() => toggleMemberSelection(m.id)} style={{ accentColor: 'var(--color-primary)' }} />
                                                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.id === user?.id ? 'You' : (m.full_name || m.email)}</span>
                                                    </label>
                                                    {on && splitType !== 'equal' && (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                                            {splitType === 'exact' && <span style={{ color: 'var(--color-text-muted)' }}>₹</span>}
                                                            <input type="number" step={splitType === 'shares' ? '1' : '0.01'} min="0"
                                                                value={splitValues[m.id] ?? ''} onChange={e => setSplitValues(s => ({ ...s, [m.id]: e.target.value }))}
                                                                placeholder={splitType === 'shares' ? '1' : '0'}
                                                                style={{ width: 70, padding: '5px 8px', textAlign: 'right', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', color: 'var(--color-text-main)' }} />
                                                            {splitType === 'percent' && <span style={{ color: 'var(--color-text-muted)' }}>%</span>}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                    {/* live summary / validation */}
                                    {(() => {
                                        const amt = parseFloat(expenseAmount || '0');
                                        const sel = members.filter(m => selectedMemberIds.has(m.id));
                                        const sum = sumValues(sel.map(m => splitValues[m.id]));
                                        if (splitType === 'equal') return <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: 6 }}>Split equally between {sel.length} — ₹{(amt / (sel.length || 1)).toFixed(2)} each</div>;
                                        const target = splitType === 'exact' ? amt : splitType === 'percent' ? 100 : sum;
                                        const ok = splitType === 'shares' ? sum > 0 : Math.abs(sum - target) < 0.01;
                                        const fmt = (v: number) => splitType === 'percent' ? `${(+v.toFixed(2))}%` : `₹${v.toFixed(2)}`;
                                        return <div style={{ fontSize: '0.8rem', marginTop: 6, color: ok ? 'var(--color-accent)' : 'var(--color-danger)' }}>
                                            {splitType === 'shares' ? `${sum} shares total` : `${fmt(sum)} of ${fmt(target)}`}
                                            {ok ? ' ✓' : (splitType !== 'shares' ? ` — ${fmt(Math.abs(sum - target))} ${sum > target ? 'over' : 'left'}` : '')}
                                        </div>;
                                    })()}
                                </div>

                                <div>
                                    <label style={{ display: 'block', marginBottom: 'var(--space-1)' }}>Notes <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>(optional)</span></label>
                                    <input type="text" className="input" placeholder="Anything to remember…" value={expenseNotes} onChange={e => setExpenseNotes(e.target.value)} />
                                </div>
                                <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
                                    <button type="submit" className="btn btn-primary" disabled={submitting}>Save</button>
                                    <button type="button" className="btn btn-secondary" onClick={() => { setShowAddExpense(false); setEditingExpenseId(null); setExpenseAmount(''); setExpenseDesc(''); }}>Cancel</button>
                                </div>
                            </form>
                        </div>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                        {visibleExpenses.map(expense => (
                            <div key={expense.id} className="card" style={{ padding: 'var(--space-4)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)', minWidth: 0 }}>
                                    <div style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 'var(--radius-md)', background: 'var(--color-primary-light)', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        {(() => { const Icon = catIcon(expense.category); return <Icon size={20} />; })()}
                                    </div>
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{expense.description}</div>
                                        <div style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
                                            Paid by <span style={{ color: 'var(--color-text-main)' }}>{(expense as any).profiles?.full_name || 'Unknown'}</span>
                                        </div>
                                        {expense.notes && <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>“{expense.notes}”</div>}
                                    </div>
                                </div>
                                <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 'var(--space-1)', flexShrink: 0 }}>
                                    <div style={{ fontWeight: 700, fontSize: '1.25rem' }}>{money(expense.amount)}</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                                        {new Date((expense.expense_date || expense.created_at) + (expense.expense_date ? 'T00:00:00' : '')).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                    </div>

                                    {members.some(m => m.id === user?.id) && (
                                        <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-1)', alignItems: 'center' }}>
                                            <button
                                                onClick={() => openComments(expense)}
                                                style={{ color: 'var(--color-text-muted)', padding: '4px', display: 'flex', alignItems: 'center', gap: 2 }}
                                                title="Comments"
                                            >
                                                <MessageCircle size={14} />
                                                {commentCounts[expense.id] ? <span style={{ fontSize: '0.7rem' }}>{commentCounts[expense.id]}</span> : null}
                                            </button>
                                            <button
                                                onClick={() => handleEditExpense(expense)}
                                                style={{ color: 'var(--color-text-muted)', padding: '4px' }}
                                                title="Edit"
                                            >
                                                <Edit2 size={14} />
                                            </button>
                                            <button
                                                onClick={() => setExpenseToDelete(expense)}
                                                style={{ color: 'var(--color-danger)', padding: '4px' }}
                                                title="Delete"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                        {visibleExpenses.length === 0 && !showAddExpense && (
                            <div style={{ textAlign: 'center', padding: 'var(--space-8)', color: 'var(--color-text-muted)', border: '1px dashed var(--color-border)', borderRadius: 'var(--radius-lg)' }}>
                                <div style={{ fontSize: '2rem' }}>🍕</div>
                                No expenses yet — add the first one!
                            </div>
                        )}
                    </div>
                </div>

                {/* Right Column (Becomes Below on Mobile): Members & Suggested Settlements */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>

                    {/* Suggested Settlements Block */}
                    <div className="card" style={{ border: '2px solid var(--color-primary-light)' }}>
                        <h2 className="text-title" style={{ fontSize: '1.1rem', marginBottom: 'var(--space-4)', color: 'var(--color-primary)' }}>Suggested Settlements</h2>

                        {debts.length === 0 ? (
                            <div style={{ fontSize: '0.9rem', color: 'var(--color-text-muted)' }}>🎉 All settled up — everyone's square!</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                                {debts.map((debt, i) => {
                                    const isMyDebt = debt.fromUser.id === user?.id;
                                    const iAmOwed = debt.toUser.id === user?.id;
                                    return (
                                        <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-2)', fontSize: '0.9rem', flexWrap: 'wrap' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                                                <div style={{ fontWeight: 600 }}>{isMyDebt ? 'You' : (debt.fromUser.full_name || 'Unknown')}</div>
                                                <div style={{ color: 'var(--color-text-muted)' }}>{isMyDebt ? 'pay' : 'pays'}</div>
                                                <div style={{ fontWeight: 600 }}>{iAmOwed ? 'you' : (debt.toUser.full_name || 'Unknown')}</div>
                                                <ArrowRight size={16} color="var(--color-primary)" />
                                                <div style={{ fontWeight: 700, color: 'var(--color-text-main)' }}>{money(debt.amount)}</div>
                                            </div>
                                            {isMyDebt && (
                                                <button
                                                    className="btn btn-secondary"
                                                    style={{ padding: '4px 12px', fontSize: '0.8rem' }}
                                                    disabled={settlingTo === debt.toUser.id}
                                                    onClick={() => { setSettleDebt(debt); setSettleAmount(debt.amount.toFixed(2)); setSettleMethod('upi'); setSettleNote(''); }}
                                                >
                                                    {settlingTo === debt.toUser.id ? 'Settling…' : 'Settle up'}
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Members Block */}
                    <div className="card">
                        <h2 className="text-title" style={{ fontSize: '1.1rem', marginBottom: 'var(--space-4)' }}>Members ({members.length})</h2>

                        {showAddMember && (
                            <div style={{ marginBottom: 'var(--space-4)', position: 'relative' }}>
                                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                                    <input
                                        type="text"
                                        className="input"
                                        placeholder="Search name or email..."
                                        value={newMemberEmail}
                                        onChange={e => {
                                            setNewMemberEmail(e.target.value);
                                            searchUsers(e.target.value);
                                        }}
                                        autoFocus
                                    />
                                    <button type="button" className="btn btn-secondary" onClick={() => { setShowAddMember(false); setSearchResults([]); setNewMemberEmail(''); }}>Cancel</button>
                                </div>

                                {searchResults.length > 0 && (
                                    <div className="card" style={{
                                        position: 'absolute',
                                        top: '100%',
                                        left: 0,
                                        right: 0,
                                        zIndex: 50,
                                        marginTop: 'var(--space-2)',
                                        maxHeight: '200px',
                                        overflowY: 'auto',
                                        boxShadow: 'var(--shadow-lg)',
                                        border: '1px solid var(--color-border)',
                                        backgroundColor: 'var(--color-surface-hover)',
                                        padding: 0
                                    }}>
                                        {searchResults.map(user => (
                                            <div
                                                key={user.id}
                                                onClick={() => addMemberToGroup(user)}
                                                style={{
                                                    padding: 'var(--space-3)',
                                                    cursor: 'pointer',
                                                    borderBottom: '1px solid var(--color-border)',
                                                    display: 'flex', alignItems: 'center', gap: 'var(--space-2)'
                                                }}
                                                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)'}
                                                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                                            >
                                                <div style={{ width: 24, height: 24, borderRadius: 'var(--radius-full)', background: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: '0.7rem' }}>
                                                    {user.full_name?.charAt(0) || user.email?.charAt(0) || '?'}
                                                </div>
                                                <div>
                                                    <div style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--color-text-main)' }}>{user.full_name}</div>
                                                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{user.email}</div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                            {members.map(member => (
                                <li key={member.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                    <div style={{ width: 32, height: 32, borderRadius: 'var(--radius-full)', background: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: '0.8rem' }}>
                                        {member.full_name?.charAt(0) || member.email?.charAt(0) || '?'}
                                    </div>
                                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>{member.full_name || 'No Name'}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{member.email}</div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
}
