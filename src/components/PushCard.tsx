import { useEffect, useState } from 'react';
import { Bell, BellOff, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { disablePush, enablePush, pushState, type PushState } from '../lib/push';

const DISMISS = 'fs-push-dismissed';

function usePush() {
    const { user } = useAuth();
    const toast = useToast();
    const [state, setState] = useState<PushState | null>(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let live = true;
        const sync = () => pushState().then(s => { if (live) setState(s); });
        sync();
        window.addEventListener('fs-push', sync);
        return () => { live = false; window.removeEventListener('fs-push', sync); };
    }, []);
    const turnOn = async () => {
        if (!user || busy) return;
        setBusy(true);
        try {
            const s = await enablePush(user.id);
            setState(s);
            if (s === 'on') toast.success("Notifications on 🔔 You'll hear when friends add expenses.");
            else if (s === 'denied') toast.error('Notifications are blocked. Turn them on in Settings → Notifications → FairShare.');
        } catch {
            toast.error('Could not turn on notifications. Check your connection and try again.');
        } finally {
            setBusy(false);
            window.dispatchEvent(new Event('fs-push'));
        }
    };
    const turnOff = async () => {
        setBusy(true);
        try { setState(await disablePush()); toast.success('Notifications off on this phone.'); }
        catch { toast.error('Could not turn notifications off.'); }
        finally { setBusy(false); window.dispatchEvent(new Event('fs-push')); }
    };
    return { state, busy, turnOn, turnOff };
}

/** Prompt card: shown until notifications are on (or the user dismisses it). */
export function PushCard() {
    const { state, busy, turnOn } = usePush();
    const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS) === '1');
    if (dismissed || !state || !['default', 'off', 'needs-install'].includes(state)) return null;
    const close = () => { localStorage.setItem(DISMISS, '1'); setDismissed(true); };
    return (
        <div className="push-card card">
            <div className="push-card__icon"><Bell size={20} /></div>
            <div className="push-card__body">
                {state === 'needs-install' ? (
                    <>
                        <div className="push-card__title">Want a ping when friends add expenses?</div>
                        <div className="push-card__sub">Add FairShare to your Home Screen (Share → Add to Home Screen), open it from there, then turn on notifications.</div>
                    </>
                ) : (
                    <>
                        <div className="push-card__title">Get notified when friends add expenses</div>
                        <div className="push-card__sub">One tap. You can turn it off anytime from a group's ⋯ menu.</div>
                        <button className="btn btn-primary btn-sm push-card__btn" onClick={turnOn} disabled={busy}>{busy ? 'Turning on…' : 'Turn on notifications'}</button>
                    </>
                )}
            </div>
            <button className="icon-btn push-card__close" onClick={close} aria-label="Dismiss"><X size={16} /></button>
        </div>
    );
}

/** Menu row for the group ⋯ menu. */
export function PushMenuItem() {
    const { state, busy, turnOn, turnOff } = usePush();
    if (!state || state === 'unsupported') return null;
    if (state === 'needs-install') return <button disabled><Bell size={16} /> Notifications: add to Home Screen first</button>;
    if (state === 'denied') return <button disabled><BellOff size={16} /> Notifications blocked in Settings</button>;
    if (state === 'on') return <button onClick={turnOff} disabled={busy}><BellOff size={16} /> Turn off notifications</button>;
    return <button onClick={turnOn} disabled={busy}><Bell size={16} /> Turn on notifications</button>;
}
