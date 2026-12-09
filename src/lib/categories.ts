import { Receipt, Utensils, ShoppingCart, Car, Home, Zap, ShoppingBag, Film, Plane, HeartPulse, Tag, BedDouble, Mountain, Ticket } from 'lucide-react';

export interface Category { key: string; label: string; Icon: typeof Receipt; color: string }

export const CATEGORIES: Category[] = [
    { key: 'food', label: 'Food & Drink', Icon: Utensils, color: '#f97316' },
    { key: 'transport', label: 'Transport', Icon: Car, color: '#0ea5e9' },
    { key: 'stay', label: 'Stay', Icon: BedDouble, color: '#8b5cf6' },
    { key: 'activities', label: 'Activities', Icon: Mountain, color: '#10b981' },
    { key: 'travel', label: 'Flights & Travel', Icon: Plane, color: '#6366f1' },
    { key: 'tickets', label: 'Tickets & Permits', Icon: Ticket, color: '#14b8a6' },
    { key: 'groceries', label: 'Groceries', Icon: ShoppingCart, color: '#84cc16' },
    { key: 'shopping', label: 'Shopping', Icon: ShoppingBag, color: '#ec4899' },
    { key: 'entertainment', label: 'Entertainment', Icon: Film, color: '#f43f5e' },
    { key: 'health', label: 'Health', Icon: HeartPulse, color: '#ef4444' },
    { key: 'rent', label: 'Rent / Home', Icon: Home, color: '#a855f7' },
    { key: 'utilities', label: 'Utilities', Icon: Zap, color: '#eab308' },
    { key: 'general', label: 'General', Icon: Receipt, color: '#64748b' },
    { key: 'other', label: 'Other', Icon: Tag, color: '#94a3b8' },
];

export const CATEGORY_MAP: Record<string, Category> = Object.fromEntries(CATEGORIES.map(c => [c.key, c]));

const cat = (key?: string | null) => CATEGORY_MAP[key || 'general'] || CATEGORY_MAP.general;
export const catIcon = (key?: string | null) => cat(key).Icon;
export const catLabel = (key?: string | null) => cat(key).label;
export const catColor = (key?: string | null) => cat(key).color;

// Guess a category from the description so most entries need one tap less.
const HINTS: [RegExp, string][] = [
    [/\b(taxi|cab|uber|ola|pathao|indrive|bus|jeep|auto|rickshaw|fuel|petrol|diesel|toll|parking|scooty|bike|train|metro|ferry|boat)\b/i, 'transport'],
    [/\b(flight|airfare|airport|visa|baggage)\b/i, 'travel'],
    [/\b(hotel|hostel|homestay|stay|room|lodge|tea ?house|airbnb|resort|camp)\b/i, 'stay'],
    [/\b(trek|rafting|paragliding|bungee|zipline|safari|guide|porter|hike|boating|cable ?car|tour)\b/i, 'activities'],
    [/\b(permit|tims|entry|ticket|museum|temple|stupa|pass)\b/i, 'tickets'],
    [/\b(lunch|dinner|breakfast|brunch|food|momos?|thali|dal ?bhat|cafe|coffee|tea|chai|snacks?|beer|drinks?|bar|restaurant|pizza|biryani|water)\b/i, 'food'],
    [/\b(grocer|supermarket|mart|bigmart|bhatbhateni)\b/i, 'groceries'],
    [/\b(shopping|souvenir|gift|clothes|jacket)\b/i, 'shopping'],
    [/\b(medicine|pharmacy|doctor|hospital|diamox)\b/i, 'health'],
    [/\b(sim|recharge|data|wifi|internet)\b/i, 'utilities'],
];

export function guessCategory(description: string): string | null {
    for (const [re, key] of HINTS) if (re.test(description)) return key;
    return null;
}
