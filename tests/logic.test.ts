// Run: npm test  — checks the money maths (splits, balances, settle-up, currency).
import assert from 'node:assert/strict';
import { computeSplits } from '../src/utils/splits';
import { netBalances, spendStats } from '../src/utils/balances';
import { planTransfers, simplifyDebts } from '../src/utils/simplify';
import { toInr, fromInr, fmtCurrency } from '../src/lib/currency';
import { guessCategory } from '../src/lib/categories';

let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const sum = (xs: { amount_owed: number }[]) => Math.round(xs.reduce((s, x) => s + x.amount_owed, 0) * 100) / 100;

test('equal split of ₹100 among 3 adds up to the paisa', () => {
    const s = computeSplits(100, 'equal', [{ userId: 'a' }, { userId: 'b' }, { userId: 'c' }]);
    assert.equal(sum(s), 100);
    assert.deepEqual(s.map(x => x.amount_owed).sort(), [33.33, 33.33, 33.34]);
});
test('percent and shares splits add up', () => {
    assert.equal(sum(computeSplits(999.99, 'percent', [{ userId: 'a', value: 50 }, { userId: 'b', value: 30 }, { userId: 'c', value: 20 }])), 999.99);
    const sh = computeSplits(1000, 'shares', [{ userId: 'a', value: 2 }, { userId: 'b', value: 1 }, { userId: 'c', value: 1 }]);
    assert.equal(sum(sh), 1000);
    assert.equal(sh[0].amount_owed, 500);
});
test('exact split absorbs a rounding mismatch from currency conversion', () => {
    // रू 1000 split 333.33/333.33/333.34 NPR → INR at 1.6
    const inr = toInr(1000, 1.6);
    const s = computeSplits(inr, 'exact', [333.33, 333.33, 333.34].map((v, i) => ({ userId: 'abc'[i], value: v / 1.6 })));
    assert.equal(inr, 625);
    assert.equal(sum(s), 625);
});
test('NPR peg conversion', () => {
    assert.equal(toInr(1600, 1.6), 1000);
    assert.equal(toInr(250, 1.6), 156.25);
    assert.equal(fromInr(1000, 1.6), 1600);
    assert.equal(toInr(10, 0), 0);
    assert.equal(fmtCurrency(1600, 'NPR'), 'रू 1,600');
});
test('balances sum to zero and handle numeric strings from the API', () => {
    const exps = [
        { id: 'e1', paid_by: 'a', amount: '300' },          // hotel, all 3
        { id: 'e2', paid_by: 'b', amount: 90 },             // dinner, all 3
        { id: 'e3', paid_by: 'c', amount: 40, is_settlement: false }, // taxi, b & c
    ];
    const splits = [
        ...['a', 'b', 'c'].map(u => ({ expense_id: 'e1', user_id: u, amount_owed: '100' })),
        ...['a', 'b', 'c'].map(u => ({ expense_id: 'e2', user_id: u, amount_owed: 30 })),
        { expense_id: 'e3', user_id: 'b', amount_owed: 20 }, { expense_id: 'e3', user_id: 'c', amount_owed: 20 },
        { expense_id: 'ghost', user_id: 'a', amount_owed: 999 }, // split of an unknown expense is ignored
    ];
    const bal = netBalances(exps, splits, ['a', 'b', 'c']);
    assert.deepEqual(bal, { a: 170, b: -60, c: -110 });
    assert.equal(Math.round(Object.values(bal).reduce((s, v) => s + v, 0) * 100), 0);
    const t = planTransfers(bal);
    assert.deepEqual(t, [{ from: 'c', to: 'a', amount: 110 }, { from: 'b', to: 'a', amount: 60 }]);
    const st = spendStats(exps, splits, ['a', 'b', 'c']);
    assert.deepEqual(st.a, { paid: 300, share: 130 });
});
test('recording a settlement clears the debt', () => {
    const exps = [{ id: 'e1', paid_by: 'a', amount: 100 }, { id: 's1', paid_by: 'b', amount: 50, is_settlement: true }];
    const splits = [
        { expense_id: 'e1', user_id: 'a', amount_owed: 50 }, { expense_id: 'e1', user_id: 'b', amount_owed: 50 },
        { expense_id: 's1', user_id: 'a', amount_owed: 50 },
    ];
    const m = ['a', 'b'].map(id => ({ id, full_name: id, email: null, avatar_url: null }));
    assert.deepEqual(simplifyDebts(exps, splits, m), []);
    assert.equal(spendStats(exps, splits, ['a', 'b']).b.share, 50); // settlements don't count as spending
});
test('greedy plan never needs more than n-1 payments', () => {
    const bal = { a: 500.01, b: -120.5, c: -79.51, d: -300, e: 0 };
    const t = planTransfers(bal);
    assert.ok(t.length <= 3);
    const after: Record<string, number> = { ...bal };
    t.forEach(x => { after[x.from] += x.amount; after[x.to] -= x.amount; });
    Object.values(after).forEach(v => assert.ok(Math.abs(v) < 0.005));
});
test('category guessing', () => {
    assert.equal(guessCategory('Jeep to Pokhara'), 'transport');
    assert.equal(guessCategory('Momos in Thamel'), 'food');
    assert.equal(guessCategory('Hotel Kathmandu 2 nights'), 'stay');
    assert.equal(guessCategory('Paragliding Sarangkot'), 'activities');
    assert.equal(guessCategory('TIMS permit'), 'tickets');
    assert.equal(guessCategory('random thing'), null);
});
console.log(`\n${n} tests passed`);
