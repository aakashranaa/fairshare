import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { money, moneySigned } from '../lib/format';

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

    const hour = new Date().getHours();
    const greetWord = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const firstName = ((user?.user_metadata?.full_name as string) || user?.email?.split('@')[0] || 'there').split(' ')[0];

    if (loading) return <div className="text-subtitle" style={{ padding: 'var(--space-8)' }}>Crunching the numbers… 🧮</div>;

    return (
        <div className="animate-fade-in">
            <div style={{ marginBottom: 'var(--space-6)' }}>
                <h1 className="greeting">{greetWord}, <span className="accent">{firstName}</span> <span className="wave">👋</span></h1>
                <p className="text-subtitle" style={{ marginTop: 4 }}>
                    {netBalance === 0 ? "You're all squared up — nice and tidy. ✨"
                        : netBalance > 0 ? "You're in the green overall. 🌱"
                        : "Time to settle a few things. 🧾"}
                </p>
            </div>

            <div className="stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 'var(--space-4)' }}>
                <div className="card">
                    <p className="text-subtitle">Total Balance</p>
                    <div style={{ fontSize: '2rem', fontWeight: 700, marginTop: 'var(--space-2)', color: netBalance >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
                        {moneySigned(netBalance)}
                    </div>
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', marginTop: 'var(--space-2)' }}>
                        {netBalance === 0 ? "You're all settled up!" : (netBalance > 0 ? "You are owed in total" : "You owe in total")}
                    </p>
                </div>

                <div className="card">
                    <p className="text-subtitle">Total Paid by You</p>
                    <div style={{ fontSize: '1.5rem', fontWeight: 600, marginTop: 'var(--space-2)' }}>{money(totalPaid)}</div>
                </div>

                <div className="card">
                    <p className="text-subtitle">Your Fair Share</p>
                    <div style={{ fontSize: '1.5rem', fontWeight: 600, marginTop: 'var(--space-2)' }}>{money(totalShare)}</div>
                </div>
            </div>
        </div>
    );
}
