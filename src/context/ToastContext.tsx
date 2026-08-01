import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type ToastKind = 'success' | 'error' | 'info';
interface Toast { id: number; message: string; kind: ToastKind }

interface ToastApi {
    toast: (message: string, kind?: ToastKind) => void;
    success: (message: string) => void;
    error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const seq = useRef(0);

    const toast = useCallback((message: string, kind: ToastKind = 'info') => {
        const id = ++seq.current;
        setToasts(prev => [...prev, { id, message, kind }]);
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3800);
    }, []);

    const api: ToastApi = {
        toast,
        success: (m) => toast(m, 'success'),
        error: (m) => toast(m, 'error'),
    };

    return (
        <ToastContext.Provider value={api}>
            {children}
            <div className="toast-stack" role="status" aria-live="polite">
                {toasts.map(t => (
                    <div key={t.id} className={`toast toast--${t.kind}`}>
                        <span className="toast__dot" />
                        <span>{t.message}</span>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast(): ToastApi {
    const ctx = useContext(ToastContext);
    // Fallback so the app never crashes if a component renders outside the provider.
    if (!ctx) return { toast: () => {}, success: () => {}, error: () => {} };
    return ctx;
}
