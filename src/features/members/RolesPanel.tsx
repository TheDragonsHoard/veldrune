import { useState } from 'react';
import { Alert, Button, Card, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { RoleEditor } from './RoleEditor';
import { deleteRole, type Role } from './roleApi';
import { summarizePermissions } from './permissions';
import type { AccessState } from './useAccess';

interface RolesPanelProps {
    householdId: string;
    access: AccessState;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function RolesPanel({ householdId, access }: RolesPanelProps) {
    const confirm = useConfirm();
    const [editing, setEditing] = useState<Role | 'new' | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);

    async function handleDelete(role: Role) {
        const confirmed = await confirm(
            `Delete the "${role.name}" role? Anyone who has it will move to Member.`,
        );
        if (!confirmed) return;

        setBusyId(role.id);
        setNotice(null);
        try {
            await deleteRole(role.id);
            setNotice({ tone: 'success', text: `Deleted the ${role.name} role.` });
            await access.refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusyId(null);
        }
    }

    async function handleSaved(message: string) {
        setEditing(null);
        setNotice({ tone: 'success', text: message });
        await access.refresh();
    }

    return (
        <Card elevated>
            <Stack gap="md">
                <header className="page-heading">
                    <p className="eyebrow">Permissions</p>
                    <h3>Roles</h3>
                    <p className="muted">
                        Built-in roles can't be changed. Custom roles apply only to this household.
                    </p>
                </header>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                <ul className="list-reset role-list">
                    {access.roles.map((role) => (
                        <li key={role.id} className="role-item">
                            <div className="role-item__body">
                <span className="role-item__name">
                  {role.name}
                    {role.is_system && <span className="role-badge">Built in</span>}
                </span>
                                <span className="muted role-item__perms">
                  {summarizePermissions(role.permissions)}
                </span>
                            </div>

                            {!role.is_system && (
                                <div className="role-item__actions">
                                    <Button variant="ghost" size="sm" onClick={() => setEditing(role)}>
                                        Edit
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        loading={busyId === role.id}
                                        onClick={() => handleDelete(role)}
                                    >
                                        Delete
                                    </Button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>

                {editing ? (
                    <RoleEditor
                        key={editing === 'new' ? 'new' : editing.id}
                        householdId={householdId}
                        role={editing === 'new' ? null : editing}
                        myPermissions={access.permissions}
                        onSaved={handleSaved}
                        onCancel={() => setEditing(null)}
                    />
                ) : (
                    <div>
                        <Button variant="secondary" size="sm" onClick={() => setEditing('new')}>
                            New role
                        </Button>
                    </div>
                )}
            </Stack>
        </Card>
    );
}
