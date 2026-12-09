import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/Logo';

/** /join/:token — preview the group, then join it (sign-in first if needed). */
export function Join() {
    const { token } = useParams<{ token: string }>();
    const { session } = useAuth();
    const navigate = useNavigate();
    const [name, setName] = useState<string | null>(null);
    const [state, setState] = useState<'loading' | 'ready' | 'invalid' | 'joining'>('loading');

    useEffect(() => {
        if (!session || !token) return;
        supabase.rpc('invite_group_name', { invite_token: token }).then(({ data, error }) => {
            if (error || !data) setState('invalid');
            else { setName(data as string); setState('ready'); }
        });
    }, [session, token]);

    async function join() {
        if (!token) return;
        setState('joining');
        const { data, error } = await supabase.rpc('join_group_via_invite', { invite_token: token });
        if (error || !data) { setState('invalid'); return; }
        navigate(`/groups/${data}`, { replace: true });
    }

    const shell = (body: React.ReactNode) => (
        <div className="auth-shell">
            <div className="card auth-card animate-fade-in" style={{ textAlign: 'center' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><Logo size={48} /></div>
                {body}
            </div>
        </div>
    );

    if (!session) return shell(<>
        <h1 className="text-title" style={{ fontSize: '1.5rem' }}>You're invited 🎒</h1>
        <p className="text-subtitle" style={{ margin: '8px 0 20px' }}>Sign in or create a free account to join the group and split expenses.</p>
        <Link className="btn btn-primary btn-block" to={`/auth?next=${encodeURIComponent(`/join/${token}`)}`}>Continue</Link>
    </>);

    if (state === 'invalid') return shell(<>
        <h1 className="text-title" style={{ fontSize: '1.4rem' }}>This invite doesn't work</h1>
        <p className="text-subtitle" style={{ margin: '8px 0 20px' }}>It may have expired. Ask a friend in the group for a new link.</p>
        <Link className="btn btn-secondary btn-block" to="/">Go to FairShare</Link>
    </>);

    return shell(<>
        <p className="text-subtitle">You're invited to join</p>
        <h1 className="text-title" style={{ fontSize: '1.6rem', margin: '4px 0 20px' }}>{state === 'loading' ? '…' : name}</h1>
        <button className="btn btn-primary btn-block" onClick={join} disabled={state !== 'ready'}>
            {state === 'joining' ? 'Joining…' : 'Join group'}
        </button>
    </>);
}
