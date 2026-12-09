// Phone notifications (Web Push). Works on Android and on iPhone (iOS 16.4+)
// when FairShare is opened from the home screen.
import { supabase } from './supabase';

/** Public VAPID key — safe to ship; the private half lives only in Vercel. */
const VAPID_PUBLIC_KEY = 'BPjrdhQCgEwK8wRHGNVNbiUAjFJ3y5tyn95DvWWZtpKYXqvJ-CB5WDtlSid7_nHZkI1N77zY4nUB9fD_PLqj3Lo';

export type PushState = 'unsupported' | 'needs-install' | 'default' | 'denied' | 'on' | 'off';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
    window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function supported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function keyBytes(b64: string) {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
}

async function registration() {
    if (!('serviceWorker' in navigator)) return null;
    return (await navigator.serviceWorker.getRegistration()) || null;
}

export async function pushState(): Promise<PushState> {
    if (!supported()) return isIos() && !isStandalone() ? 'needs-install' : 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    if (Notification.permission === 'default') return 'default';
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    return sub ? 'on' : 'off';
}

async function save(sub: PushSubscription, userId: string) {
    const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error('bad subscription');
    const { error } = await supabase.from('push_subscriptions')
        .upsert({ user_id: userId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
    if (error) throw error;
}

/** Ask permission (must be called from a tap) and register this phone. */
export async function enablePush(userId: string): Promise<PushState> {
    if (!supported()) return pushState();
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'default';
    const reg = (await registration()) || (await navigator.serviceWorker.register('/sw.js'));
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription())
        || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
    await save(sub, userId);
    return 'on';
}

export async function disablePush(): Promise<PushState> {
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
    }
    return 'off';
}

/** Keep this phone's subscription saved for the signed-in user (cheap, run at start). */
export async function refreshPush(userId: string) {
    try {
        if (!supported() || Notification.permission !== 'granted') return;
        const sub = await (await registration())?.pushManager.getSubscription();
        if (sub) await save(sub, userId);
    } catch { /* best effort */ }
}

/** Tell the group's other members about a saved expense. Fire and forget. */
export function notifyGroup(expenseId: string, action: string) {
    if (!['expense_added', 'expense_edited', 'settled'].includes(action)) return;
    void (async () => {
        try {
            const { data } = await supabase.auth.getSession();
            const token = data.session?.access_token;
            if (!token) return;
            await fetch('/api/push', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ expenseId, action }),
                keepalive: true,
            });
        } catch { /* notifications are best effort */ }
    })();
}
