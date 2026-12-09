import { Outlet, Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, CreditCard, LogOut, Receipt, User, Moon, Sun, Mountain } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../lib/theme';
import { Logo } from './Logo';
import { useEffect, useState } from 'react';
import { flushOutbox } from '../lib/groupData';
import { refreshPush } from '../lib/push';
import { useToast } from '../context/ToastContext';

export function Layout() {
    const { user, signOut } = useAuth();
    const { theme, toggle } = useTheme();
    const location = useLocation();
    const [showProfileMenu, setShowProfileMenu] = useState(false);
    const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
    const toast = useToast();

    // Sync expenses that were saved offline as soon as we're back online.
    useEffect(() => {
        const sync = async () => {
            const n = await flushOutbox();
            if (n > 0) toast.success(`Synced ${n} offline expense${n > 1 ? 's' : ''} ✓`);
        };
        const up = () => { setOnline(true); sync(); };
        const down = () => setOnline(false);
        window.addEventListener('online', up);
        window.addEventListener('offline', down);
        sync();
        return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Keep this phone's notification subscription linked to whoever is signed in.
    useEffect(() => { if (user?.id) refreshPush(user.id); }, [user?.id]);

    const navItems = [
        { icon: LayoutDashboard, label: 'Dashboard', path: '/' },
        { icon: Users, label: 'Groups', path: '/groups' },
        { icon: Receipt, label: 'Expenses', path: '/expenses' },
        { icon: CreditCard, label: 'Activity', path: '/activity' },
        { icon: Mountain, label: 'Trek', path: '/guide' },
    ];

    return (
        <div className="app-layout">
            {/* Mobile Top Header (Visible only on mobile) */}
            <header className="mobile-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                    <Logo size={28} />
                    <h1 className="text-title" style={{ fontSize: '1.2rem' }}>FairShare</h1>
                    {!online && <span className="chip chip--warn">offline</span>}
                </div>
                <div style={{ position: 'relative' }}>
                    <button
                        onClick={() => setShowProfileMenu(!showProfileMenu)}
                        style={{ width: 36, height: 36, borderRadius: 'var(--radius-full)', background: 'var(--color-surface-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-primary)' }}
                    >
                        <User size={20} />
                    </button>
                    {showProfileMenu && (
                        <div className="card animate-scale-in" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 'var(--space-2)', padding: 'var(--space-2)', minWidth: '150px', zIndex: 100 }}>
                            <div style={{ padding: 'var(--space-2)', borderBottom: '1px solid var(--color-border)', marginBottom: 'var(--space-2)', fontSize: '0.8rem', color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {user?.email}
                            </div>
                            <button onClick={toggle} className="btn btn-secondary" style={{ width: '100%', justifyContent: 'flex-start', borderColor: 'transparent', marginBottom: 'var(--space-1)' }}>
                                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                                {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                            </button>
                            <button onClick={signOut} className="btn btn-secondary" style={{ width: '100%', justifyContent: 'flex-start', color: 'var(--color-danger)', borderColor: 'transparent' }}>
                                <LogOut size={16} />
                                Sign Out
                            </button>
                        </div>
                    )}
                </div>
            </header>

            {/* Main Sidebar (Desktop) / Bottom Nav (Mobile) */}
            <aside className="sidebar">
                {/* Desktop Header Content */}
                <div className="desktop-only" style={{ marginBottom: 'var(--space-8)', display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                    <Logo size={40} />
                    <h1 className="text-title" style={{ fontSize: '1.5rem', color: 'var(--color-text-main)' }}>FairShare</h1>
                </div>

                <nav>
                    {navItems.map((item) => {
                        const isActive = item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
                        return (
                            <Link
                                key={item.path}
                                to={item.path}
                                className={`nav-item ${isActive ? 'active' : ''}`}
                            >
                                <item.icon size={20} className="nav-icon" />
                                <span className="nav-label">{item.label}</span>
                            </Link>
                        );
                    })}
                </nav>

                <div className="desktop-only" style={{ marginTop: 'auto' }}>
                    <button onClick={toggle} className="theme-toggle" style={{ marginBottom: 'var(--space-2)' }} aria-label="Toggle dark mode">
                        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                        {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                    </button>
                    <div style={{ padding: 'var(--space-3)', marginBottom: 'var(--space-2)', borderTop: '1px solid var(--color-border)', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                        {user?.email}
                    </div>
                    <button
                        onClick={signOut}
                        className="btn btn-secondary"
                        style={{ width: '100%', justifyContent: 'flex-start' }}
                    >
                        <LogOut size={20} />
                        Sign Out
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className="main-content">
                <div className="container animate-fade-in">
                    <Outlet />
                </div>
            </main>
        </div>
    );
}
