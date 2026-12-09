import { useMemo, useState } from 'react';
import { Mountain, ListChecks, HeartPulse, Wallet, Smartphone, MessageCircle, Phone, LocateFixed, ExternalLink, AlertTriangle } from 'lucide-react';
import { AMS, APPS, CHECKLIST, CONNECT, EMERGENCY, MONEY, PERMITS, PHRASES, PROFILE, STAGES, WEATHER } from '../lib/guideData';

type Tab = 'trek' | 'pack' | 'safety' | 'money' | 'apps';
const TABS: { key: Tab; label: string; icon: typeof Mountain }[] = [
    { key: 'trek', label: 'Trek', icon: Mountain },
    { key: 'pack', label: 'Checklist', icon: ListChecks },
    { key: 'safety', label: 'Safety', icon: HeartPulse },
    { key: 'money', label: 'Money & SIM', icon: Wallet },
    { key: 'apps', label: 'Apps & words', icon: Smartphone },
];
const CHECK_KEY = 'fs-guide-check';

function AltitudeChart() {
    const W = 340, H = 150, P = { l: 34, r: 8, t: 14, b: 30 };
    const max = 5000, min = 500;
    const x = (i: number) => P.l + (i * (W - P.l - P.r)) / (PROFILE.length - 1);
    const y = (a: number) => P.t + (1 - (a - min) / (max - min)) * (H - P.t - P.b);
    const pts = PROFILE.map((p, i) => `${x(i)},${y(p.alt)}`).join(' ');
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="alt-chart" role="img" aria-label="Altitude profile of the Mardi Himal trek">
            {[1000, 2000, 3000, 4000].map(a => (
                <g key={a}>
                    <line x1={P.l} x2={W - P.r} y1={y(a)} y2={y(a)} className="alt-chart__grid" />
                    <text x={P.l - 4} y={y(a) + 3} textAnchor="end" className="alt-chart__axis">{a / 1000}k</text>
                </g>
            ))}
            <line x1={P.l} x2={W - P.r} y1={y(3000)} y2={y(3000)} className="alt-chart__danger" />
            <text x={W - P.r} y={y(3000) - 4} textAnchor="end" className="alt-chart__axis alt-chart__axis--warn">altitude-sickness zone</text>
            <polygon points={`${x(0)},${y(min)} ${pts} ${x(PROFILE.length - 1)},${y(min)}`} className="alt-chart__area" />
            <polyline points={pts} className="alt-chart__line" />
            {PROFILE.map((p, i) => (
                <g key={p.name}>
                    <circle cx={x(i)} cy={y(p.alt)} r={3.5} className="alt-chart__dot" />
                    <text x={x(i)} y={H - 16} textAnchor="middle" className="alt-chart__label" transform={`rotate(-28 ${x(i)} ${H - 16})`}>{p.name}</text>
                </g>
            ))}
        </svg>
    );
}

function MyAltitude() {
    const [state, setState] = useState<{ alt?: number; acc?: number; err?: string; busy?: boolean }>({});
    const read = () => {
        if (!('geolocation' in navigator)) { setState({ err: 'This phone has no location access.' }); return; }
        setState({ busy: true });
        navigator.geolocation.getCurrentPosition(
            p => {
                if (p.coords.altitude == null) setState({ err: "Your phone didn't report altitude. Try again outdoors with a clear sky." });
                else setState({ alt: Math.round(p.coords.altitude), acc: p.coords.altitudeAccuracy ? Math.round(p.coords.altitudeAccuracy) : undefined });
            },
            e => setState({ err: e.code === 1 ? 'Location permission was denied. Allow it in Settings → FairShare / Safari.' : 'Could not get a GPS fix. Step outside and try again.' }),
            { enableHighAccuracy: true, timeout: 30000, maximumAge: 60000 },
        );
    };
    const near = state.alt != null
        ? [...PROFILE].filter(p => p.name !== 'Siding').sort((a, b) => Math.abs(a.alt - state.alt!) - Math.abs(b.alt - state.alt!))[0]
        : null;
    return (
        <div className="card my-alt">
            <div className="my-alt__row">
                <div>
                    <div className="stat-label">Your altitude now</div>
                    <div className="stat-mid">{state.alt != null ? `${state.alt.toLocaleString('en-IN')} m` : '—'}</div>
                    {near && <div className="exp-sub">About the height of {near.name} ({near.alt.toLocaleString('en-IN')} m){state.acc ? ` · ±${state.acc} m` : ''}</div>}
                    {state.err && <div className="exp-sub">{state.err}</div>}
                </div>
                <button className="btn btn-secondary btn-sm" onClick={read} disabled={state.busy}><LocateFixed size={15} /> {state.busy ? 'Locating…' : 'Check'}</button>
            </div>
            <div className="hint">Uses GPS only — works with no signal.</div>
        </div>
    );
}

function Bullets({ items }: { items: string[] }) {
    return <ul className="guide-list">{items.map(t => <li key={t}>{t}</li>)}</ul>;
}

