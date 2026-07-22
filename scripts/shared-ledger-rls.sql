-- Shared-ledger expense permissions
-- ----------------------------------
-- Run this in the Supabase SQL Editor (or via `node scripts/fix-rls.js` from a
-- host that can reach the database) to allow ANY member of a group to update or
-- delete ANY expense in that group. Combined with the existing "Auth Insert
-- Expenses" policy, this lets anyone record and correct an expense on anyone's
-- behalf.
--
-- Idempotent: safe to run more than once.

DROP POLICY IF EXISTS "Owner Update Expenses" ON expenses;
DROP POLICY IF EXISTS "Owner Delete Expenses" ON expenses;
DROP POLICY IF EXISTS "Members Update Expenses" ON expenses;
DROP POLICY IF EXISTS "Members Delete Expenses" ON expenses;

CREATE POLICY "Members Update Expenses" ON expenses FOR UPDATE USING (
    EXISTS (SELECT 1 FROM group_members WHERE group_id = expenses.group_id AND user_id = auth.uid())
);
CREATE POLICY "Members Delete Expenses" ON expenses FOR DELETE USING (
    EXISTS (SELECT 1 FROM group_members WHERE group_id = expenses.group_id AND user_id = auth.uid())
);
