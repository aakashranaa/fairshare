const PALETTE = ['#6366f1', '#0ea5e9', '#10b981', '#f97316', '#ec4899', '#8b5cf6', '#14b8a6', '#eab308', '#ef4444', '#64748b'];

function hash(s: string): number {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
}

function initials(name?: string | null): string {
    const parts = (name || '?').trim().split(/[\s@._-]+/).filter(Boolean);
    return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}

/** Round avatar with initials and a colour that stays the same for each person. */
export function Avatar({ name, id, size = 32 }: { name?: string | null; id: string; size?: number }) {
    return (
        <span className="avatar" aria-hidden="true"
            style={{ width: size, height: size, fontSize: Math.max(10, size * 0.38), background: PALETTE[hash(id) % PALETTE.length] }}>
            {initials(name)}
        </span>
    );
}
