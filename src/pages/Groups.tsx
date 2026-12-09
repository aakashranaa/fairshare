import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Group } from '../types';
import { Plus, Trash2, Edit2, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ConfirmModal } from '../components/ConfirmModal';

export function Groups() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const toast = useToast();
    const [groups, setGroups] = useState<Group[]>([]);
    const [loading, setLoading] = useState(true);

    // Create/Edit State
    const [showModal, setShowModal] = useState(false);
    const [groupName, setGroupName] = useState('');
    const [editingGroup, setEditingGroup] = useState<Group | null>(null);
    const [saving, setSaving] = useState(false);

    // Delete State
    const [groupToDelete, setGroupToDelete] = useState<Group | null>(null);

    useEffect(() => {
        fetchGroups();
    }, [user]);

    async function fetchGroups() {
        if (!user) return;
        try {
            // Fetch groups where the user is a member
            const { data, error } = await supabase
                .from('groups')
                .select(`
          *,
          group_members!inner (user_id)
        `)
                .eq('group_members.user_id', user.id)
                .order('created_at', { ascending: false });

            if (error) throw error;
            setGroups(data || []);
        } catch (error) {
            console.error('Error fetching groups:', error);
        } finally {
            setLoading(false);
        }
    }

    function openCreateModal() {
        setEditingGroup(null);
        setGroupName('');
        setShowModal(true);
    }

    function openEditModal(group: Group) {
        setEditingGroup(group);
        setGroupName(group.name);
        setShowModal(true);
    }

    async function handleSaveGroup(e: React.FormEvent) {
        e.preventDefault();
        if (!user || !groupName.trim()) return;

        setSaving(true);
        try {
            if (editingGroup) {
                // Update
                const { error } = await supabase
                    .from('groups')
                    .update({ name: groupName })
                    .eq('id', editingGroup.id);

                if (error) throw error;

                // Optimistic Update
                setGroups(groups.map(g => g.id === editingGroup.id ? { ...g, name: groupName } : g));
            } else {
                // Create
                const { data: groupData, error: groupError } = await supabase
                    .from('groups')
                    .insert({
                        name: groupName,
                        created_by: user.id
                    })
                    .select()
                    .single();

                if (groupError) throw groupError;

                // Add creator as member
                const { error: memberError } = await supabase
                    .from('group_members')
                    .insert({
                        group_id: groupData.id,
                        user_id: user.id
                    });

                if (memberError) throw memberError;

                setGroups([groupData, ...groups]);
                toast.success('Group created — now invite your friends.');
                navigate(`/groups/${groupData.id}`);
            }

            setShowModal(false);
            setGroupName('');
            setEditingGroup(null);
        } catch (error) {
            console.error('Error saving group:', error);
            toast.error('Failed to save group.');
        } finally {
            setSaving(false);
        }
    }

    async function confirmDeleteGroup() {
        if (!groupToDelete) return;
        try {
            const { error } = await supabase.from('groups').delete().eq('id', groupToDelete.id);
            if (error) throw error;
            setGroups(groups.filter(g => g.id !== groupToDelete.id));
            setGroupToDelete(null);
            toast.success('Group deleted.');
        } catch (error) {
            console.error('Error deleting group:', error);
            toast.error('Could not delete — only the creator can.');
        }
    }

    if (loading) return (
        <div className="animate-fade-in">
            <div className="page-head"><div className="page-head__titles"><h1>Your groups</h1></div></div>
            <div className="stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 'var(--space-4)' }}>
                {[0, 1, 2].map(i => <div key={i} className="skeleton" style={{ height: 92 }} />)}
            </div>
        </div>
    );

    return (
        <div>
            <ConfirmModal
                isOpen={!!groupToDelete}
                title="Delete Group"
                message={`Are you sure you want to delete "${groupToDelete?.name}"? This will delete all expenses and history associated with it.`}
                onConfirm={confirmDeleteGroup}
                onCancel={() => setGroupToDelete(null)}
            />

            <div className="page-head">
                <div className="page-head__titles">
                    <h1>Your groups</h1>
                    <p>Trips, flats, dinners — a shared ledger for each crew.</p>
                </div>
                <div className="page-head__actions">
                    <button className="btn btn-primary" onClick={openCreateModal}>
                        <Plus size={18} />
                        New group
                    </button>
                </div>
            </div>

            {showModal && (
                <div className="card animate-fade-in" style={{ marginBottom: 'var(--space-6)' }}>
                    <h3 className="text-title" style={{ fontSize: '1.1rem', marginBottom: 'var(--space-4)' }}>
                        {editingGroup ? 'Edit Group' : 'Create New Group'}
                    </h3>
                    <form onSubmit={handleSaveGroup} style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 200px' }}>
                            <label style={{ display: 'block', marginBottom: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>Group name</label>
                            <input
                                type="text"
                                className="input"
                                placeholder="e.g. Nepal Trip 🏔️"
                                value={groupName}
                                onChange={(e) => setGroupName(e.target.value)}
                                autoFocus
                            />
                        </div>
                        <button type="submit" className="btn btn-primary" disabled={saving}>
                            {saving ? 'Saving...' : (editingGroup ? 'Update' : 'Create')}
                        </button>
                        <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                            Cancel
                        </button>
                    </form>
                </div>
            )}

            {groups.length === 0 ? (
                <div className="empty-cute animate-fade-in">
                    <div className="emoji">🧾</div>
                    <h3>No groups yet</h3>
                    <p>Start one for your trip, flat, or dinner crew —<br/>then add your friends and split away. 🎉</p>
                    <button className="btn btn-primary" style={{ marginTop: 'var(--space-4)' }} onClick={openCreateModal}>
                        <Plus size={18} /> Create your first group
                    </button>
                </div>
            ) : (
                <div className="stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 'var(--space-4)' }}>
                    {groups.map((group) => {
                        const isOwner = group.created_by === user?.id;
                        return (
                            <div
                                key={group.id}
                                className="card group-card"
                                style={{ cursor: 'pointer', position: 'relative' }}
                                onClick={() => navigate(`/groups/${group.id}`)}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', paddingRight: isOwner ? '52px' : 'var(--space-5)' }}>
                                    <div className="avatar" style={{ width: 44, height: 44, fontSize: '1.05rem', borderRadius: 'var(--radius-lg)' }}>
                                        {group.name.charAt(0).toUpperCase() || '?'}
                                    </div>
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                        <h3 style={{ fontWeight: 600, fontSize: '1.05rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{group.name}</h3>
                                        <span className={`chip ${isOwner ? 'chip--primary' : ''}`} style={{ marginTop: 6 }}>
                                            {isOwner ? 'You created this' : 'Shared with you'}
                                        </span>
                                    </div>
                                    <ChevronRight size={18} style={{ color: 'var(--color-text-faint)', position: 'absolute', right: 'var(--space-4)', bottom: 'var(--space-4)' }} />
                                </div>

                                {isOwner && (
                                    <div style={{ position: 'absolute', top: 'var(--space-3)', right: 'var(--space-3)', display: 'flex', gap: 2 }}>
                                        <button className="icon-btn" onClick={(e) => { e.stopPropagation(); openEditModal(group); }} title="Rename group">
                                            <Edit2 size={15} />
                                        </button>
                                        <button className="icon-btn danger" onClick={(e) => { e.stopPropagation(); setGroupToDelete(group); }} title="Delete group">
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
