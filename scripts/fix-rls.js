import pg from 'pg';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), '../.env') });

const connectionString = process.env.DATABASE_URL;
const client = new pg.Client({ connectionString });

const sql = `
-- Drop existing restricted policies
DROP POLICY IF EXISTS "Enable read access for all users" ON groups;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON groups;
DROP POLICY IF EXISTS "Enable read access for all users" ON expenses;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON expenses;
DROP POLICY IF EXISTS "Enable read access for all users" ON group_members;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON group_members;
DROP POLICY IF EXISTS "Enable read access for all users" ON expense_splits;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON expense_splits;

-- Drop previously-created policies so this script is idempotent / re-runnable
DROP POLICY IF EXISTS "Public Read Groups" ON groups;
DROP POLICY IF EXISTS "Auth Insert Groups" ON groups;
DROP POLICY IF EXISTS "Owner Update Groups" ON groups;
DROP POLICY IF EXISTS "Owner Delete Groups" ON groups;
DROP POLICY IF EXISTS "Public Read Expenses" ON expenses;
DROP POLICY IF EXISTS "Auth Insert Expenses" ON expenses;
DROP POLICY IF EXISTS "Owner Update Expenses" ON expenses;
DROP POLICY IF EXISTS "Owner Delete Expenses" ON expenses;
DROP POLICY IF EXISTS "Members Update Expenses" ON expenses;
DROP POLICY IF EXISTS "Members Delete Expenses" ON expenses;
DROP POLICY IF EXISTS "Public Read Members" ON group_members;
DROP POLICY IF EXISTS "Auth Insert Members" ON group_members;
DROP POLICY IF EXISTS "Manage Members" ON group_members;
DROP POLICY IF EXISTS "Auth Manage Splits" ON expense_splits;

-- Re-enable RLS tables just in case
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_splits ENABLE ROW LEVEL SECURITY;

-- GROUPS
CREATE POLICY "Public Read Groups" ON groups FOR SELECT USING (true);
CREATE POLICY "Auth Insert Groups" ON groups FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Owner Update Groups" ON groups FOR UPDATE USING (auth.uid() = created_by);
CREATE POLICY "Owner Delete Groups" ON groups FOR DELETE USING (auth.uid() = created_by);

-- EXPENSES
CREATE POLICY "Public Read Expenses" ON expenses FOR SELECT USING (true);
CREATE POLICY "Auth Insert Expenses" ON expenses FOR INSERT WITH CHECK (auth.role() = 'authenticated');
-- Shared ledger: any member of the group can update/delete any expense in it,
-- so expenses can be recorded and corrected on anyone's behalf.
CREATE POLICY "Members Update Expenses" ON expenses FOR UPDATE USING (
    EXISTS (SELECT 1 FROM group_members WHERE group_id = expenses.group_id AND user_id = auth.uid())
);
CREATE POLICY "Members Delete Expenses" ON expenses FOR DELETE USING (
    EXISTS (SELECT 1 FROM group_members WHERE group_id = expenses.group_id AND user_id = auth.uid())
);

-- MEMBERS
CREATE POLICY "Public Read Members" ON group_members FOR SELECT USING (true);
CREATE POLICY "Auth Insert Members" ON group_members FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Manage Members" ON group_members FOR DELETE USING (
    auth.uid() = user_id OR
    EXISTS (SELECT 1 FROM groups WHERE id = group_members.group_id AND created_by = auth.uid())
);

-- SPLITS
-- Simple policy: Authenticated users can manage splits (Application logic handles permission to edit expense)
CREATE POLICY "Auth Manage Splits" ON expense_splits FOR ALL USING (auth.role() = 'authenticated');

`;

async function run() {
    try {
        await client.connect();
        console.log('Connected to DB');
        await client.query(sql);
        console.log('RLS Policies Updated Successfully');
    } catch (err) {
        console.error('Error updating policies:', err);
    } finally {
        await client.end();
    }
}

run();
