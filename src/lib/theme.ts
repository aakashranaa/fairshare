import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'fairshare-theme';

/** Current effective theme: the user's saved choice, else the OS preference. */
function resolve(): Theme {
    try {
        const saved = localStorage.getItem(KEY);
        if (saved === 'light' || saved === 'dark') return saved;
    } catch { /* ignore */ }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Persisted light/dark toggle. Writing a choice always overrides the OS preference. */
export function useTheme() {
    const [theme, setThemeState] = useState<Theme>(resolve);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        try { localStorage.setItem(KEY, theme); } catch { /* ignore */ }
    }, [theme]);

    const toggle = () => setThemeState(t => (t === 'dark' ? 'light' : 'dark'));
    return { theme, toggle };
}
