import { useState } from 'react';
import { Alert, Button, Caps, Row, RowList, useConfirm } from '../../components/ui';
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
        <section className="section" aria-labelledby="manage-roles">
            <header className="section-head">
                <h2 id="manage-roles" className="section-head__title">Roles</h2>
                <span className="section-head__figure">
                    {access.roles.length === 1 ? '1 role' : `${access.roles.length} roles`}
                </span>
            </header>

            <p className="section__note">
                Built-in roles can't be changed. Custom roles apply only to this household.
            </p>

            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            <RowList label="Roles in this household">
                {access.roles.map((role) => (
                    <Row
                        key={role.id}
                        title={
                            <>
                                {role.name}
                                {role.is_system && (
                                    <Caps as="span" className="pill">
                                        Built in
                                    </Caps>
                                )}
                            </>
                        }
                        meta={summarizePermissions(role.permissions)}
                        actions={
                            !role.is_system ? (
                                <>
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
                                </>
                            ) : undefined
                        }
                    />
                ))}
            </RowList>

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
                <div className="section__actions">
                    <Button variant="secondary" size="sm" onClick={() => setEditing('new')}>
                        New role
                    </Button>
                </div>
            )}
        </section>
    );
}
