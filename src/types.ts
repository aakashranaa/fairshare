export interface Profile {
    id: string;
    email: string | null;
    full_name: string | null;
    avatar_url: string | null;
}

export interface Group {
    id: string;
    name: string;
    created_by: string;
    created_at: string;
}

export interface Expense {
    id: string;
    group_id: string;
    paid_by: string;
    amount: number;
    description: string;
    category?: string | null;
    expense_date?: string | null;
    notes?: string | null;
    is_settlement?: boolean;
    created_at: string;
}

export type SplitType = 'equal' | 'exact' | 'percent' | 'shares';

export interface ExpenseSplit {
    expense_id: string;
    user_id: string;
    amount_owed: number;
}
