
interface ConfirmModalProps {
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
    confirmLabel?: string;
}

export function ConfirmModal({ isOpen, title, message, onConfirm, onCancel, confirmLabel = 'Delete' }: ConfirmModalProps) {
    if (!isOpen) return null;

    return (
        <div style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.4)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 140
        }}>
            <div className="card animate-scale-in" style={{ width: '90%', maxWidth: '400px', padding: 'var(--space-6)', border: '1px solid var(--color-white-dim)', boxShadow: 'var(--shadow-lg)' }}>
                <h3 className="text-title" style={{ fontSize: '1.25rem', marginBottom: 'var(--space-2)' }}>{title}</h3>
                <p style={{ color: 'var(--color-text-muted)', marginBottom: 'var(--space-6)' }}>{message}</p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-3)' }}>
                    <button className="btn btn-secondary" onClick={onCancel}>Cancel</button>
                    <button className="btn btn-danger" onClick={onConfirm}>{confirmLabel}</button>
                </div>
            </div>
        </div>
    );
}
