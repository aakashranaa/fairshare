import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Check, MessageCircle, Trash2 } from 'lucide-react';
import type { Profile, SplitType } from '../types';
import { Sheet } from './Sheet';
import { Avatar } from './Avatar';
import { CATEGORIES, guessCategory } from '../lib/categories';
import { computeSplits, sumValues } from '../utils/splits';
import { CURRENCIES, currencyInfo, fmtCurrency, loadCurrencyPref, saveCurrencyPref, toInr } from '../lib/currency';
import { money } from '../lib/format';
import { hasCurrencyColumns } from '../lib/features';
import { newId, saveExpense, type ExpenseRow, type SaveResult, type SplitRow } from '../lib/groupData';
import { useToast } from '../context/ToastContext';

const todayStr = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

interface Props {
    open: boolean;
    onClose: () => void;
    groupId: string;
    members: Profile[];
    meId: string;
    editing: ExpenseRow | null;
    editingSplits: SplitRow[];
    onSaved: (result: SaveResult) => void;
    onDelete?: () => void;
    onComments?: () => void;
}

const nameOf = (m: Profile, meId: string) => (m.id === meId ? 'You' : (m.full_name || m.email || 'Member').split(' ')[0]);

export function ExpenseForm({ open, onClose, groupId, members, meId, editing, editingSplits, onSaved, onDelete, onComments }: Props) {
    const toast = useToast();
    const amountRef = useRef<HTMLInputElement>(null);

    const [amount, setAmount] = useState('');
    const [desc, setDesc] = useState('');
    const [category, setCategory] = useState('general');
    const [catTouched, setCatTouched] = useState(false);
    const [paidBy, setPaidBy] = useState(meId);
    const [date, setDate] = useState(todayStr());
    const [notes, setNotes] = useState('');
    const [splitType, setSplitType] = useState<SplitType>('equal');
    const [values, setValues] = useState<Record<string, string>>({});
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [cur, setCur] = useState(loadCurrencyPref(groupId));
    const [showMore, setShowMore] = useState(false);
    const [saving, setSaving] = useState(false);

    // Reset the form every time the sheet opens.
    useEffect(() => {
        if (!open) return;
        if (editing) {
            const code = editing.currency && editing.original_amount ? editing.currency : 'INR';
            const perInr = code === 'INR' ? 1 : Number(editing.fx_rate) || currencyInfo(code).perInr;
            setCur({ code, perInr });
            setAmount(String(code === 'INR' ? editing.amount : editing.original_amount));
            setDesc(editing.description);
            setCategory(editing.category || 'general');
            setCatTouched(true);
            setPaidBy(editing.paid_by);
            setDate(editing.expense_date || editing.created_at.slice(0, 10));
            setNotes(editing.notes || '');
            if (editingSplits.length) {
                setSelected(new Set(editingSplits.map(s => s.user_id)));
                const amounts = editingSplits.map(s => s.amount_owed);
                const allEqual = amounts.every(a => Math.abs(a - amounts[0]) <= 0.01);
                setSplitType(allEqual ? 'equal' : 'exact');
                setValues(Object.fromEntries(editingSplits.map(s => [s.user_id, String(Math.round(s.amount_owed * perInr * 100) / 100)])));
            } else {
                setSelected(new Set(members.map(m => m.id)));
                setSplitType('equal');
                setValues({});
            }
        } else {
            setCur(loadCurrencyPref(groupId));
            setAmount(''); setDesc(''); setCategory('general'); setCatTouched(false);
            setPaidBy(meId); setDate(todayStr()); setNotes('');
            setSplitType('equal'); setValues({});
            setSelected(new Set(members.map(m => m.id)));
        }
        setShowMore(false);
        setTimeout(() => amountRef.current?.focus(), 60);
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const info = currencyInfo(cur.code);
    const entered = parseFloat(amount) || 0;
    const amountInr = cur.code === 'INR' ? Math.round(entered * 100) / 100 : toInr(entered, cur.perInr);
    const participants = members.filter(m => selected.has(m.id));

    const splitSummary = useMemo(() => {
        const sum = sumValues(participants.map(m => values[m.id]));
        if (splitType === 'equal') {
            const each = participants.length ? entered / participants.length : 0;
            return { ok: participants.length > 0, text: `${fmtCurrency(each, cur.code)} each · ${participants.length} ${participants.length === 1 ? 'person' : 'people'}` };
        }
        if (splitType === 'shares') return { ok: sum > 0, text: `${sum} shares total` };
        const target = splitType === 'exact' ? entered : 100;
        const fmt = (v: number) => (splitType === 'percent' ? `${+v.toFixed(2)}%` : fmtCurrency(v, cur.code));
        const diff = Math.abs(sum - target);
        const ok = diff < 0.01;
        return { ok, text: ok ? `${fmt(sum)} of ${fmt(target)} ✓` : `${fmt(sum)} of ${fmt(target)} — ${fmt(diff)} ${sum > target ? 'over' : 'left'}` };
    }, [participants, values, splitType, entered, cur.code]);

    function toggle(id: string) {
        const next = new Set(selected);
        if (next.has(id)) { if (next.size > 1) next.delete(id); } else next.add(id);
        setSelected(next);
    }

    function onDesc(v: string) {
        setDesc(v);
        if (!catTouched) {
            const g = guessCategory(v);
            setCategory(g || 'general');
        }
    }

    function pickCurrency(code: string) {
        const next = { code, perInr: currencyInfo(code).perInr };
        setCur(next);
        saveCurrencyPref(groupId, next);
    }

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!(entered > 0)) { toast.error('Enter an amount.'); return; }
        if (!desc.trim()) { toast.error('Add a short description.'); return; }
        if (!(cur.perInr > 0)) { toast.error('Exchange rate must be above 0.'); return; }
        if (!participants.length) { toast.error('Pick at least one person to split with.'); return; }
        if (!splitSummary.ok) { toast.error(splitType === 'shares' ? 'Enter at least one share.' : `Split doesn't add up: ${splitSummary.text}`); return; }

        // Shares are computed in INR paise so they always add up to the INR total.
        const inputs = participants.map(m => {
            const raw = Number(values[m.id]) || 0;
            return { userId: m.id, value: splitType === 'equal' ? undefined : splitType === 'exact' ? (cur.code === 'INR' ? raw : raw / cur.perInr) : raw };
        });
        const splits = computeSplits(amountInr, splitType, inputs);

        const foreign = cur.code !== 'INR';
        const withCols = foreign && await hasCurrencyColumns();
        const fields: Record<string, unknown> = {
            amount: amountInr,
            description: desc.trim(),
            paid_by: paidBy,
            category,
            expense_date: date || todayStr(),
            notes: notes.trim() || null,
        };
        if (withCols) {
            fields.currency = cur.code;
            fields.original_amount = entered;
            fields.fx_rate = cur.perInr;
        } else if (await hasCurrencyColumns()) {
            fields.currency = 'INR'; fields.original_amount = null; fields.fx_rate = null;
        } else if (foreign) {
            // Database not migrated yet: keep the original amount visible in the notes.
            const tag = `Paid ${fmtCurrency(entered, cur.code)} (1 ₹ = ${cur.perInr} ${cur.code})`;
            fields.notes = notes.trim() ? `${tag} · ${notes.trim()}` : tag;
        }

        setSaving(true);
        try {
            const result = await saveExpense({
                id: editing?.id || newId(),
                group_id: groupId,
                fields,
                splits,
                actorId: meId,
                activity: editing ? 'expense_edited' : 'expense_added',
                summary: desc.trim(),
            }, !editing);
            onSaved(result);
            onClose();
        } catch (err) {
            console.error('Error saving expense', err);
            toast.error(editing ? "Couldn't update — check your connection and try again." : "Couldn't save the expense.");
        } finally {
            setSaving(false);
        }
    }

    return (
        <Sheet open={open} onClose={onClose} title={editing ? 'Edit expense' : 'Add expense'}
            footer={
                <div style={{ display: 'flex', gap: 8 }}>
                    {editing && onComments && <button type="button" className="btn btn-secondary" onClick={onComments} aria-label="Comments"><MessageCircle size={17} /></button>}
                    {editing && onDelete && <button type="button" className="btn btn-secondary" style={{ color: 'var(--color-danger)' }} onClick={onDelete} aria-label="Delete expense"><Trash2 size={17} /></button>}
                    <button type="submit" form="expense-form" className="btn btn-primary btn-block" disabled={saving}>
                        {saving ? 'Saving…' : editing ? 'Save changes' : `Add ${entered > 0 ? fmtCurrency(entered, cur.code) : 'expense'}`}
                    </button>
                </div>
            }>
            <form id="expense-form" onSubmit={submit} className="form-stack">
                {/* Amount + currency */}
                <div className="amount-field">
                    <div className="segmented segmented--sm" role="radiogroup" aria-label="Currency">
                        {CURRENCIES.map(c => (
                            <button key={c.code} type="button" className={cur.code === c.code ? 'active' : ''} onClick={() => pickCurrency(c.code)}>{c.code}</button>
                        ))}
                    </div>
                    <div className="amount-input">
                        <span className="amount-input__sym">{info.symbol}</span>
                        <input ref={amountRef} inputMode="decimal" type="number" step="0.01" min="0" placeholder="0" value={amount}
                            onChange={e => setAmount(e.target.value)} aria-label="Amount" />
                    </div>
                    {cur.code !== 'INR' && (
                        <div className="fx-line">
                            <span>= <b>{money(amountInr)}</b></span>
                            <span className="fx-line__rate">
                                1 ₹ =
                                <input type="number" step="0.0001" min="0" value={cur.perInr}
                                    onChange={e => { const next = { code: cur.code, perInr: Number(e.target.value) }; setCur(next); if (next.perInr > 0) saveCurrencyPref(groupId, next); }}
                                    aria-label={`${cur.code} per rupee`} />
                                {cur.code}{info.pegged && Math.abs(cur.perInr - info.perInr) < 1e-9 ? ' (fixed peg)' : ''}
                            </span>
                        </div>
                    )}
                </div>

                <div>
                    <label className="field-label" htmlFor="exp-desc">What was it for?</label>
                    <input id="exp-desc" className="input" placeholder="e.g. Dinner in Thamel, Jeep to Pokhara" value={desc} onChange={e => onDesc(e.target.value)} maxLength={120} />
                    <div className="chip-scroll" role="radiogroup" aria-label="Category">
                        {CATEGORIES.filter(c => !['rent', 'utilities', 'general', 'other'].includes(c.key) || c.key === category).map(c => (
                            <button key={c.key} type="button" className={`cat-chip ${category === c.key ? 'active' : ''}`}
                                style={{ ['--cat' as string]: c.color }} onClick={() => { setCategory(c.key); setCatTouched(true); }}>
                                <c.Icon size={14} /> {c.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <span className="field-label">Paid by</span>
                    <div className="chip-scroll">
                        {members.map(m => (
                            <button key={m.id} type="button" className={`person-chip ${paidBy === m.id ? 'active' : ''}`} onClick={() => setPaidBy(m.id)}>
                                <Avatar name={m.full_name || m.email} id={m.id} size={22} /> {nameOf(m, meId)}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <span className="field-label" style={{ margin: 0 }}>Split</span>
                        <button type="button" className="link-btn" onClick={() => setSelected(new Set(members.map(m => m.id)))}>Everyone</button>
                    </div>
                    <div className="segmented segmented--sm" style={{ marginBottom: 8 }}>
                        {([['equal', 'Equally'], ['exact', `Exact ${info.symbol}`], ['percent', '%'], ['shares', 'Shares']] as [SplitType, string][]).map(([t, label]) => (
                            <button key={t} type="button" className={splitType === t ? 'active' : ''} onClick={() => setSplitType(t)}>{label}</button>
                        ))}
                    </div>
                    <div className="split-list">
                        {members.map(m => {
                            const on = selected.has(m.id);
                            return (
                                <div key={m.id} className={`split-row ${on ? 'on' : ''}`}>
                                    <button type="button" className="split-row__who" onClick={() => toggle(m.id)} aria-pressed={on}>
                                        <span className="check">{on && <Check size={13} strokeWidth={3} />}</span>
                                        <Avatar name={m.full_name || m.email} id={m.id} size={26} />
                                        <span className="truncate">{nameOf(m, meId)}</span>
                                    </button>
                                    {on && splitType === 'equal' && <span className="split-row__val">{fmtCurrency(entered / (participants.length || 1), cur.code)}</span>}
                                    {on && splitType !== 'equal' && (
                                        <span className="split-row__input">
                                            <input type="number" inputMode="decimal" step={splitType === 'shares' ? '1' : '0.01'} min="0"
                                                value={values[m.id] ?? ''} placeholder={splitType === 'shares' ? '1' : '0'}
                                                onChange={e => setValues(v => ({ ...v, [m.id]: e.target.value }))} aria-label={`${nameOf(m, meId)} ${splitType}`} />
                                            <span>{splitType === 'percent' ? '%' : splitType === 'shares' ? '×' : info.symbol}</span>
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    <div className={`split-summary ${splitSummary.ok ? 'ok' : 'bad'}`}>{splitSummary.text}</div>
                </div>

                <button type="button" className="link-btn" onClick={() => setShowMore(s => !s)} style={{ alignSelf: 'flex-start' }}>
                    <ChevronDown size={15} style={{ transform: showMore ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
                    {showMore ? 'Less' : 'Date & notes'}
                </button>
                {showMore && (
                    <div className="grid-2">
                        <div>
                            <label className="field-label" htmlFor="exp-date">Date</label>
                            <input id="exp-date" type="date" className="input" value={date} onChange={e => setDate(e.target.value)} />
                        </div>
                        <div>
                            <label className="field-label" htmlFor="exp-notes">Notes</label>
                            <input id="exp-notes" className="input" placeholder="Optional" value={notes} onChange={e => setNotes(e.target.value)} />
                        </div>
                    </div>
                )}
            </form>
        </Sheet>
    );
}
