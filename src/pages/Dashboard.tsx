import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

export function Dashboard() {
    const { user } = useAuth();
    const [totalPaid, setTotalPaid] = useState(0);
    const [totalShare, setTotalShare] = useState(0);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchBalance();
    }, [user]);

    async function fetchBalance() {
        if (!user) return;
        try {
            // 1. Total I paid
            const { data: paidData, error: paidError } = await supabase
                .from('expenses')
                .select('amount')
                .eq('paid_by', user.id);

            if (paidError) throw paidError;
            const paidSum = paidData?.reduce((sum, item) => sum + item.amount, 0) || 0;
            setTotalPaid(paidSum);

            // 2. Total my share (what I should have paid / what I owe to the pot)
            const { data: splitData, error: splitError } = await supabase
                .from('expense_splits')
                .select('amount_owed')
                .eq('user_id', user.id);

            if (splitError) throw splitError;
            const shareSum = splitData?.reduce((sum, item) => sum + item.amount_owed, 0) || 0;
            setTotalShare(shareSum);

        } catch (error) {
            console.error('Error fetching balance:', error);
        } finally {
            setLoading(false);
        }
    }

    const netBalance = totalPaid - totalShare;

    if (loading) return <div>Loading balance...</div>;

    return (
        <div>
            <h1 className="text-title" style={{ marginBottom: 'var(--space-6)' }}>Dashboard</h1>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 'var(--space-4)' }}>
                <div className="card">
                    <p className="text-subtitle">Total Balance</p>
                    <div style={{ fontSize: '2rem', fontWeight: 700, marginTop: 'var(--space-2)', color: netBalance >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
                        {netBalance >= 0 ? '+' : '-'}₹{Math.abs(netBalance).toFixed(2)}
                    </div>
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', marginTop: 'var(--space-2)' }}>
                        {netBalance === 0 ? "You're all settled up!" : (netBalance > 0 ? "You are owed in total" : "You owe in total")}
                    </p>
                </div>

                <div className="card">
                    <p className="text-subtitle">Total Paid by You</p>
                    <div style={{ fontSize: '1.5rem', fontWeight: 600, marginTop: 'var(--space-2)' }}>₹{totalPaid.toFixed(2)}</div>
                </div>

                <div className="card">
                    <p className="text-subtitle">Your Fair Share</p>
                    <div style={{ fontSize: '1.5rem', fontWeight: 600, marginTop: 'var(--space-2)' }}>₹{totalShare.toFixed(2)}</div>
                </div>
            </div>
        </div>
    );
}