export function Guide() {
    const [tab, setTab] = useState<Tab>('trek');
    const [checked, setChecked] = useState<Record<string, boolean>>(() => {
        try { return JSON.parse(localStorage.getItem(CHECK_KEY) || '{}'); } catch { return {}; }
    });
    const toggle = (k: string) => setChecked(prev => {
        const next = { ...prev, [k]: !prev[k] };
        try { localStorage.setItem(CHECK_KEY, JSON.stringify(next)); } catch { /* ignore */ }
        return next;
    });
    const total = useMemo(() => CHECKLIST.reduce((n, g) => n + g.items.length, 0), []);
    const done = CHECKLIST.reduce((n, g) => n + g.items.filter(i => checked[i]).length, 0);

    return (
        <div className="animate-fade-in guide">
            <section className="hero card guide-hero">
                <div className="guide-hero__eyebrow">Nepal trip guide · works offline</div>
                <h1 className="hero__title">Mardi Himal Trek</h1>
                <div className="exp-sub">5 days from Pokhara · highest night ~3,580 m · Base Camp ~4,500 m</div>
            </section>

            <div className="tabs-row guide-tabs" role="tablist">
                {TABS.map(t => (
                    <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
                        <t.icon size={15} /> {t.label}
                    </button>
                ))}
            </div>

            {tab === 'trek' && (
                <div className="stack">
                    <div className="card">
                        <h2 className="card-title">Altitude profile</h2>
                        <AltitudeChart />
                        <div className="hint">Altitudes are approximate — guidebooks differ by 100–200 m.</div>
                    </div>
                    <MyAltitude />
                    <div className="card">
                        <h2 className="card-title">Day by day</h2>
                        <ol className="stages">
                            {STAGES.map(s => (
                                <li key={s.day} className="stage">
                                    <div className="stage__head">
                                        <span className="stage__day">{s.day}</span>
                                        <span className="stage__alt">{s.alt.toLocaleString('en-IN')} m</span>
                                    </div>
                                    <div className="stage__route">{s.from} → <b>{s.to}</b></div>
                                    <div className="exp-sub">{s.hours}</div>
                                    <p className="stage__notes">{s.notes}</p>
                                </li>
                            ))}
                        </ol>
                    </div>
                    <div className="card">
                        <h2 className="card-title">December weather</h2>
                        <Bullets items={WEATHER} />
                    </div>
                    <div className="card">
                        <h2 className="card-title">Permits</h2>
                        <Bullets items={PERMITS} />
                    </div>
                </div>
            )}

            {tab === 'pack' && (
                <div className="stack">
                    <div className="card pack-progress">
                        <div className="stat-label">Packed</div>
                        <div className="stat-mid">{done} / {total}</div>
                        <div className="bar-track"><div className="bar-fill" style={{ width: `${(done / total) * 100}%` }} /></div>
                    </div>
                    {CHECKLIST.map(g => (
                        <div key={g.group} className="card">
                            <h2 className="card-title">{g.group}</h2>
                            {g.items.map(i => (
                                <label key={i} className={`check-row ${checked[i] ? 'on' : ''}`}>
                                    <input type="checkbox" checked={!!checked[i]} onChange={() => toggle(i)} />
                                    <span>{i}</span>
                                </label>
                            ))}
                        </div>
                    ))}
                    <div className="hint">Saved on this phone only.</div>
                </div>
            )}

            {tab === 'safety' && (
                <div className="stack">
                    <div className="card emergency">
                        <h2 className="card-title"><Phone size={16} /> Emergency numbers</h2>
                        {EMERGENCY.map(e => (
                            <a key={e.label} className="emergency__row" href={`tel:${e.number.replace(/\s/g, '')}`}>
                                <div className="exp-main">
                                    <div className="exp-title">{e.label}</div>
                                    {e.note && <div className="exp-sub">{e.note}</div>}
                                </div>
                                <span className="emergency__num">{e.number}</span>
                            </a>
                        ))}
                        <div className="hint">Calls need mobile signal. Save your teahouse owner's and guide's numbers too.</div>
                    </div>
                    <div className="card">
                        <h2 className="card-title">Altitude sickness — the rules</h2>
                        <Bullets items={AMS.rules} />
                    </div>
                    <div className="card">
                        <h2 className="card-title">Mild signs → stop going up</h2>
                        <Bullets items={AMS.mild} />
                        <div className="hint">Rest, drink water, take paracetamol. Only continue once they're gone.</div>
                    </div>
                    <div className="card danger-card">
                        <h2 className="card-title"><AlertTriangle size={16} /> Danger signs → go down now</h2>
                        <Bullets items={AMS.severe} />
                        <p className="danger-card__action">{AMS.severeAction}</p>
                    </div>
                    <div className="hint">General guidance only, not medical advice. Talk to a doctor about Diamox before the trip.</div>
                </div>
            )}

            {tab === 'money' && (
                <div className="stack">
                    <div className="card"><h2 className="card-title">Money</h2><Bullets items={MONEY} /></div>
                    <div className="card"><h2 className="card-title">Phone & internet</h2><Bullets items={CONNECT} /></div>
                </div>
            )}

            {tab === 'apps' && (
                <div className="stack">
                    <div className="card">
                        <h2 className="card-title">Download before the trek</h2>
                        {APPS.map(a => (
                            <a key={a.name} className="app-row" href={a.url} target="_blank" rel="noopener noreferrer">
                                <div className="exp-main">
                                    <div className="exp-title">{a.name}</div>
                                    <div className="exp-sub">{a.why}</div>
                                </div>
                                <ExternalLink size={16} />
                            </a>
                        ))}
                        <div className="hint">In Organic Maps: search "Mardi Himal Base Camp", tap it → Route → walking. Works with no signal once the Nepal map is downloaded.</div>
                    </div>
                    <div className="card">
                        <h2 className="card-title"><MessageCircle size={16} /> Useful Nepali</h2>
                        <div className="phrases">
                            {PHRASES.map(([np, en]) => (
                                <div key={np} className="phrase"><b>{np}</b><span>{en}</span></div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
