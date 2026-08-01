// POST /api/notify  { groupId }   Authorization: Bearer <user access token>
// Emails the group's members a friendly "new expenses — please review" nudge
// (NOT a demand to pay). Verifies the caller is a member; personalises each
// email with that member's balance + suggested settlements. Uses Resend.
import nodemailer from "nodemailer";

type Res = { status: (n: number) => { json: (b: unknown) => void } };
type Req = { method?: string; body?: unknown; headers: Record<string, string | undefined> };

const URL = process.env.VITE_SUPABASE_URL!;
const ANON = process.env.VITE_SUPABASE_ANON_KEY!;
const SR = process.env.SUPABASE_SERVICE_ROLE_KEY!;
// Gmail SMTP (preferred — sends "from you", reaches any recipient). Falls back
// to Resend if Gmail isn't configured.
const GMAIL_USER = process.env.GMAIL_USER;
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD;
const RESEND = process.env.RESEND_API_KEY;
const RESEND_FROM = process.env.RESEND_FROM || "FairShare <onboarding@resend.dev>";
const APP_URL = "https://fairshare-lake.vercel.app";

/** Send one email via Gmail SMTP if configured, else Resend. Returns ok. */
async function sendEmail(to: string, subject: string, html: string, senderName: string): Promise<boolean> {
  if (GMAIL_USER && GMAIL_APP_PASSWORD) {
    const t = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true,
      auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
    });
    try {
      await t.sendMail({ from: `${senderName} (FairShare) <${GMAIL_USER}>`, to, subject, html });
      return true;
    } catch { return false; }
  }
  if (RESEND) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: RESEND_FROM, to, subject, html }),
    });
    return r.ok;
  }
  return false;
}

const inr = (n: number) => "₹" + n.toFixed(2);

async function sb(path: string) {
  const r = await fetch(`${URL}/rest/v1/${path}`, { headers: { apikey: SR, Authorization: `Bearer ${SR}` } });
  return r.ok ? r.json() : [];
}

type Profile = { id: string; full_name: string | null; email: string | null };

/** Greedy net-balance debt simplification (mirrors the client). */
function simplify(expenses: { paid_by: string; amount: number }[], splits: { user_id: string; amount_owed: number }[], ids: string[]) {
  const bal: Record<string, number> = {};
  ids.forEach((i) => (bal[i] = 0));
  expenses.forEach((e) => (bal[e.paid_by] = (bal[e.paid_by] || 0) + Number(e.amount)));
  splits.forEach((s) => (bal[s.user_id] = (bal[s.user_id] || 0) - Number(s.amount_owed)));
  const debtors: [string, number][] = [], creditors: [string, number][] = [];
  Object.entries(bal).forEach(([id, v]) => {
    const r = Math.round(v * 100) / 100;
    if (r < -0.01) debtors.push([id, -r]);
    else if (r > 0.01) creditors.push([id, r]);
  });
  debtors.sort((a, b) => b[1] - a[1]); creditors.sort((a, b) => b[1] - a[1]);
  const tx: { from: string; to: string; amount: number }[] = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i][1], creditors[j][1]);
    if (amt > 0) tx.push({ from: debtors[i][0], to: creditors[j][0], amount: Math.round(amt * 100) / 100 });
    debtors[i][1] -= amt; creditors[j][1] -= amt;
    if (debtors[i][1] < 0.01) i++; if (creditors[j][1] < 0.01) j++;
  }
  return { bal, tx };
}

