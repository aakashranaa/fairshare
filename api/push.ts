// POST /api/push  { expenseId, action }   Authorization: Bearer <user access token>
// Sends a phone notification to the OTHER members of the expense's group when
// someone adds/edits an expense or records a payment. Verifies the caller is a
// member; personalises each message with that member's share. Web Push (VAPID).
import webpush from "web-push";

type Res = { status: (n: number) => { json: (b: unknown) => void } };
type Req = { method?: string; body?: unknown; headers: Record<string, string | undefined> };

const URL = process.env.VITE_SUPABASE_URL!;
const ANON = process.env.VITE_SUPABASE_ANON_KEY!;
const SR = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "https://fairshare-lake.vercel.app";

const ACTIONS = new Set(["expense_added", "expense_edited", "settled"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const headers = { apikey: SR, Authorization: `Bearer ${SR}` };
async function sb<T>(path: string): Promise<T[]> {
  const r = await fetch(`${URL}/rest/v1/${path}`, { headers });
  return r.ok ? ((await r.json()) as T[]) : [];
}
async function sbDelete(path: string) {
  await fetch(`${URL}/rest/v1/${path}`, { method: "DELETE", headers });
}

const inr = (n: number) => {
  const v = Math.round(Number(n) * 100) / 100;
  return "₹" + v.toLocaleString("en-IN", Number.isInteger(v) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const first = (s: string) => s.split(/[\s@]/)[0] || s;

type Expense = { id: string; group_id: string; paid_by: string; amount: number; description: string; is_settlement: boolean; currency?: string | null; original_amount?: number | null };
type Member = { user_id: string; profiles: { full_name: string | null; email: string | null } | null };
type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

export default async function handler(req: Req, res: Res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return res.status(503).json({ error: "push not configured" });
  try {
    const body = (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {}) as { expenseId?: string; action?: string };
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    if (!body.expenseId || !UUID.test(body.expenseId) || !body.action || !ACTIONS.has(body.action) || !token)
      return res.status(400).json({ error: "bad request" });

    const uRes = await fetch(`${URL}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
    if (!uRes.ok) return res.status(401).json({ error: "invalid session" });
    const caller = (await uRes.json()) as { id: string };

    // Try with the currency columns; fall back if the trip migration isn't applied.
    let [exp] = await sb<Expense>(`expenses?id=eq.${body.expenseId}&select=id,group_id,paid_by,amount,description,is_settlement,currency,original_amount`);
    if (!exp) [exp] = await sb<Expense>(`expenses?id=eq.${body.expenseId}&select=id,group_id,paid_by,amount,description,is_settlement`);
    if (!exp) return res.status(404).json({ error: "expense not found" });

    const [groups, members, splits] = await Promise.all([
      sb<{ name: string }>(`groups?id=eq.${exp.group_id}&select=name`),
      sb<Member>(`group_members?group_id=eq.${exp.group_id}&select=user_id,profiles:user_id(full_name,email)`),
      sb<{ user_id: string; amount_owed: number }>(`expense_splits?expense_id=eq.${exp.id}&select=user_id,amount_owed`),
    ]);
    if (!members.some((m) => m.user_id === caller.id)) return res.status(403).json({ error: "not a member" });

    const others = members.map((m) => m.user_id).filter((id) => id !== caller.id);
    if (!others.length) return res.status(200).json({ ok: true, sent: 0 });
    const subs = await sb<Sub>(`push_subscriptions?user_id=in.(${others.join(",")})&select=id,user_id,endpoint,p256dh,auth`);
    if (!subs.length) return res.status(200).json({ ok: true, sent: 0 });

    const name = (id: string) => {
      const p = members.find((m) => m.user_id === id)?.profiles;
      return first(p?.full_name || p?.email || "Someone");
    };
    const who = name(caller.id);
    const amount = Number(exp.amount);
    const orig = exp.currency === "NPR" && exp.original_amount ? ` (रू${Number(exp.original_amount).toLocaleString("en-IN")})` : "";
    const groupName = groups[0]?.name || "FairShare";

    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
    let sent = 0;
    await Promise.all(subs.map(async (s) => {
      let text: string;
      if (exp.is_settlement) {
        const to = splits[0]?.user_id;
        const payer = exp.paid_by === s.user_id ? "you" : name(exp.paid_by);
        const receiver = to === s.user_id ? "you" : to ? name(to) : "someone";
        text = `${who} recorded: ${payer} paid ${receiver} ${inr(amount)}`;
      } else {
        const share = splits.find((x) => x.user_id === s.user_id)?.amount_owed;
        const verb = body.action === "expense_edited" ? "edited" : "added";
        const yours = share ? `Your share ${inr(Number(share))}` : "You're not in this one";
        text = `${who} ${verb} “${exp.description}” · ${inr(amount)}${orig}. ${yours}.`;
      }
      const payload = JSON.stringify({ title: groupName, body: text, url: `/groups/${exp.group_id}`, tag: `exp-${exp.id}` });
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await sbDelete(`push_subscriptions?id=eq.${s.id}`);   // phone unsubscribed
      }
    }));
    return res.status(200).json({ ok: true, sent });
  } catch {
    return res.status(500).json({ error: "push failed" });
  }
}
