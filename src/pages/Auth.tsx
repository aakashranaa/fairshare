import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/Logo';

/** Only allow in-app relative redirects (never "//evil.com" or absolute URLs). */
function safeNext(raw: string | null): string {
    return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
}

export function Auth() {
    const { session } = useAuth();
    const [params] = useSearchParams();
    const next = safeNext(params.get('next'));
    const invited = next.startsWith('/join/');
    const [isLogin, setIsLogin] = useState(!invited);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [fullName, setFullName] = useState('');
    const [showPw, setShowPw] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [info, setInfo] = useState<string | null>(null);
    const navigate = useNavigate();

    if (session) return <Navigate to={next} replace />;

    const handleAuth = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true); setError(null); setInfo(null);
        try {
            if (isLogin) {
                const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
                if (error) throw error;
                navigate(next, { replace: true });
            } else {
                const { data, error } = await supabase.auth.signUp({
                    email: email.trim(),
                    password,
                    options: { data: { full_name: fullName.trim() }, emailRedirectTo: window.location.origin + next },
                });
                if (error) throw error;
                if (data.session) navigate(next, { replace: true });
                else setInfo('Almost there — check your email to confirm your account, then sign in here.');
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            setError(/failed to fetch|network/i.test(msg) ? "Can't reach the server — check your internet connection." : msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-shell">
            <div className="card auth-card animate-fade-in">
                <div style={{ textAlign: 'center', marginBottom: 'var(--space-6)' }}>
                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}><Logo size={52} /></div>
                    <h1 className="text-title" style={{ fontSize: '1.9rem' }}>FairShare</h1>
                    <p className="text-subtitle" style={{ marginTop: 4 }}>
                        {invited ? 'Create an account to join your friends’ group' : isLogin ? 'Welcome back 👋' : 'Split trip costs, stay friends 💸'}
                    </p>
                </div>

                <div className="segmented" style={{ marginBottom: 'var(--space-5)' }}>
                    <button type="button" className={isLogin ? 'active' : ''} onClick={() => { setIsLogin(true); setError(null); }}>Sign in</button>
                    <button type="button" className={!isLogin ? 'active' : ''} onClick={() => { setIsLogin(false); setError(null); }}>Create account</button>
                </div>

                <form onSubmit={handleAuth} className="form-stack">
                    {error && <div className="banner banner--error">{error}</div>}
                    {info && <div className="banner">{info}</div>}

                    {!isLogin && (
                        <div>
                            <label className="field-label" htmlFor="name">Your name</label>
                            <input id="name" type="text" className="input" placeholder="How friends know you" autoComplete="name"
                                value={fullName} onChange={e => setFullName(e.target.value)} required />
                        </div>
                    )}
                    <div>
                        <label className="field-label" htmlFor="email">Email</label>
                        <input id="email" type="email" className="input" placeholder="you@example.com" autoComplete="email" inputMode="email"
                            value={email} onChange={e => setEmail(e.target.value)} required />
                    </div>
                    <div>
                        <label className="field-label" htmlFor="password">Password</label>
                        <div style={{ position: 'relative' }}>
                            <input id="password" type={showPw ? 'text' : 'password'} className="input" placeholder={isLogin ? '••••••••' : 'At least 6 characters'}
                                autoComplete={isLogin ? 'current-password' : 'new-password'} minLength={6}
                                value={password} onChange={e => setPassword(e.target.value)} required style={{ paddingRight: 44 }} />
                            <button type="button" className="icon-btn" onClick={() => setShowPw(s => !s)} aria-label={showPw ? 'Hide password' : 'Show password'}
                                style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}>
                                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                    </div>
                    <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
                        {loading ? 'One sec…' : isLogin ? 'Sign in' : 'Create my account'}
                    </button>
                </form>
            </div>
        </div>
    );
}
