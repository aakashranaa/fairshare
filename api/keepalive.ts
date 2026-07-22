// Daily keep-alive (invoked by the Vercel cron in vercel.json). Makes a tiny
// request to Supabase so the free-tier project registers activity and never
// auto-pauses after a week of no use. Uses the public anon key only.
export default async function handler(_req: unknown, res: {
  status: (n: number) => { json: (b: unknown) => void };
}) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return res.status(500).json({ ok: false, error: "missing supabase env" });
  }
  try {
    // A trivial authenticated read — enough to count as DB/API activity.
    const r = await fetch(`${url}/rest/v1/profiles?select=id&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    return res.status(200).json({ ok: r.ok, status: r.status, at: new Date().toISOString() });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
}
