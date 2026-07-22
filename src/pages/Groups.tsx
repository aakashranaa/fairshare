import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Group } from '../types';
import { Plus, Users, Trash2, Edit2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ConfirmModal } from '../components/ConfirmModal';

export function Groups() {
    const { user } = useAuth();
    const navigate = useNavigate();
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
            }

            setShowModal(false);
            setGroupName('');
            setEditingGroup(null);
        } catch (error) {
            console.error('Error saving group:', error);
            alert('Failed to save group');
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
        } catch (error) {
            console.error('Error deleting group:', error);
            alert('Failed to delete group. Ensure you are the creator.');
        }
    }

    if (loading) return <div>Loading groups...</div>;

    return (
        <div>
            <ConfirmModal
                isOpen={!!groupToDelete}
                title="Delete Group"
                message={`Are you sure you want to delete "${groupToDelete?.name}"? This will delete all expenses and history associated with it.`}
                onConfirm={confirmDeleteGroup}
                onCancel={() => setGroupToDelete(null)}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-6)', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
                <h1 className="text-title">Your Groups</h1>
                <button className="btn btn-primary" onClick={openCreateModal}>
                    <Plus size={20} />
                    Create Group
                </button>
            </div>

            {showModal && (
                <div className="card animate-fade-in" style={{ marginBottom: 'var(--space-6)' }}>
                    <h3 className="text-title" style={{ fontSize: '1.1rem', marginBottom: 'var(--space-4)' }}>
                        {editingGroup ? 'Edit Group' : 'Create New Group'}
                    </h3>
                    <form onSubmit={handleSaveGroup} style={{ display: 'flex', gap: 'var(--space-4)', alignItems: 'flex-end' }}>
                        <div style={{ flex: 1 }}>
                            <label style={{ display: 'block', marginBottom: 'var(--space-2)' }}>Group Name</label>
                            <input
                                type="text"
                                className="input"
                                placeholder="e.g. Summer Trip 2024"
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
                    {groups.map((group) => (
                        <div
                            key={group.id}
                            className="card group-card"
                            style={{
                                cursor: 'pointer',
                                transition: 'transform 0.2s',
                                position: 'relative'
                            }}
                            onClick={() => navigate(`/groups/${group.id}`)}
                            onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-4px)'}
                            onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-2)', paddingRight: group.created_by === user?.id ? '56px' : 0 }}>
                                <div style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 'var(--radius-full)', background: 'var(--color-surface-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Users size={20} />
                                </div>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <h3 style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{group.name}</h3>
                                    <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>ID: {group.id.slice(0, 8)}...</p>
                                </div>
                            </div>

                            {/* Actions for Creator */}
                            {group.created_by === user?.id && (
                                <div style={{ position: 'absolute', top: 'var(--space-4)', right: 'var(--space-4)', display: 'flex', gap: 'var(--space-1)' }}>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            openEditModal(group);
                                        }}
                                        style={{
                                            color: 'var(--color-text-muted)',
                                            padding: '4px',
                                            borderRadius: 'var(--radius-sm)'
                                        }}
                                        title="Edit Group"
                                        onMouseEnter={(e) => e.currentTarget.style.color = 'var(--color-primary)'}
                                        onMouseLeave={(e) => e.currentTarget.style.color = 'var(--color-text-muted)'}
                                    >
                                        <Edit2 size={16} />
                                    </button>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setGroupToDelete(group);
                                        }}
                                        style={{
                                            color: 'var(--color-text-muted)',
                                            padding: '4px',
                                            borderRadius: 'var(--radius-sm)'
                                        }}
                                        title="Delete Group"
                                        onMouseEnter={(e) => e.currentTarget.style.color = 'var(--color-danger)'}
                                        onMouseLeave={(e) => e.currentTarget.style.color = 'var(--color-text-muted)'}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
