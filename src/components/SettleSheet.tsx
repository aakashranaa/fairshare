import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Profile } from '../types';
import { Sheet } from './Sheet';
import { Avatar } from './Avatar';
import { money } from '../lib/format';
import { newId, saveExpense } from '../lib/groupData';
import { useToast } from '../context/ToastContext';

interface Props {
    open: boolean;
    onClose: () => void;
    groupId: string;
    members: Profile[];
    meId: string;
    /** Pre-filled from a suggested transfer. */
    preset: { from: string; to: string; amount: number } | null;
    onSaved: (queued: boolean) => void;
}

const label = (m: Profile | undefined, meId: string) => (!m ? 'Member' : m.id === meId ? 'You' : (m.full_name || m.email || 'Member'));

/** Record a payment between two members (cash/UPI/bank outside the app). */
export function SettleSheet({ open, onClose, groupId, members, meId, preset, onSaved }: Props) {
    const toast = useToast();
    const [from, setFrom] = useState(meId);
    const [to, setTo] = useState('');
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState('upi');
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setFrom(preset?.from || meId);
        setTo(preset?.to || members.find(m => m.id !== (preset?.from || meId))?.id || '');
        setAmount(preset ? preset.amount.toFixed(2) : '');
        setMethod('upi');
        setNote('');
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const byId = new Map(members.map(m => [m.id, m]));
    const amt = Math.round((parseFloat(amount) || 0) * 100) / 100;

    async function submit() {
        if (!from || !to || from === to) { toast.error('Pick two different people.'); return; }
        if (!(amt > 0)) { toast.error('Enter an amount.'); return; }
        setSaving(true);
        const methodLabel = method === 'upi' ? 'UPI' : method === 'bank' ? 'bank transfer' : 'cash';
        try {
            const result = await saveExpense({
                id: newId(),
                group_id: groupId,
                fields: {
                    amount: amt,
                    paid_by: from,
                    description: `${label(byId.get(from), '')} paid ${label(byId.get(to), '')}`,
                    is_settlement: true,
                    settle_method: method,
                    category: 'general',
                    notes: note.trim() || null,
                },
                splits: [{ user_id: to, amount_owed: amt }],
                actorId: meId,
                activity: 'settled',
                summary: `${label(byId.get(from), '')} paid ${label(byId.get(to), '')} by ${methodLabel}`,
            }, true);
            onSaved(result === 'queued');
            onClose();
        } catch (e) {
            console.error('Error recording payment', e);
            toast.error("Couldn't record the payment.");
        } finally {
            setSaving(false);
        }
    }

    const picker = (value: string, onChange: (id: string) => void, exclude?: string) => (
        <div className="chip-scroll">
            {members.filter(m => m.id !== exclude).map(m => (
                <button key={m.id} type="button" className={`person-chip ${value === m.id ? 'active' : ''}`} onClick={() => onChange(m.id)}>
                    <Avatar name={m.full_name || m.email} id={m.id} size={22} /> {label(m, meId).split(' ')[0]}
                </button>
            ))}
        </div>
    );

    return (
        <Sheet open={open} onClose={onClose} title="Record a payment"
            subtitle="Money that changed hands outside the app (UPI, cash, bank)."
            footer={<button className="btn btn-primary btn-block" disabled={saving} onClick={submit}>{saving ? 'Saving…' : `Record ${amt > 0 ? money(amt) : 'payment'}`}</button>}>
            <div className="form-stack">
                <div>
                    <span className="field-label">Who paid</span>
                    {picker(from, id => { setFrom(id); if (id === to) setTo(''); })}
                </div>
                <div>
                    <span className="field-label">To whom</span>
                    {picker(to, setTo, from)}
                </div>
                {from && to && (
                    <div className="settle-preview">
                        <Avatar name={byId.get(from)?.full_name} id={from} size={34} />
                        <ArrowRight size={18} />
                        <Avatar name={byId.get(to)?.full_name} id={to} size={34} />
                        <span>{label(byId.get(from), meId)} → {label(byId.get(to), meId)}</span>
                    </div>
                )}
                <div className="amount-input amount-input--sm">
                    <span className="amount-input__sym">₹</span>
                    <input type="number" inputMode="decimal" step="0.01" min="0" placeholder="0" value={amount} onChange={e => setAmount(e.target.value)} aria-label="Amount" />
                </div>
                {preset && amt > 0 && amt < preset.amount - 0.01 && (
                    <div className="hint">Partial payment — {money(preset.amount - amt)} will still be owed.</div>
                )}
                <div>
                    <span className="field-label">Method</span>
                    <div className="segmented">
                        {[['upi', 'UPI'], ['cash', 'Cash'], ['bank', 'Bank']].map(([m, l]) => (
                            <button key={m} type="button" className={method === m ? 'active' : ''} onClick={() => setMethod(m)}>{l}</button>
                        ))}
                    </div>
                </div>
                <div>
                    <label className="field-label" htmlFor="settle-note">Note</label>
                    <input id="settle-note" className="input" placeholder="Optional — e.g. UPI ref 4471" value={note} onChange={e => setNote(e.target.value)} />
                </div>
            </div>
        </Sheet>
    );
}
