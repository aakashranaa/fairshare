import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface SheetProps {
    open: boolean;
    title: string;
    subtitle?: ReactNode;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
}

/** Bottom sheet on phones, centred dialog on larger screens. Esc / backdrop closes it. */
export function Sheet({ open, title, subtitle, onClose, children, footer }: SheetProps) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
    }, [open, onClose]);

    if (!open) return null;
    return (
        <div className="sheet-overlay" onClick={onClose}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
                <div className="sheet__grab" />
                <div className="sheet__head">
                    <div style={{ minWidth: 0 }}>
                        <h3 className="sheet__title">{title}</h3>
                        {subtitle && <div className="sheet__sub">{subtitle}</div>}
                    </div>
                    <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
                </div>
                <div className="sheet__body">{children}</div>
                {footer && <div className="sheet__foot">{footer}</div>}
            </div>
        </div>
    );
}
