import { Receipt, Utensils, ShoppingCart, Car, Home, Zap, ShoppingBag, Film, Plane, HeartPulse, Tag } from 'lucide-react';

export interface Category { key: string; label: string; Icon: typeof Receipt }

export const CATEGORIES: Category[] = [
    { key: 'general', label: 'General', Icon: Receipt },
    { key: 'food', label: 'Food & Drink', Icon: Utensils },
    { key: 'groceries', label: 'Groceries', Icon: ShoppingCart },
    { key: 'transport', label: 'Transport', Icon: Car },
    { key: 'rent', label: 'Rent / Home', Icon: Home },
    { key: 'utilities', label: 'Utilities', Icon: Zap },
    { key: 'shopping', label: 'Shopping', Icon: ShoppingBag },
    { key: 'entertainment', label: 'Entertainment', Icon: Film },
    { key: 'travel', label: 'Travel', Icon: Plane },
    { key: 'health', label: 'Health', Icon: HeartPulse },
    { key: 'other', label: 'Other', Icon: Tag },
];

export const CATEGORY_MAP: Record<string, Category> = Object.fromEntries(CATEGORIES.map(c => [c.key, c]));

export const catIcon = (key?: string | null) => (CATEGORY_MAP[key || 'general'] || CATEGORY_MAP.general).Icon;
export const catLabel = (key?: string | null) => (CATEGORY_MAP[key || 'general'] || CATEGORY_MAP.general).label;