export default async function handler(req: Req, res: Res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const groupId = (body as { groupId?: string }).groupId;
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    if (!groupId || !token) return res.status(400).json({ error: "missing groupId or auth" });

    // 1) who's calling
    const uRes = await fetch(`${URL}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
    if (!uRes.ok) return res.status(401).json({ error: "invalid session" });
    const caller = await uRes.json() as { id: string; user_metadata?: { full_name?: string }; email?: string };

    // 2) data (service role — caller authorised as member below)
    const [groups, memberRows, expenses, splitsAll] = await Promise.all([
      sb(`groups?id=eq.${groupId}&select=name,created_by`),
      sb(`group_members?group_id=eq.${groupId}&select=profiles:user_id(id,full_name,email)`),
      sb(`expenses?group_id=eq.${groupId}&select=id,paid_by,amount,description,is_settlement,created_at&order=created_at.desc`),
      sb(`expense_splits?select=expense_id,user_id,amount_owed`),
    ]);
    const group = groups[0];
    if (!group) return res.status(404).json({ error: "group not found" });
    const members: Profile[] = (memberRows as { profiles: Profile }[]).map((m) => m.profiles).filter(Boolean);
    if (!members.some((m) => m.id === caller.id)) return res.status(403).json({ error: "not a member" });

    const nameOf = new Map(members.map((m) => [m.id, m.full_name || m.email || "Someone"]));
    const senderName = caller.user_metadata?.full_name || nameOf.get(caller.id) || "A friend";

    // splits only for this group's expenses
    const expIds = new Set((expenses as { id: string }[]).map((e) => e.id));
    const splits = (splitsAll as { expense_id: string; user_id: string; amount_owed: number }[]).filter((s) => expIds.has(s.expense_id));
    const { bal, tx } = simplify(expenses as never, splits, members.map((m) => m.id));

    const realExpenses = (expenses as { description: string; amount: number; paid_by: string; is_settlement?: boolean }[]).filter((e) => !e.is_settlement);
    const totalSpend = realExpenses.reduce((s, e) => s + Number(e.amount), 0);
    const recent = realExpenses.slice(0, 5);
    const recentHtml = recent.map((e) =>
      `<tr><td style="padding:6px 0;color:#334155">${escapeHtml(e.description)}</td>
       <td style="padding:6px 0;color:#64748b">paid by ${escapeHtml(nameOf.get(e.paid_by) || "?")}</td>
       <td style="padding:6px 0;text-align:right;font-weight:600;color:#1e293b">${inr(Number(e.amount))}</td></tr>`).join("");

    // 3) send a personalised email to each OTHER member with a real email
    const recipients = members.filter((m) => m.id !== caller.id && m.email && !m.email.endsWith("@fairshare.test"));
    let sent = 0; const failures: string[] = [];
    for (const m of recipients) {
      const net = Math.round((bal[m.id] || 0) * 100) / 100;
      const youLines = tx.filter((t) => t.from === m.id).map((t) => `You may owe <b>${escapeHtml(nameOf.get(t.to) || "?")}</b> ${inr(t.amount)}`)
        .concat(tx.filter((t) => t.to === m.id).map((t) => `<b>${escapeHtml(nameOf.get(t.from) || "?")}</b> may owe you ${inr(t.amount)}`));
      const standing = net > 0.01 ? `you're owed <b>${inr(net)}</b> overall` : net < -0.01 ? `you owe <b>${inr(-net)}</b> overall` : `you're all settled up ✨`;
      const html = emailHtml(senderName, group.name, members.length, totalSpend, recentHtml, standing, youLines);
      const ok = await sendEmail(m.email!, `${senderName} updated expenses in “${group.name}” 💸`, html, senderName);
      if (ok) sent++; else failures.push(m.email!);
    }
    return res.status(200).json({ ok: true, sent, recipients: recipients.length, failures });
  } catch (e) {
    return res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
  }
}

function escapeHtml(s: string) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
}

function emailHtml(sender: string, group: string, memberCount: number, total: number, recentRows: string, standing: string, youLines: string[]) {
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;color:#1e293b">
    <div style="background:linear-gradient(135deg,#6366f1,#8b5cf6,#ec4899);border-radius:16px;padding:22px;color:#fff">
      <div style="font-size:20px;font-weight:800">FairShare</div>
      <div style="opacity:.9;margin-top:2px">${escapeHtml(sender)} just updated expenses in <b>${escapeHtml(group)}</b></div>
    </div>
    <div style="padding:20px 4px">
      <p style="color:#475569">Hey! Just a heads-up to <b>review the latest activity</b> — no need to settle anything right now. 🙂</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:14px 0">
        <div style="font-size:13px;color:#64748b">${escapeHtml(group)} · ${memberCount} members · ${inr(total)} total spent</div>
        <div style="margin-top:8px;font-size:15px">Right now, ${standing}.</div>
        ${youLines.length ? `<ul style="margin:8px 0 0;padding-left:18px;color:#475569;font-size:14px">${youLines.map((l) => `<li style="margin:3px 0">${l}</li>`).join("")}</ul>` : ""}
      </div>
      ${recentRows ? `<div style="font-size:13px;color:#64748b;margin:6px 0 4px">Recent expenses</div>
      <table style="width:100%;border-collapse:collapse;font-size:14px">${recentRows}</table>` : ""}
      <a href="${APP_URL}" style="display:inline-block;margin-top:18px;background:#6366f1;color:#fff;text-decoration:none;padding:11px 20px;border-radius:10px;font-weight:600">Review in FairShare →</a>
      <p style="color:#94a3b8;font-size:12px;margin-top:18px">You're getting this because you're in this FairShare group. It's a friendly review nudge, not a payment request.</p>
    </div>
  </div>`;
}
